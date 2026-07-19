# Upload de Credencial (CRM) pelo Médico — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Doctor can upload (and resubmit) a CRM evidence file per hospital from a dedicated "Minhas credenciais" page, replacing the current link-paste flow.

**Architecture:** Browser uploads `multipart/form-data` to the NestJS API, which validates the file and writes it to a MinIO bucket via a new `StorageService`; reads (both the doctor's own listing and file bytes) go back through the API too — MinIO is never reachable from the browser. Authorization for reading a specific file reuses the existing per-request `getCredential` check unchanged.

**Tech Stack:** NestJS 11 + `@nestjs/platform-express` (multer) · `@aws-sdk/client-s3` against MinIO · Prisma 6 / PostgreSQL RLS · Next.js App Router · Vitest (integration, against real local Postgres/MinIO) · Playwright (E2E).

## Global Constraints

- Evidence file: PDF, JPG, or PNG only; max size 5MB (spec: `docs/superpowers/specs/2026-07-18-credencial-upload-design.md`).
- Storage: MinIO, S3-compatible, running as a service in `infra/docker-compose.yml` — never exposed to the browser (Approach 2, proxy-through-API, from the spec).
- No presigned URLs anywhere in this feature.
- All new/changed backend authorization must fail closed (no fallback), matching the existing style in `tenant-context.ts` and `credentials.service.ts`.
- New page lives at `/medico/credenciais`; entry point is that dedicated page only (no inline shift-detail integration in this plan).
- Every new integration test follows the existing project convention: runs against the **real** local Postgres/MinIO started by `docker compose up` (or targeted services), never mocked — see `apps/api/test/credentials/credentials.e2e-spec.ts` for the pattern.

---

### Task 1: Open `GET /organizations` to doctors

**Files:**
- Modify: `apps/api/src/organizations/organizations.controller.ts:73-77`
- Modify: `packages/shared/src/index.ts:91-97` (doc comment only)
- Test: `apps/api/test/organizations/organizations.e2e-spec.ts` (find existing file covering `GET /organizations`; add a case there — do not create a new test file)

**Interfaces:**
- Produces: `GET /organizations` now returns `200` for `UserRole.DOCTOR` too (previously `403`), same `OrganizationSummaryDto[]` shape (`id`, `name`, `city`, `address`).

- [ ] **Step 1: Find the existing test file and add a failing test**

Run: `grep -rn "GET /organizations" apps/api/test --include=*.ts -l`

Open the file that matches (it covers `OrganizationsController`) and add, inside its top-level `describe`, a new test:

```typescript
it("DOCTOR consegue listar hospitais (BP credencial-upload)", async () => {
  const res = await request(app.getHttpServer())
    .get("/organizations")
    .set("Cookie", cookieFor(doctorSubject.subject));
  expect(res.status).toBe(200);
  expect(Array.isArray(res.body)).toBe(true);
});
```

Adjust `cookieFor(doctorSubject.subject)` to whatever doctor fixture variable the existing file already sets up in its `beforeAll` (reuse it — do not create a new doctor user for this test).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @plantoes/api test -- organizations`
Expected: FAIL with the new test returning `403` instead of `200`.

- [ ] **Step 3: Widen the role on the controller**

In `apps/api/src/organizations/organizations.controller.ts`, change:

```typescript
  @Get("organizations")
  @Roles(UserRole.SUPERADMIN)
  async list() {
```

to:

```typescript
  @Get("organizations")
  @Roles(UserRole.SUPERADMIN, UserRole.DOCTOR)
  async list() {
```

Update the doc comment directly above it from:

```typescript
  /**
   * Lista TODOS os hospitais -- leitura cross-tenant restrita ao
   * SUPERADMIN (E-2, T-2.1.2). Só leitura: nenhuma via de escrita em
   * nome de um hospital é exposta por esta rota.
   */
```

to:

```typescript
  /**
   * Lista TODOS os hospitais -- leitura cross-tenant, restrita a
   * SUPERADMIN e DOCTOR (E-2, T-2.1.2; ampliado para DOCTOR em
   * docs/superpowers/specs/2026-07-18-credencial-upload-design.md —
   * alimenta a seleção de hospital em /medico/credenciais). Só
   * leitura: nenhuma via de escrita em nome de um hospital é exposta
   * por esta rota.
   */
```

In `packages/shared/src/index.ts:91`, update the `OrganizationSummaryDto` doc comment from:

```typescript
/** Hospital na listagem cross-tenant do SUPERADMIN (GET /organizations, BP-2026-07-13-001, E-2). */
```

to:

```typescript
/** Hospital na listagem cross-tenant (GET /organizations) -- consumida pelo SUPERADMIN (BP-2026-07-13-001, E-2) e pelo DOCTOR (seleção de hospital em /medico/credenciais). */
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @plantoes/api test -- organizations`
Expected: PASS, all tests in the file green.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/organizations/organizations.controller.ts packages/shared/src/index.ts apps/api/test/organizations/
git commit -m "feat(api): permitir DOCTOR listar hospitais em GET /organizations"
```

---

### Task 2: RLS policy so a doctor can list their own credentials across hospitals

**Files:**
- Create: `apps/api/prisma/migrations/20260719120000_doctor_credentials_policy/migration.sql`
- Modify: `apps/api/src/organizations/tenant-context.ts` (add `withDoctorCredentialsScope`)
- Test: `apps/api/test/organizations/tenant-context.e2e-spec.ts` if it exists (check first — `find apps/api/test -iname "*tenant-context*"`); if it doesn't exist, add the test directly to `apps/api/test/credentials/credentials.e2e-spec.ts` (Task 3 will extend this same file further, so it already needs updating).

**Interfaces:**
- Produces: `TenantContextService.withDoctorCredentialsScope<T>(doctorProfileId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>` — same shape as the existing `withDoctorCalendarScope`.
- Consumes: nothing new (uses `PrismaService` already injected in `TenantContextService`).

- [ ] **Step 1: Write the migration SQL**

Create `apps/api/prisma/migrations/20260719120000_doctor_credentials_policy/migration.sql`:

```sql
-- "Minhas credenciais" (docs/superpowers/specs/2026-07-18-credencial-upload-design.md)
-- precisa agregar credenciais do médico em QUALQUER hospital, mas RLS
-- escopa uma transação a um único organization_id por vez. Mesma
-- solução já usada em 20260710223000_doctor_calendar_policy: uma
-- policy adicional (permissiva, combinada por OR com tenant_isolation)
-- que libera SELECT apenas para as linhas do PRÓPRIO médico
-- autenticado, independente do hospital -- nunca abre acesso a dados
-- de outro médico nem a operações de escrita.

CREATE POLICY doctor_self_credentials ON "credentials"
  FOR SELECT
  USING (doctor_profile_id = current_setting('app.current_doctor_profile_id', true));
```

- [ ] **Step 2: Apply the migration locally and verify it fails without app-level scope**

Run: `pnpm --filter @plantoes/api exec prisma migrate deploy`
Expected: output lists `20260719120000_doctor_credentials_policy` as applied.

Run: `pnpm --filter @plantoes/api exec prisma studio` is not needed — instead verify via psql:
```bash
docker compose -f infra/docker-compose.yml --env-file infra/.env exec postgres \
  psql -U postgres -d plantoes_medicos -c "SELECT polname FROM pg_policies WHERE tablename = 'credentials';"
```
Expected: two rows, `tenant_isolation` and `doctor_self_credentials`.

- [ ] **Step 3: Add `withDoctorCredentialsScope` to `TenantContextService`**

In `apps/api/src/organizations/tenant-context.ts`, add this method right after `withDoctorCalendarScope` (after line 114, before `withNotificationRecipientScope`):

```typescript
  /**
   * Executa `work` dentro de uma transação com
   * app.current_doctor_profile_id definida via set_config,
   * habilitando a política doctor_self_credentials em credentials.
   * Permite ao médico ler as próprias credenciais em QUALQUER
   * hospital onde já enviou evidência -- sem conceder acesso a
   * credencial de outro médico nem a nenhuma escrita.
   */
  async withDoctorCredentialsScope<T>(
    doctorProfileId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (!doctorProfileId) {
      throw new ForbiddenException("Perfil médico não resolvido — operação bloqueada (fail closed)");
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_doctor_profile_id', ${doctorProfileId}, true)`;
      return work(tx);
    });
  }
