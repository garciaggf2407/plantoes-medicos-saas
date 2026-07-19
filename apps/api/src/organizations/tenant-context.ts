import { ForbiddenException, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthenticatedUser } from "../identity/guards/authentication.guard";

/**
 * Contexto de tenant obrigatório. organizationId nunca é lido de
 * body/query/header do request — sempre da sessão autenticada
 * (req.user, populado por AuthenticationGuard a partir do cookie
 * assinado) ou de um recurso já carregado e verificado no servidor.
 */
@Injectable()
export class TenantContextService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * organizationId de um hospital_admin. Falha fechada: lança
   * ForbiddenException se o usuário autenticado não tiver hospital
   * associado — não existe fallback para tenant global.
   */
  requireHospitalOrganizationId(user: AuthenticatedUser): string {
    if (!user.organizationId) {
      throw new ForbiddenException(
        "Usuário sem hospital associado — operação requer tenant resolvido, sem fallback global",
      );
    }
    return user.organizationId;
  }

  /**
   * Confirma que um recurso já carregado (ex.: um Shift buscado por
   * id) pertence ao organizationId esperado antes de qualquer efeito
   * colateral. Usado quando o tenant da operação vem do recurso
   * (ex.: candidatura de médico a um plantão de um hospital
   * específico), nunca de um campo enviado pelo cliente.
   */
  assertResourceBelongsToOrganization(
    resourceOrganizationId: string,
    expectedOrganizationId: string,
  ): void {
    if (resourceOrganizationId !== expectedOrganizationId) {
      throw new ForbiddenException("Recurso não pertence ao hospital esperado");
    }
  }

  /**
   * Executa `work` dentro de uma transação Prisma com a variável de
   * sessão do Postgres app.current_organization_id definida via
   * set_config (parametrizado — nunca por interpolação de string),
   * a mesma variável lida pelas políticas de RLS criadas em
   * rls_and_constraints. App e banco ficam sempre de acordo sobre o
   * tenant corrente da unidade de trabalho.
   *
   * Falha fechada: organizationId vazio/indefinido nunca chega a
   * abrir uma transação — a operação é rejeitada antes de tocar o
   * banco.
   */
  async withTenantScope<T>(
    organizationId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (!organizationId) {
      throw new ForbiddenException("Tenant não resolvido — operação bloqueada (fail closed)");
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${organizationId}, true)`;
      return work(tx);
    });
  }

  /**
   * Executa `work` dentro de uma transação com
   * app.current_actor_user_id definida via set_config, habilitando a
   * política self_authored_global_log para registrar auditoria de
   * ações pessoais sem hospital associado (ex.: médico altera o
   * próprio perfil). Não concede acesso a nenhuma linha com
   * organization_id preenchido — apenas libera INSERT com
   * organization_id nulo e ator igual ao usuário autenticado.
   */
  async withSelfAuthoredAudit<T>(
    actorId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (!actorId) {
      throw new ForbiddenException("Ator não resolvido — operação bloqueada (fail closed)");
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_actor_user_id', ${actorId}, true)`;
      return work(tx);
    });
  }

  /**
   * Executa `work` dentro de uma transação com
   * app.current_doctor_profile_id definida via set_config,
   * habilitando as políticas doctor_self_calendar em applications e
   * shifts. Permite ao médico ler suas próprias candidaturas
   * aprovadas e os plantões correspondentes em QUALQUER hospital
   * (RLS normalmente escopa uma transação a um único
   * organization_id) — sem conceder acesso a dados de outro médico
   * nem a nenhuma escrita.
   */
  async withDoctorCalendarScope<T>(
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

  /**
   * Executa `work` dentro de uma transação com
   * app.current_actor_user_id definida via set_config, habilitando as
   * políticas notification_recipient_select/update em notifications
   * (T-5.1.3). Permite ao usuário ler e marcar como lida suas
   * próprias notificações vindas de QUALQUER hospital (mesma
   * necessidade cross-organização de withDoctorCalendarScope) — sem
   * conceder acesso a nenhuma notificação de outro usuário.
   */
  async withNotificationRecipientScope<T>(
    userId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (!userId) {
      throw new ForbiddenException("Usuário não resolvido — operação bloqueada (fail closed)");
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_actor_user_id', ${userId}, true)`;
      return work(tx);
    });
  }
}
