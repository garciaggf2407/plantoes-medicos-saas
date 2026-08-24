import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "./prisma/prisma.service";

export interface HealthReport {
  status: "ok" | "degraded";
  database: "ok" | "error";
}

@Injectable()
export class AppService {
  private readonly logger = new Logger(AppService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Verifica a dependência crítica (Postgres) em vez de devolver "ok"
   * estático -- fecha o gap registrado em docs/PRD.md §9.
   *
   * Sempre responde HTTP 200, mesmo degradado, e o motivo é operacional:
   * o projeto Supabase do plano gratuito pausa após ~7 dias sem atividade,
   * e devolver 5xx nesse estado faria o Render reiniciar o serviço em
   * ciclo enquanto o banco estivesse fora. O estado real vai no corpo,
   * para quem monitora ler; o código HTTP fica reservado para "o processo
   * está de pé".
   *
   * Efeito colateral desejado: como a rota consulta o banco, um ping
   * periódico nela mantém vivos os dois relógios que derrubam a demo --
   * a hibernação do Render (15 min) e a pausa do Supabase (~7 dias).
   */
  async getHealth(): Promise<HealthReport> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: "ok", database: "ok" };
    } catch (error) {
      this.logger.error(`health: banco inacessível — ${(error as Error).message}`);
      return { status: "degraded", database: "error" };
    }
  }
}