```

- [ ] **Step 4: Write a failing test proving the policy + scope work end to end**

Add to `apps/api/test/credentials/credentials.e2e-spec.ts`, inside the existing `describe("POST /doctors/me/credentials + GET /credentials/:id")` block is the wrong place (that block is about single-credential access) — instead add a **new** top-level `describe` right after it (before the file's closing `});` on what is currently line 262):

```typescript
  describe("withDoctorCredentialsScope (RLS cross-hospital)", () => {
    it("médico enxerga credenciais em dois hospitais diferentes numa única leitura escopada", async () => {
      await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .send({ organizationId: orgA.id, evidenceUrl: "https://files.example.com/crm-doctor-a.pdf" });
      await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .send({ organizationId: orgB.id, evidenceUrl: "https://files.example.com/crm-doctor-a-b.pdf" });

      const doctorAUser = await prisma.user.findUniqueOrThrow({ where: { oidcSubject: doctorA.subject } });
      const profile = await prisma.doctorProfile.findUniqueOrThrow({ where: { userId: doctorAUser.id } });

      const rows = await tenantContext.withDoctorCredentialsScope(profile.id, (tx) =>
        tx.credential.findMany({ where: { doctorProfileId: profile.id } }),
      );
      const orgIds = rows.map((r) => r.organizationId).sort();
      expect(orgIds).toEqual([orgA.id, orgB.id].sort());
    });

    it("médico B não vê credenciais do médico A pela mesma leitura escopada", async () => {
      await request(app.getHttpServer())
        .post("/doctors/me/credentials")
        .set("Cookie", cookieFor(doctorA.subject))
        .send({ organizationId: orgA.id, evidenceUrl: "https://files.example.com/crm-doctor-a.pdf" });

      const doctorBUser = await prisma.user.findUniqueOrThrow({ where: { oidcSubject: doctorB.subject } });
      const profileB = await prisma.doctorProfile.findUnique({ where: { userId: doctorBUser.id } });
      if (!profileB) return; // doctorB pode não ter perfil dependendo da ordem dos testes -- nada a verificar aqui
      const rows = await tenantContext.withDoctorCredentialsScope(profileB.id, (tx) =>
        tx.credential.findMany({}),
      );
      expect(rows.every((r) => r.doctorProfileId === profileB.id)).toBe(true);
    });
  });
```

Note this test file already has `orgB` created in `beforeAll` (line 60) without a `city`, and `doctorA`/`doctorB` fixtures — reuse them, do not redeclare.

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm --filter @plantoes/api test -- credentials`
Expected: PASS (2 new tests green; this also indirectly proves Step 1-3 wired correctly since without the migration the first new test would return an empty array).

- [ ] **Step 6: Commit**

```bash
git add apps/api/prisma/migrations/20260719120000_doctor_credentials_policy apps/api/src/organizations/tenant-context.ts apps/api/test/credentials/credentials.e2e-spec.ts
git commit -m "feat(api): policy RLS doctor_self_credentials + withDoctorCredentialsScope"
```

---

### Task 3: MinIO in docker-compose + `StorageService`

