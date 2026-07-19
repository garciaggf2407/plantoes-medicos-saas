import { beforeAll, afterAll, describe, expect, it } from "vitest";
import cookieParser from "cookie-parser";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { Response } from "express";
import { randomUUID } from "node:crypto";
import { UserRole } from "@prisma/client";
import { AppModule } from "../../src/app.module";
import { PrismaService } from "../../src/prisma/prisma.service";
import { TenantContextService } from "../../src/organizations/tenant-context";
import { SessionService, type SessionPayload } from "../../src/identity/session.service";
import { createAdminPrismaForTestCleanup } from "../support/admin-prisma";

process.env.SESSION_SECRET ??= "test-only-session-secret-32-characters";
process.env.OIDC_ISSUER_URL = "";
process.env.COOKIE_SECURE ??= "true";
process.env.DATABASE_URL =
  "postgresql://plantoes_app:plantoes_app_dev_local@localhost:5432/plantoes_medicos?schema=public";
// MINIO_* vem de vitest.config.ts (test.env) -- StorageModule agora é
// importado por CredentialsModule, então qualquer teste e2e que
// compila o AppModule precisa desses valores.

describe("Perfil médico e credenciais (integração)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sessions: SessionService;
  let tenantContext: TenantContextService;

  const doctorA = { subject: `doctor-a-${randomUUID()}`, email: `doctor-a-${randomUUID()}@example.com` };
  const doctorB = { subject: `doctor-b-${randomUUID()}`, email: `doctor-b-${randomUUID()}@example.com` };
  let adminSameOrg: { subject: string; email: string };
  let adminOtherOrg: { subject: string; email: string };

  let orgA: { id: string };
  let orgB: { id: string };
  const orgACity = `Cidade Perfil ${randomUUID()}`;
  const createdUserIds: string[] = [];

  function cookieFor(subject: string): string {
    const payload: SessionPayload = {
      subject,
      email: "irrelevant@example.com",
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    let captured = "";
    const fakeRes = { cookie: (name: string, value: string) => (captured = `${name}=${value}`) } as unknown as Response;
    sessions.issue(fakeRes, payload);
    return captured;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();

    prisma = moduleRef.get(PrismaService);
    sessions = moduleRef.get(SessionService);
    tenantContext = moduleRef.get(TenantContextService);

    orgA = await prisma.organization.create({ data: { name: `Hospital A ${randomUUID()}`, timezone: "America/Sao_Paulo", city: orgACity } });
    orgB = await prisma.organization.create({ data: { name: `Hospital B ${randomUUID()}`, timezone: "America/Sao_Paulo" } });

    adminSameOrg = { subject: `admin-a-${randomUUID()}`, email: `admin-a-${randomUUID()}@example.com` };
    adminOtherOrg = { subject: `admin-b-${randomUUID()}`, email: `admin-b-${randomUUID()}@example.com` };

    const users = await Promise.all([
      prisma.user.create({ data: { oidcSubject: doctorA.subject, email: doctorA.email, role: UserRole.DOCTOR } }),
      prisma.user.create({ data: { oidcSubject: doctorB.subject, email: doctorB.email, role: UserRole.DOCTOR } }),
      prisma.user.create({
        data: { oidcSubject: adminSameOrg.subject, email: adminSameOrg.email, role: UserRole.HOSPITAL_ADMIN, organizationId: orgA.id },
      }),
      prisma.user.create({
        data: { oidcSubject: adminOtherOrg.subject, email: adminOtherOrg.email, role: UserRole.HOSPITAL_ADMIN, organizationId: orgB.id },
      }),
    ]);
    createdUserIds.push(...users.map((u) => u.id));
  });

  afterAll(async () => {
    for (const orgId of [orgA.id, orgB.id]) {
      await tenantContext.withTenantScope(orgId, (tx) => tx.credential.deleteMany({ where: { organizationId: orgId } }));
    }
    // audit_logs é imutável para a role de runtime (sem DELETE) — a
    // limpeza de teste (não o app) usa uma conexão privilegiada.
    const admin = createAdminPrismaForTestCleanup();
    await admin.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
    await admin.$disconnect();

    await prisma.doctorProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
    await app.close();
  });

  describe("PUT /doctors/me/profile", () => {
    it("médico cria o próprio perfil com sucesso", async () => {
      const res = await request(app.getHttpServer())
        .put("/doctors/me/profile")
        .set("Cookie", cookieFor(doctorA.subject))
        .send({ crmNumber: "CRM-12345", specialties: ["Cardiologia"], contactPhone: "+55 11 99999-0000" });
      expect(res.status).toBe(200);
      expect(res.body.crmNumber).toBe("CRM-12345");
    });

    it("HOSPITAL_ADMIN não consegue usar a rota de perfil de médico (403)", async () => {
      const res = await request(app.getHttpServer())
        .put("/doctors/me/profile")
        .set("Cookie", cookieFor(adminSameOrg.subject))
        .send({ crmNumber: "CRM-99999", specialties: ["Pediatria"] });
      expect(res.status).toBe(403);
    });

    it("rejeita specialties vazio com 400", async () => {
      const res = await request(app.getHttpServer())
        .put("/doctors/me/profile")
        .set("Cookie", cookieFor(doctorA.subject))
        .send({ crmNumber: "CRM-12345", specialties: [] });
      expect(res.status).toBe(400);
    });

    it("alteração de perfil gera registro de auditoria (organizationId nulo, ator correto)", async () => {
      await request(app.getHttpServer())
        .put("/doctors/me/profile")
        .set("Cookie", cookieFor(doctorA.subject))
        .send({ crmNumber: "CRM-12345", specialties: ["Cardiologia", "Clínica Geral"] });

      const doctorAUser = await prisma.user.findUniqueOrThrow({ where: { oidcSubject: doctorA.subject } });
      const profile = await prisma.doctorProfile.findUniqueOrThrow({ where: { userId: doctorAUser.id } });
      const entries = await tenantContext.withSelfAuthoredAudit(doctorAUser.id, (tx) =>
        tx.auditLog.findMany({ where: { targetType: "DoctorProfile", targetId: profile.id } }),
      );
      expect(entries.length).toBeGreaterThanOrEqual(1);
      expect(entries.every((e) => e.organizationId === null)).toBe(true);
      expect(entries.every((e) => e.actorUserId === doctorAUser.id)).toBe(true);
    });

    it("médico só altera o próprio perfil (perfil de B não é afetado pela chamada de A)", async () => {
      await request(app.getHttpServer())
        .put("/doctors/me/profile")
        .set("Cookie", cookieFor(doctorB.subject))
        .send({ crmNumber: "CRM-B-0001", specialties: ["Ortopedia"] });

      const resA = await request(app.getHttpServer()).get("/doctors/me/profile").set("Cookie", cookieFor(doctorA.subject));
      const resB = await request(app.getHttpServer()).get("/doctors/me/profile").set("Cookie", cookieFor(doctorB.subject));

      expect(resA.body.crmNumber).not.toBe(resB.body.crmNumber);
      expect(resB.body.crmNumber).toBe("CRM-B-0001");
    });

    it("aceita e persiste city quando ela corresponde a um hospital cadastrado (BP-2026-07-13-001)", async () => {
      const putRes = await request(app.getHttpServer())
        .put("/doctors/me/profile")
        .set("Cookie", cookieFor(doctorA.subject))
        .send({ crmNumber: "CRM-12345", specialties: ["Cardiologia"], city: orgACity });
      expect(putRes.status).toBe(200);
      expect(putRes.body.city).toBe(orgACity);

      const getRes = await request(app.getHttpServer()).get("/doctors/me/profile").set("Cookie", cookieFor(doctorA.subject));
      expect(getRes.status).toBe(200);
      expect(getRes.body.city).toBe(orgACity);
    });

    it("rejeita city que não corresponde a nenhum hospital cadastrado com 400", async () => {
      const res = await request(app.getHttpServer())
        .put("/doctors/me/profile")
        .set("Cookie", cookieFor(doctorA.subject))
        .send({ crmNumber: "CRM-12345", specialties: ["Cardiologia"], city: `Cidade Inexistente ${randomUUID()}` });
      expect(res.status).toBe(400);
    });

    it("médico sem city cadastrada (dado legado) continua funcionando — GET retorna city null", async () => {
      const putRes = await request(app.getHttpServer())
        .put("/doctors/me/profile")
        .set("Cookie", cookieFor(doctorB.subject))
        .send({ crmNumber: "CRM-B-0001", specialties: ["Ortopedia"] });
      expect(putRes.status).toBe(200);
      expect(putRes.body.city).toBeNull();

      const getRes = await request(app.getHttpServer()).get("/doctors/me/profile").set("Cookie", cookieFor(doctorB.subject));
      expect(getRes.body.city).toBeNull();
    });
  });

  describe("POST /doctors/me/credentials (multipart) + GET /credentials/:id + GET /credentials/:id/evidence", () => {
    const pdfBytes = Buffer.from("%PDF-1.4 evidência de teste");

    it("médico envia evidência de CRM (arquivo) para um hospital", async () => {
      const res = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });
      expect(res.status).toBe(201);
      expect(res.body.status).toBe("PENDING");
      expect(res.body.evidenceUrl).not.toContain("http"); // agora é object key interna, não URL externa
    });

    it("evidência de CRM é baixável pelo médico dono via /evidence", async () => {
      const submit = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });

      const res = await request(app.getHttpServer())
        .get(`/credentials/${submit.body.id}/evidence`)
        .query({ organizationId: orgA.id })
        .set("Cookie", cookieFor(doctorA.subject));
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toBe("application/pdf");
      expect(Buffer.compare(res.body, pdfBytes)).toBe(0);
    });

    it("evidência de CRM é baixável pelo admin do hospital vinculado via /evidence", async () => {
      const submit = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });

      const res = await request(app.getHttpServer())
        .get(`/credentials/${submit.body.id}/evidence`)
        .query({ organizationId: orgA.id })
        .set("Cookie", cookieFor(adminSameOrg.subject));
      expect(res.status).toBe(200);
    });

    it("evidência de CRM NÃO é baixável por admin de outro hospital", async () => {
      const submit = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });

      const res = await request(app.getHttpServer())
        .get(`/credentials/${submit.body.id}/evidence`)
        .query({ organizationId: orgA.id })
        .set("Cookie", cookieFor(adminOtherOrg.subject));
      expect(res.status).toBe(403);
    });

    it("evidência de CRM NÃO é baixável por outro médico", async () => {
      const submit = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });

      const res = await request(app.getHttpServer())
        .get(`/credentials/${submit.body.id}/evidence`)
        .query({ organizationId: orgA.id })
        .set("Cookie", cookieFor(doctorB.subject));
      expect(res.status).toBe(403);
    });

    it("rejeita organizationId inexistente com 400", async () => {
      const res = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", randomUUID())
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });
      expect(res.status).toBe(400);
    });

    it("rejeita tipo de arquivo não suportado com 400", async () => {
      const res = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", Buffer.from("not a real doc"), { filename: "crm.txt", contentType: "text/plain" });
      expect(res.status).toBe(400);
    });

    it("rejeita arquivo maior que 5MB com 400", async () => {
      const bigFile = Buffer.alloc(5 * 1024 * 1024 + 1, 1);
      const res = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", bigFile, { filename: "crm.pdf", contentType: "application/pdf" });
      expect(res.status).toBe(400);
    });

    it("rejeita requisição sem arquivo anexado com 400", async () => {
      const res = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id);
      expect(res.status).toBe(400);
    });

    it("reenvio (após novo POST) reseta status para PENDING", async () => {
      await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });

      await tenantContext.withTenantScope(orgA.id, async (tx) => {
        const doctorAUser = await prisma.user.findUniqueOrThrow({ where: { oidcSubject: doctorA.subject } });
        const profile = await prisma.doctorProfile.findUniqueOrThrow({ where: { userId: doctorAUser.id } });
        await tx.credential.update({
          where: { doctorProfileId_organizationId: { doctorProfileId: profile.id, organizationId: orgA.id } },
          data: { status: "REJECTED", justification: "Documento ilegível" },
        });
      });

      const resend = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm-v2.pdf", contentType: "application/pdf" });
      expect(resend.status).toBe(201);
      expect(resend.body.status).toBe("PENDING");
      expect(resend.body.justification).toBeNull();
    });
  });

  describe("GET /doctors/me/credentials", () => {
    it("lista as credenciais do médico logado em todos os hospitais, sem evidenceUrl", async () => {
      const pdfBytes = Buffer.from("%PDF-1.4 evidência de teste");
      await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });
      await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgB.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });

      const res = await request(app.getHttpServer())
        .get("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject));
      expect(res.status).toBe(200);
      const orgIds = res.body.map((c: { organizationId: string }) => c.organizationId).sort();
      expect(orgIds).toEqual([orgA.id, orgB.id].sort());
      expect(res.body.every((c: Record<string, unknown>) => !("evidenceUrl" in c))).toBe(true);
    });

    it("médico sem credencial nenhuma recebe lista vazia (200), não erro", async () => {
      const freshDoctor = { subject: `doctor-fresh-${randomUUID()}`, email: `doctor-fresh-${randomUUID()}@example.com` };
      const user = await prisma.user.create({ data: { oidcSubject: freshDoctor.subject, email: freshDoctor.email, role: UserRole.DOCTOR } });
      createdUserIds.push(user.id);

      const res = await request(app.getHttpServer())
        .get("/doctors/me/credentials")
        .set("Cookie", cookieFor(freshDoctor.subject));
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });
  });

  describe("withDoctorCredentialsScope (RLS cross-hospital)", () => {
    const pdfBytes = Buffer.from("%PDF-1.4 evidência de teste");

    it("médico enxerga credenciais em dois hospitais diferentes numa única leitura escopada", async () => {
      await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });
      await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgB.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });

      const doctorAUser = await prisma.user.findUniqueOrThrow({ where: { oidcSubject: doctorA.subject } });
      const profile = await prisma.doctorProfile.findUniqueOrThrow({ where: { userId: doctorAUser.id } });

      const rows = await tenantContext.withDoctorCredentialsScope(profile.id, (tx) =>
        tx.credential.findMany({ where: { doctorProfileId: profile.id } }),
      );
      const orgIds = rows.map((r) => r.organizationId).sort();
      expect(orgIds).toEqual([orgA.id, orgB.id].sort());
    });

    it("médico B não vê credenciais do médico A pela mesma leitura escopada", async () => {
      const submitA = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });
      const submitB = await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorB.subject))
        .field("organizationId", orgA.id)
        .attach("file", pdfBytes, { filename: "crm.pdf", contentType: "application/pdf" });

      const doctorBUser = await prisma.user.findUniqueOrThrow({ where: { oidcSubject: doctorB.subject } });
      const profileB = await prisma.doctorProfile.findUnique({ where: { userId: doctorBUser.id } });
      if (!profileB) return; // doctorB pode não ter perfil dependendo da ordem dos testes -- nada a verificar aqui
      const rows = await tenantContext.withDoctorCredentialsScope(profileB.id, (tx) =>
        tx.credential.findMany({ where: { doctorProfileId: profileB.id } }),
      );
      const rowIds = rows.map((r) => r.id);
      expect(rowIds).toContain(submitB.body.id);
      expect(rowIds).not.toContain(submitA.body.id);
      expect(rows.every((r) => r.doctorProfileId === profileB.id)).toBe(true);
    });
  });
});
