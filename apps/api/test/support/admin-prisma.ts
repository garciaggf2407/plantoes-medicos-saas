import { PrismaClient } from "@prisma/client";

/**
 * Conexão privilegiada usada SOMENTE em limpeza de fixtures de
 * teste (ex.: apagar audit_logs, que é imutável para a role de
 * runtime da aplicação por design — ver migration
 * audit_log_immutable). Nunca usar fora de afterAll/afterEach.
 *
 * A URL vem de TEST_ADMIN_DATABASE_URL quando definida (o CI define,
 * porque o Postgres de la tem outra senha de superusuario) e cai na URL
 * do Postgres local de desenvolvimento quando nao.
 */
const DEFAULT_ADMIN_DATABASE_URL =
  "postgresql://postgres:athena_dev_local@localhost:5432/plantoes_medicos?schema=public";

export function createAdminPrismaForTestCleanup(): PrismaClient {
  return new PrismaClient({
    datasources: {
      db: { url: process.env.TEST_ADMIN_DATABASE_URL ?? DEFAULT_ADMIN_DATABASE_URL },
    },
  });
}