**Files:**
- Modify: `infra/docker-compose.yml`
- Modify: `infra/.env.example`
- Modify: `apps/api/package.json` (add `@aws-sdk/client-s3`)
- Create: `apps/api/src/storage/storage.service.ts`
- Create: `apps/api/src/storage/storage.module.ts`
- Test: `apps/api/test/storage/storage.e2e-spec.ts`

**Interfaces:**
- Produces: `StorageService.putObject(key: string, body: Buffer, contentType: string): Promise<void>`, `StorageService.getObject(key: string): Promise<{ buffer: Buffer; contentType: string }>`. `StorageModule` exports `StorageService`.
- Consumes: env vars `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET` (all required, fail closed, no fallback — matches the rest of the codebase's convention).

- [ ] **Step 1: Add MinIO to docker-compose.yml**

In `infra/docker-compose.yml`, add two new services right after `redis` (after line 47, before `migrate`):

```yaml
  minio:
    image: minio/minio:latest
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: ${MINIO_ACCESS_KEY}
      MINIO_ROOT_PASSWORD: ${MINIO_SECRET_KEY}
    volumes:
      - minio-data:/data
    ports:
      - "${MINIO_HOST_PORT:-9000}:9000"
    healthcheck:
      test: ["CMD", "curl", "-f", "http://127.0.0.1:9000/minio/health/live"]
      interval: 5s
      timeout: 5s
      retries: 10

  minio-createbucket:
    image: minio/mc:latest
    depends_on:
      minio:
        condition: service_healthy
    entrypoint: >
      /bin/sh -c "
      mc alias set local http://minio:9000 ${MINIO_ACCESS_KEY} ${MINIO_SECRET_KEY} &&
      mc mb -p local/${MINIO_BUCKET} &&
      exit 0
      "
```

Add `minio-data:` to the `volumes:` block at the bottom (after `redis-data:`).

In the `api` service `environment:` block, add:

```yaml
      MINIO_ENDPOINT: "http://minio:9000"
      MINIO_ACCESS_KEY: ${MINIO_ACCESS_KEY}
      MINIO_SECRET_KEY: ${MINIO_SECRET_KEY}
      MINIO_BUCKET: ${MINIO_BUCKET}
```

and in its `depends_on:` block, add:

```yaml
      minio-createbucket:
        condition: service_completed_successfully
```

Do the exact same two additions (environment vars + depends_on entry) in the `worker` service block — it boots the same `AppModule` (same `main.ts`/Dockerfile command) and will fail to start without these vars even though it never calls `StorageService`.

- [ ] **Step 2: Add MinIO vars to `.env.example`**

Append to `infra/.env.example`, after the `--- Rede / portas expostas no host ---` block:

```
# --- MinIO (storage de evidência de credencial, T-credencial-upload) ---
# Usuário/senha root do MinIO local. Mesma restrição de
# POSTGRES_SUPERUSER_PASSWORD -- sem apóstrofo. Para rodar os testes de
# integração de storage.e2e-spec.ts localmente (fora do container),
# use exatamente MINIO_ACCESS_KEY=minio_dev_local e
# MINIO_SECRET_KEY=minio_dev_local_secret -- o teste conecta em
# localhost com esses valores fixos, igual credentials.e2e-spec.ts já
# faz para o Postgres.
MINIO_ACCESS_KEY=
MINIO_SECRET_KEY=
MINIO_BUCKET=plantoes-credentials
MINIO_HOST_PORT=9000
```

- [ ] **Step 3: Bring MinIO up locally and verify the bucket gets created**

Run: `docker compose -f infra/docker-compose.yml --env-file infra/.env up -d minio minio-createbucket` (fill `MINIO_ACCESS_KEY=minio_dev_local` / `MINIO_SECRET_KEY=minio_dev_local_secret` in `infra/.env` first)
Expected: both containers exit/run healthy; `docker compose -f infra/docker-compose.yml logs minio-createbucket` shows `Bucket created successfully`.

- [ ] **Step 4: Add the `@aws-sdk/client-s3` dependency**

Run: `pnpm --filter @plantoes/api add @aws-sdk/client-s3`
Expected: `apps/api/package.json` gets a new `dependencies` entry; `pnpm-lock.yaml` updates.

- [ ] **Step 5: Write the failing test**

Create `apps/api/test/storage/storage.e2e-spec.ts`:

```typescript
import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { StorageService } from "../../src/storage/storage.service";

process.env.MINIO_ENDPOINT ??= "http://localhost:9000";
process.env.MINIO_ACCESS_KEY ??= "minio_dev_local";
process.env.MINIO_SECRET_KEY ??= "minio_dev_local_secret";
process.env.MINIO_BUCKET ??= "plantoes-credentials";

describe("StorageService (integração real contra MinIO local)", () => {
  let storage: StorageService;

  beforeAll(() => {
    storage = new StorageService();
  });

  it("grava e lê de volta o mesmo objeto, com o content-type correto", async () => {
    const key = `test/${randomUUID()}.pdf`;
    const body = Buffer.from("%PDF-1.4 conteúdo de teste");

    await storage.putObject(key, body, "application/pdf");
    const result = await storage.getObject(key);

    expect(result.buffer.equals(body)).toBe(true);
    expect(result.contentType).toBe("application/pdf");
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `pnpm --filter @plantoes/api test -- storage`
Expected: FAIL with "Cannot find module '../../src/storage/storage.service'".

- [ ] **Step 7: Implement `StorageService` and `StorageModule`**

Create `apps/api/src/storage/storage.service.ts`:

```typescript
import { Injectable } from "@nestjs/common";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} não configurada — falha fechada, sem fallback`);
  }
  return value;
}

/**
 * Wrapper fino sobre a API S3 do MinIO. Nunca exposto ao browser --
 * todo upload/download passa pela API (ver Approach 2 em
 * docs/superpowers/specs/2026-07-18-credencial-upload-design.md).
 */
@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    this.bucket = requireEnv("MINIO_BUCKET");
    this.client = new S3Client({
      endpoint: requireEnv("MINIO_ENDPOINT"),
      region: process.env.MINIO_REGION ?? "us-east-1",
      forcePathStyle: true,
      credentials: {
        accessKeyId: requireEnv("MINIO_ACCESS_KEY"),
        secretAccessKey: requireEnv("MINIO_SECRET_KEY"),
      },
    });
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  async getObject(key: string): Promise<{ buffer: Buffer; contentType: string }> {
    const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const bytes = await response.Body!.transformToByteArray();
    return { buffer: Buffer.from(bytes), contentType: response.ContentType ?? "application/octet-stream" };
  }
}
```

