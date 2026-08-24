import { describe, expect, it, vi } from "vitest";
import { AppService } from "./app.service";
import type { PrismaService } from "./prisma/prisma.service";

/**
 * O /health precisa TOCAR o banco, não só responder estático.
 *
 * Dois motivos, ambos medidos em produção (18-24/08):
 * 1. O gap ja registrado no docs/PRD.md -- um health que nao verifica
 *    dependencia declara "ok" com o Postgres fora do ar.
 * 2. O projeto Supabase do plano gratuito pausa apos ~7 dias sem
 *    atividade NO BANCO. Um ping periodico so mantem o projeto vivo se
 *    a rota consultar o banco de verdade.
 */
describe("AppService.getHealth", () => {
  it("consulta o banco e reporta ok quando a consulta responde", async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ "?column?": 1 }]);
    const service = new AppService({ $queryRaw: queryRaw } as unknown as PrismaService);

    await expect(service.getHealth()).resolves.toEqual({ status: "ok", database: "ok" });
    expect(queryRaw).toHaveBeenCalledOnce();
  });

  it("reporta degraded sem lançar quando o banco falha", async () => {
    const queryRaw = vi.fn().mockRejectedValue(new Error("connection refused"));
    const service = new AppService({ $queryRaw: queryRaw } as unknown as PrismaService);

    // Nao pode lancar: devolver 5xx aqui faria o Render reiniciar em ciclo
    // enquanto o banco estivesse pausado -- trocaria um problema por outro pior.
    await expect(service.getHealth()).resolves.toEqual({ status: "degraded", database: "error" });
  });
});