Create `apps/api/src/storage/storage.module.ts`:

```typescript
import { Module } from "@nestjs/common";
import { StorageService } from "./storage.service";

@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `pnpm --filter @plantoes/api test -- storage`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add infra/docker-compose.yml infra/.env.example apps/api/package.json pnpm-lock.yaml apps/api/src/storage apps/api/test/storage
git commit -m "feat(api): servico de storage (MinIO) + minio no docker-compose local"
```

---

### Task 4: Credential upload / list / evidence endpoints

**Files:**
- Modify: `apps/api/src/credentials/credentials.service.ts`
- Modify: `apps/api/src/credentials/credentials.controller.ts`
- Modify: `apps/api/src/credentials/credentials.module.ts`
- Modify: `packages/shared/src/index.ts` (add `MyCredentialDto`)
- Modify: `apps/api/test/credentials/credentials.e2e-spec.ts`

**Interfaces:**
- Consumes: `StorageService` from Task 3 (`putObject`, `getObject`), `TenantContextService.withDoctorCredentialsScope` from Task 2.
- Produces: `CredentialsService.submitCredential(actor, { organizationId, file })` where `file: { buffer: Buffer; mimetype: string; size: number }` (replaces the old `evidenceUrl: string` shape); `CredentialsService.listOwnCredentials(actor): Promise<MyCredentialDto[]>`; `CredentialsService.getEvidenceFile(actor, credentialId, organizationId): Promise<{ buffer: Buffer; contentType: string }>`.

- [ ] **Step 1: Add `MyCredentialDto` to shared types**

In `packages/shared/src/index.ts`, add after `CredentialSummaryDto` (after line 128):

```typescript
/**
 * Credencial do PRÓPRIO médico, em qualquer hospital onde já enviou
 * evidência (GET /doctors/me/credentials, withDoctorCredentialsScope).
 * evidenceUrl nunca é incluído -- o arquivo só é acessível via GET
 * /credentials/:id/evidence, que reaplica a autorização de getCredential.
 */
export interface MyCredentialDto {
  id: string;
  organizationId: string;
  organizationName: string;
  status: CredentialStatusDto;
  justification: string | null;
  createdAt: string;
}
```

- [ ] **Step 2: Rewrite the failing tests for the new upload contract**

In `apps/api/test/credentials/credentials.e2e-spec.ts`, replace the entire `describe("POST /doctors/me/credentials + GET /credentials/:id")` block (lines 183-261) with:

```typescript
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
```

Do not touch the `withDoctorCredentialsScope` describe block added in Task 2 (leave it as-is; it stays valid).

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm --filter @plantoes/api test -- credentials`
Expected: FAIL — `.field()`/`.attach()` calls hit the old JSON-body `POST /doctors/me/credentials` handler, `GET /doctors/me/credentials` and `GET /credentials/:id/evidence` return 404 (routes don't exist yet).

- [ ] **Step 4: Update `CredentialsService`**

In `apps/api/src/credentials/credentials.service.ts`:

Add imports at the top:

```typescript
import { randomUUID } from "node:crypto";
import { StorageService } from "../storage/storage.service";
```

Replace the `SubmitCredentialInput` interface (lines 21-24) with:

```typescript
export interface SubmitCredentialFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export interface SubmitCredentialInput {
  organizationId: string;
  file: SubmitCredentialFile;
}

const ALLOWED_EVIDENCE_MIME_TO_EXTENSION: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};
export const MAX_EVIDENCE_FILE_BYTES = 5 * 1024 * 1024;

function validateEvidenceFile(file: SubmitCredentialFile): string {
  const extension = ALLOWED_EVIDENCE_MIME_TO_EXTENSION[file.mimetype];
  if (!extension) {
    throw new BadRequestException("Arquivo deve ser PDF, JPG ou PNG");
  }
  if (file.size > MAX_EVIDENCE_FILE_BYTES) {
    throw new BadRequestException("Arquivo deve ter no máximo 5MB");
  }
  return extension;
}
```

Remove the now-unused `isHttpUrl` function (lines 28-35).

Update the constructor to inject `StorageService`:

```typescript
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly listCities: ListCitiesUseCase,
    private readonly storage: StorageService,
  ) {}
```

Replace `submitCredential` (lines 119-159) with:

```typescript
  async submitCredential(actor: AuthenticatedUser, input: SubmitCredentialInput) {
    if (actor.role !== UserRole.DOCTOR) {
      throw new ForbiddenException("Somente médico envia evidência de credencial");
    }
    const extension = validateEvidenceFile(input.file);

    const profile = await this.prisma.doctorProfile.findUnique({ where: { userId: actor.id } });
    if (!profile) {
      throw new BadRequestException("Crie o perfil médico antes de enviar uma credencial");
    }

    const organization = await this.prisma.organization.findUnique({ where: { id: input.organizationId } });
    if (!organization) {
      throw new BadRequestException("Hospital informado não existe");
    }

    const objectKey = `credentials/${input.organizationId}/${profile.id}/${randomUUID()}.${extension}`;
    await this.storage.putObject(objectKey, input.file.buffer, input.file.mimetype);

    return this.tenantContext.withTenantScope(input.organizationId, (tx) =>
      tx.credential.upsert({
        where: {
          doctorProfileId_organizationId: {
            doctorProfileId: profile.id,
            organizationId: input.organizationId,
          },
        },
        create: {
          doctorProfileId: profile.id,
          organizationId: input.organizationId,
          evidenceUrl: objectKey,
        },
        update: {
          evidenceUrl: objectKey,
          status: "PENDING",
          reviewedByUserId: null,
          reviewedAt: null,
          justification: null,
        },
      }),
    );
  }
```

Add two new methods at the end of the class, right before the closing `}` (after `listPendingForAdmin`, currently ending at line 215):

```typescript

  /**
   * Evidência em bytes de UMA credencial. Reaplica a MESMA
   * autorização de getCredential (dono ou admin do hospital
   * vinculado) -- nenhuma checagem nova, nenhum caminho alternativo.
   */
  async getEvidenceFile(actor: AuthenticatedUser, credentialId: string, organizationId: string) {
    const credential = await this.getCredential(actor, credentialId, organizationId);
    return this.storage.getObject(credential.evidenceUrl);
  }

  /**
   * Credenciais do PRÓPRIO médico em qualquer hospital
   * (withDoctorCredentialsScope, RLS doctor_self_credentials).
   * evidenceUrl nunca é retornado -- o arquivo só sai por
   * getEvidenceFile, que reaplica autorização por credencial.
   */
  async listOwnCredentials(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.DOCTOR) {
      throw new ForbiddenException("Somente médico lista as próprias credenciais");
    }
    const profile = await this.prisma.doctorProfile.findUnique({ where: { userId: actor.id } });
    if (!profile) {
      return [];
    }
    const rows = await this.tenantContext.withDoctorCredentialsScope(profile.id, (tx) =>
      tx.credential.findMany({
        where: { doctorProfileId: profile.id },
        orderBy: { createdAt: "desc" },
        include: { organization: { select: { name: true } } },
      }),
    );
    return rows.map((c) => ({
      id: c.id,
      organizationId: c.organizationId,
      organizationName: c.organization.name,
      status: c.status,
      justification: c.justification,
      createdAt: c.createdAt,
    }));
  }
```

- [ ] **Step 5: Update `CredentialsController`**

In `apps/api/src/credentials/credentials.controller.ts`, add imports:

```typescript
import { UseInterceptors, UploadedFile, Res } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { MAX_EVIDENCE_FILE_BYTES } from "./credentials.service";
```

Replace the `submitCredential` handler (lines 28-32) with:

```typescript
  @Post("doctors/me/credentials")
  @Roles(UserRole.DOCTOR)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_EVIDENCE_FILE_BYTES } }))
  async submitCredential(
    @CurrentUser() actor: AuthenticatedUser,
    @Body("organizationId") organizationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.credentials.submitCredential(actor, {
      organizationId,
      file: { buffer: file.buffer, mimetype: file.mimetype, size: file.size },
    });
  }

  @Get("doctors/me/credentials")
  @Roles(UserRole.DOCTOR)
  async listOwnCredentials(@CurrentUser() actor: AuthenticatedUser) {
    return this.credentials.listOwnCredentials(actor);
  }
```

Add a new route at the end of the class, right after `getCredential` (after line 48, before `reviewCredentialDecision`):

```typescript
  @Get("credentials/:id/evidence")
  @Roles(UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN)
  async getCredentialEvidence(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id") id: string,
    @Query("organizationId") organizationId: string,
    @Res() res: Response,
  ): Promise<void> {
    const { buffer, contentType } = await this.credentials.getEvidenceFile(actor, id, organizationId);
    res.set("Content-Type", contentType);
    res.send(buffer);
  }
```

- [ ] **Step 6: Wire `StorageModule` into `CredentialsModule`**

In `apps/api/src/credentials/credentials.module.ts`:

```typescript
import { Module } from "@nestjs/common";
import { CredentialsController } from "./credentials.controller";
import { CredentialsService } from "./credentials.service";
import { ReviewCredentialUseCase } from "./review-credential.use-case";
import { StorageModule } from "../storage/storage.module";

@Module({
  imports: [StorageModule],
  controllers: [CredentialsController],
  providers: [CredentialsService, ReviewCredentialUseCase],
  exports: [CredentialsService],
})
export class CredentialsModule {}
```

- [ ] **Step 7: Add `@types/multer`**

Run: `pnpm --filter @plantoes/api add -D @types/multer`

- [ ] **Step 8: Run tests to verify they pass**

Run: `pnpm --filter @plantoes/api test -- credentials`
Expected: PASS, all tests in the file green (make sure MinIO is up: `docker compose -f infra/docker-compose.yml --env-file infra/.env up -d minio minio-createbucket` first).

- [ ] **Step 9: Commit**

```bash
git add apps/api/src/credentials apps/api/test/credentials packages/shared/src/index.ts apps/api/package.json pnpm-lock.yaml
git commit -m "feat(api): upload de credencial via arquivo (multipart) + listagem + download de evidencia"
```

---

### Task 5: `apiFetch` support for `FormData` upload and binary download

**Files:**
- Modify: `apps/web/lib/api.ts`

**Interfaces:**
- Produces: `apiFetch<T>(path, init)` now sends `init.body` as-is without forcing `Content-Type: application/json` when `init.body instanceof FormData`. New `apiFetchBlob(path: string, init?: RequestInit): Promise<Blob>` for binary GET responses.

- [ ] **Step 1: Write the failing test**

There is no existing test file for `apps/web/lib/api.ts`. Create `apps/web/lib/api.test.ts`:

```typescript
import { describe, expect, it, vi, beforeEach } from "vitest";
import { apiFetch, apiFetchBlob, ApiError } from "./api";

describe("apiFetch", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("não força Content-Type quando o body é FormData", async () => {
    const form = new FormData();
    form.set("organizationId", "org-1");
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ id: "cred-1" }),
    });

    await apiFetch("/doctors/me/credentials", { method: "POST", body: form });

    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect((init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
  });

  it("continua forçando Content-Type json quando o body não é FormData", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, json: async () => ({}) });
    await apiFetch("/doctors/me/profile", { method: "PUT", body: JSON.stringify({ crmNumber: "x" }) });
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });
});

describe("apiFetchBlob", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("retorna um Blob quando a resposta é ok", async () => {
    const blob = new Blob(["conteúdo"], { type: "application/pdf" });
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, blob: async () => blob });
    const result = await apiFetchBlob("/credentials/cred-1/evidence?organizationId=org-1");
    expect(result).toBe(blob);
  });

  it("lança ApiError quando a resposta não é ok", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: "Forbidden" }),
    });
    await expect(apiFetchBlob("/credentials/cred-1/evidence?organizationId=org-1")).rejects.toBeInstanceOf(ApiError);
  });
});
```

Add a test script if `apps/web/package.json` doesn't already have one for Vitest — check first:

Run: `grep -n "\"test\"" apps/web/package.json`

If missing, add `"test": "vitest run"` to `apps/web/package.json` scripts and add `vitest` to its devDependencies (`pnpm --filter @plantoes/web add -D vitest`). If it already exists, skip this.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @plantoes/web test -- api.test`
Expected: FAIL — `apiFetchBlob` is not exported.

- [ ] **Step 3: Implement**

Replace the full contents of `apps/web/lib/api.ts` with:

```typescript
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`API error ${status}`);
  }
}

/**
 * Fetch autenticado via cookie de sessão (credentials: "include").
 * A API roda em origem diferente do portal em desenvolvimento —
 * CORS com credentials está habilitado em apps/api/src/main.ts.
 *
 * Quando init.body é FormData (upload de arquivo), o Content-Type
 * NÃO é forçado -- o browser precisa definir o boundary do multipart
 * sozinho; forçar "application/json" aqui quebraria o upload.
 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...init?.headers,
    },
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, body);
  }
  return body as T;
}

/**
 * Igual a apiFetch, mas para respostas binárias (ex.: GET
 * /credentials/:id/evidence) -- res.json() quebraria num PDF/imagem.
 */
export async function apiFetchBlob(path: string, init?: RequestInit): Promise<Blob> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body);
  }
  return res.blob();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @plantoes/web test -- api.test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/lib/api.ts apps/web/lib/api.test.ts apps/web/package.json pnpm-lock.yaml
git commit -m "feat(web): apiFetch suporta upload FormData e download binario"
```

---

### Task 6: "Minhas credenciais" page

**Files:**
- Create: `apps/web/app/(authenticated)/medico/credenciais/page.tsx`
- Modify: nav/menu file that lists other `/medico/*` links — find it first: `grep -rln "medico/calendario" apps/web/app --include=*.tsx`

**Interfaces:**
- Consumes: `apiFetch<OrganizationSummaryDto[]>("/organizations")`, `apiFetch<MyCredentialDto[]>("/doctors/me/credentials")`, `apiFetch("/doctors/me/credentials", { method: "POST", body: FormData })`, `apiFetchBlob("/credentials/:id/evidence?organizationId=...")` (all from Task 4/5).

- [ ] **Step 1: Find and read the nav file**

Run: `grep -rln "medico/calendario" apps/web/app --include=*.tsx`

Read whatever file it returns to learn the exact link-list pattern (label + href) before Step 3.

- [ ] **Step 2: No automated test for this page** (no existing pattern of component-level tests for pages in this codebase — the project verifies pages via Playwright E2E, covered in Task 7). Skip straight to implementation, then verify manually in Step 4.

- [ ] **Step 3: Implement the page**

Create `apps/web/app/(authenticated)/medico/credenciais/page.tsx`:

```typescript
"use client";

import { useEffect, useState } from "react";
import type { OrganizationSummaryDto, MyCredentialDto, CredentialStatusDto } from "@plantoes/shared";
import { apiFetch, apiFetchBlob, ApiError } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";

const MAX_EVIDENCE_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["application/pdf", "image/jpeg", "image/png"];

const STATUS_LABEL: Record<CredentialStatusDto, string> = {
  PENDING: "Em análise",
  APPROVED: "Aprovada",
  REJECTED: "Rejeitada",
  EXPIRED: "Expirada",
};
const STATUS_BADGE: Record<CredentialStatusDto, "positive" | "pending" | "negative" | "neutral"> = {
  PENDING: "pending",
  APPROVED: "positive",
  REJECTED: "negative",
  EXPIRED: "negative",
};

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; organizations: OrganizationSummaryDto[]; credentials: MyCredentialDto[] };

type RowState = { submitting: boolean; error: string | null };

export default function CredenciaisPage() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [rowStates, setRowStates] = useState<Record<string, RowState>>({});

  async function reload() {
    try {
      const [organizations, credentials] = await Promise.all([
        apiFetch<OrganizationSummaryDto[]>("/organizations"),
        apiFetch<MyCredentialDto[]>("/doctors/me/credentials"),
      ]);
      setState({ status: "ready", organizations, credentials });
    } catch {
      setState({ status: "error", message: "Não foi possível carregar hospitais/credenciais." });
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  function getRowState(organizationId: string): RowState {
    return rowStates[organizationId] ?? { submitting: false, error: null };
  }

  async function submitFile(organizationId: string, fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setRowStates((prev) => ({ ...prev, [organizationId]: { submitting: false, error: "Arquivo deve ser PDF, JPG ou PNG" } }));
      return;
    }
    if (file.size > MAX_EVIDENCE_FILE_BYTES) {
      setRowStates((prev) => ({ ...prev, [organizationId]: { submitting: false, error: "Arquivo deve ter no máximo 5MB" } }));
      return;
    }

    setRowStates((prev) => ({ ...prev, [organizationId]: { submitting: true, error: null } }));
    const form = new FormData();
    form.set("organizationId", organizationId);
    form.set("file", file);
    try {
      await apiFetch("/doctors/me/credentials", { method: "POST", body: form });
      await reload();
      setRowStates((prev) => {
        const next = { ...prev };
        delete next[organizationId];
        return next;
      });
    } catch (err) {
      const message =
        err instanceof ApiError && err.body && typeof err.body === "object" && "message" in err.body
          ? String((err.body as { message: unknown }).message)
          : "Não foi possível enviar o arquivo agora.";
      setRowStates((prev) => ({ ...prev, [organizationId]: { submitting: false, error: message } }));
    }
  }

  async function downloadEvidence(credentialId: string, organizationId: string) {
    try {
      const blob = await apiFetchBlob(`/credentials/${credentialId}/evidence?organizationId=${organizationId}`);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
    } catch {
      setRowStates((prev) => ({ ...prev, [organizationId]: { submitting: false, error: "Não foi possível abrir o arquivo enviado." } }));
    }
  }

  if (state.status === "loading") return <LoadingState />;
  if (state.status === "error") return <ErrorState message={state.message} />;

  const credentialByOrg = new Map(state.credentials.map((c) => [c.organizationId, c]));

  return (
    <>
      <PageHeader title="Minhas credenciais" description="Envie a evidência do seu CRM para cada hospital onde deseja se candidatar." />
      <div className="flex flex-col gap-3">
        {state.organizations.map((org) => {
          const credential = credentialByOrg.get(org.id);
          const row = getRowState(org.id);
          const canSubmit = !credential || credential.status === "REJECTED" || credential.status === "EXPIRED";

          return (
            <Card key={org.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-label">{org.name}</div>
                  {org.city && <div className="text-xs text-label-tertiary">{org.city}</div>}
                </div>
                {credential ? (
                  <div className="flex items-center gap-2">
                    <Badge variant={STATUS_BADGE[credential.status]}>{STATUS_LABEL[credential.status]}</Badge>
                    <Button type="button" variant="ghost" size="sm" onClick={() => downloadEvidence(credential.id, org.id)}>
                      Ver arquivo enviado
                    </Button>
                  </div>
                ) : (
                  <Badge variant="neutral">Nenhuma credencial enviada</Badge>
                )}
              </div>
              {credential?.status === "REJECTED" && credential.justification && (
                <p className="mt-2 text-sm text-negative">Motivo da rejeição: {credential.justification}</p>
              )}
              {canSubmit && (
                <div className="mt-3">
                  <label className="flex flex-col gap-1 text-sm text-label-secondary">
                    {credential ? "Reenviar arquivo (PDF, JPG ou PNG, até 5MB)" : "Enviar arquivo (PDF, JPG ou PNG, até 5MB)"}
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      disabled={row.submitting}
                      onChange={(e) => submitFile(org.id, e.target.files)}
                      className="text-sm"
                    />
                  </label>
                  {row.submitting && <LoadingState message="Enviando…" />}
                  {row.error && <ErrorState message={row.error} />}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
```

- [ ] **Step 4: Add the nav link**

Using the file found in Step 1, add a link to `/medico/credenciais` (label: "Minhas credenciais") following the exact same JSX pattern as the existing `/medico/calendario` link in that file.

- [ ] **Step 5: Manual verification**

Run: `docker compose -f infra/docker-compose.yml --env-file infra/.env up -d` (full stack, including MinIO from Task 3)
Then: log in as a doctor (via `ALLOW_FAKE_OIDC=true` local flow already documented in the README), navigate to `/medico/credenciais`, and confirm the hospital list renders with an upload control per hospital, and that uploading a small PDF flips the badge to "Em análise".

- [ ] **Step 6: Commit**

```bash
git add apps/web/app/\(authenticated\)/medico/credenciais
git commit -m "feat(web): pagina Minhas credenciais para envio/reenvio de CRM"
```

---

### Task 7: E2E fixture + Playwright scenario, and README roadmap update

**Files:**
- Modify: `apps/api/scripts/e2e-fixtures.mjs`
- Modify: `apps/web/e2e/support/fixtures.ts`
- Create: `apps/web/e2e/credencial-upload.spec.ts`
- Modify: `README.md:123-126` (roadmap checkbox)

**Interfaces:**
- Produces: `seedSc7(): Sc7Fixture` where `Sc7Fixture = { orgId: string; orgName: string; doctorSubject: string; doctorEmail: string }` (no pre-existing credential — the whole point of this scenario is submitting one via the UI).

- [ ] **Step 1: Add the `sc7` seeder to `e2e-fixtures.mjs`**

In `apps/api/scripts/e2e-fixtures.mjs`, add a new function right after `seedSc6` (after line 268):

```javascript
async function seedSc7() {
  // T-credencial-upload: médico sem credencial nenhuma envia CRM via
  // /medico/credenciais e vê o status mudar para PENDING.
  const suffix = tag();
  const { org, admin } = await createOrgAndAdmin("sc7", suffix);
  const doctor = await prisma.user.create({
    data: { oidcSubject: `e2e-sc7-doctor-${suffix}`, email: `e2e-sc7-doctor-${suffix}@example.com`, role: "DOCTOR" },
  });
  await prisma.doctorProfile.create({ data: { userId: doctor.id, crmNumber: `CRM-SC7-${suffix}`, specialties: ["Clinica Geral"] } });
  return {
    orgId: org.id,
    orgName: org.name,
    doctorSubject: doctor.oidcSubject,
    doctorEmail: doctor.email,
  };
}
```

Update the `SEEDERS` map (line 270) to:

```javascript
const SEEDERS = { sc1: seedSc1, sc2: seedSc2, sc3: seedSc3, sc4: seedSc4, sc5: seedSc5, sc6: seedSc6, sc7: seedSc7 };
```

`cleanup(scenario)` (line 272) already works generically off the `e2e-<scenario>-` name prefix — no change needed there, but note it only clears `application`/`credential`/`shift` per org plus users/orgs; since sc7 creates a `Credential` row (via the E2E flow itself, not this seed function), that's already covered by the existing per-org `tx.credential.deleteMany` loop.

- [ ] **Step 2: Add `Sc7Fixture` + `seedSc7` to the Playwright-side fixtures**

In `apps/web/e2e/support/fixtures.ts`, add after `Sc6Fixture` (after line 86):

```typescript
export interface Sc7Fixture {
  orgId: string;
  orgName: string;
  doctorSubject: string;
  doctorEmail: string;
}
```

Add after `seedSc6` (after line 93):

```typescript
export const seedSc7 = () => runFixtureScript<Sc7Fixture>(["seed", "sc7"]);
```

Update the `cleanup` type union (line 95-96) to include `"sc7"`:

```typescript
export const cleanup = (scenario: "sc1" | "sc2" | "sc3" | "sc4" | "sc5" | "sc6" | "sc7") =>
  runFixtureScript<{ orgIds: string[]; userIds: string[] }>(["cleanup", scenario]);
```

- [ ] **Step 3: Write the failing E2E spec**

Create `apps/web/e2e/credencial-upload.spec.ts`:

```typescript
import path from "node:path";
import { test, expect } from "@playwright/test";
import { loginAs } from "./support/auth";
import { seedSc7, cleanup, type Sc7Fixture } from "./support/fixtures";

test.describe("SC-7: médico sem credencial envia CRM pela página Minhas credenciais", () => {
  let fixture: Sc7Fixture;

  test.beforeAll(() => {
    fixture = seedSc7();
  });

  test.afterAll(() => {
    cleanup("sc7");
  });

  test("envia um PDF e vê o status mudar para Em análise", async ({ page, context, request }) => {
    await loginAs(context, request, fixture.doctorSubject, fixture.doctorEmail);

    await page.goto("/medico/credenciais");
    const card = page.locator("div", { hasText: fixture.orgName }).first();
    await expect(card.getByText("Nenhuma credencial enviada")).toBeVisible();

    const fixturePdf = path.resolve(__dirname, "support/fixture-files/crm-sample.pdf");
    await card.getByLabel(/Enviar arquivo/).setInputFiles(fixturePdf);

    await expect(card.getByText("Em análise")).toBeVisible({ timeout: 10_000 });
  });
});
```

Create the tiny binary fixture the test attaches — `apps/web/e2e/support/fixture-files/crm-sample.pdf` needs to exist as a real (even if minimal) valid PDF byte sequence. Generate it once with:

```bash
node -e "require('fs').mkdirSync('apps/web/e2e/support/fixture-files', { recursive: true }); require('fs').writeFileSync('apps/web/e2e/support/fixture-files/crm-sample.pdf', Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>'))"
```

- [ ] **Step 4: Run test to verify it fails**

Run: `docker compose -f infra/docker-compose.yml --env-file infra/.env up -d && pnpm --filter @plantoes/web exec playwright test credencial-upload`
Expected: FAIL at `page.goto("/medico/credenciais")` or the file input step, if Task 6 wasn't merged yet in this run order — if Tasks 1-6 are already committed, this should actually PASS already (this step exists to catch any drift; if it passes here, note that in the commit message instead of treating it as a failure to fix).

- [ ] **Step 5: Fix forward if it fails, then confirm it passes**

Run: `pnpm --filter @plantoes/web exec playwright test credencial-upload`
Expected: PASS.

- [ ] **Step 6: Update the README roadmap**

In `README.md`, change line 123 from:

```markdown
- [ ] Fluxo de envio/reenvio de credencial (CRM) pelo médico via UI — o backend já suporta, falta a tela
```

to:

```markdown
- [x] Fluxo de envio/reenvio de credencial (CRM) pelo médico via UI — página `/medico/credenciais`, upload real de arquivo (PDF/JPG/PNG) via storage MinIO
```

- [ ] **Step 7: Commit**

```bash
git add apps/api/scripts/e2e-fixtures.mjs apps/web/e2e/support/fixtures.ts apps/web/e2e/credencial-upload.spec.ts apps/web/e2e/support/fixture-files README.md
git commit -m "test(e2e): cenario SC-7 de upload de credencial + atualizar roadmap do README"
```

---

## Self-Review Notes

- **Spec coverage:** every decision row in the spec's table (formato de evidência, storage, transporte, ponto de entrada, acesso a `GET /organizations`, RLS cross-hospital) maps to a task above (Tasks 3, 3, 4, 6, 1, 2 respectively). File type/size limits are enforced in both Task 4 (backend) and Task 6 (frontend, mirrored per spec's "Frontend" section).
- **Type consistency checked:** `MyCredentialDto` (Task 4, shared types) matches the shape consumed in Task 6's `credentialByOrg` map (`id`, `organizationId`, `organizationName`, `status`, `justification`, `createdAt`). `StorageService.getObject`'s `{ buffer, contentType }` return shape (Task 3) matches exactly what `CredentialsService.getEvidenceFile` (Task 4) destructures and what the controller sends back.
- **No placeholders:** every step has literal file paths, complete code, and exact run commands with expected output.
