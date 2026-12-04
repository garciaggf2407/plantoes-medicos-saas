# Upload de credencial (CRM) pelo médico — design

Status: aprovado para implementação
Data: 2026-07-18

## Contexto

Item de roadmap do README: "Fluxo de envio/reenvio de credencial (CRM) pelo médico via UI —
o backend já suporta, falta a tela". Na exploração desse design ficou claro que essa premissa
só é parcialmente verdadeira: o backend suporta *envio* de credencial como URL de evidência
(`POST /doctors/me/credentials`), mas:

- não existe endpoint para o médico *listar* as próprias credenciais (`GET /doctors/me/credentials`);
- a decisão tomada nesta sessão foi trocar o formato de evidência de link (URL colada) para
  upload de arquivo real, o que exige um endpoint de upload e um provedor de storage — nenhum
  dos dois existe hoje no projeto (sem `@aws-sdk`, `@vercel/blob`, `multer` ou bucket configurado).

Este documento cobre o escopo revisado: envio/reenvio de credencial via upload de arquivo,
numa página dedicada.

## Decisões de escopo

| Decisão | Escolha | Alternativa descartada |
|---|---|---|
| Formato de evidência | Upload de arquivo (PDF/JPG/PNG, ≤5MB) | Manter link URL (menor escopo, mas não foi o que o usuário quis) |
| Provedor de storage | MinIO (S3-compatível), no mesmo `docker-compose.yml` do projeto | Cloudflare R2 — exige conta externa até para rodar localmente |
| Transporte do arquivo | Proxy pela API (multipart POST / stream GET) | Presigned URLs direto browser↔MinIO — exigiria expor o MinIO à rede pública e reescrever a autorização de leitura fora do padrão per-request que `getCredential` já usa |
| Ponto de entrada na UI | Página dedicada `/medico/credenciais`, listando status por hospital | Inline só no fluxo de candidatura — descartado por não permitir envio preventivo antes de tentar se candidatar |
| Acesso do médico à lista de hospitais | Adicionar `UserRole.DOCTOR` ao `@Roles` de `GET /organizations` (dado sem RLS, sem PII sensível: `id`/`name`/`city`/`address`) | Endpoint novo dedicado — descartado por duplicar dado idêntico sem ganho de isolamento real |
| Listagem de credenciais do médico entre hospitais | Nova migration + policy `doctor_self_credentials` em `credentials` (`FOR SELECT USING (doctor_profile_id = current_setting('app.current_doctor_profile_id', true))`), espelhando `doctor_self_calendar` já existente para `shifts`/`applications` | Reduzir a tela para mostrar um hospital por vez, sem listagem agregada — descartado por perder a visão consolidada que motivou a página dedicada |

## Arquitetura

```
Browser (medico/credenciais)
   │ multipart POST /doctors/me/credentials
   │ GET /doctors/me/credentials
   │ GET /credentials/:id/evidence
   ▼
NestJS API (CredentialsController → CredentialsService/MinioService)
   │ valida tipo/tamanho, upsert Credential, put/get objeto
   ▼
MinIO (bucket dedicado, serviço novo no docker-compose)
```

A API nunca expõe o MinIO diretamente ao browser — todo acesso ao arquivo passa pela mesma
checagem de autorização que `getCredential` já faz hoje (dono do perfil ou admin do hospital
vinculado).

## Dados

Sem mudança de schema (colunas/tabelas). Uma migration nova é necessária mesmo assim, só de
RLS: a tabela `credentials` hoje só tem a policy `tenant_isolation` (um hospital por vez via
`app.current_organization_id`), sem a policy cross-hospital que `GET /doctors/me/credentials`
precisa. Migration nova adiciona `doctor_self_credentials`, mesmo padrão de
`doctor_self_calendar` (`20260710223000_doctor_calendar_policy`):

```sql
CREATE POLICY doctor_self_credentials ON "credentials"
  FOR SELECT
  USING (doctor_profile_id = current_setting('app.current_doctor_profile_id', true));
```

E um método novo em `TenantContextService`, espelhando `withDoctorCalendarScope`:
`withDoctorCredentialsScope(doctorProfileId, work)`, setando `app.current_doctor_profile_id`.

`Credential.evidenceUrl` passa a armazenar a *object key* no bucket MinIO em vez de uma URL
externa arbitrária — mudança de semântica do campo existente, não de estrutura. `status`
(PENDING/APPROVED/REJECTED/EXPIRED), `reviewedByUserId`, `reviewedAt`, `justification` já
cobrem o ciclo de vida necessário.

## Backend

**`CredentialsController` / `CredentialsService`:**

- `POST /doctors/me/credentials` — body muda de `{organizationId, evidenceUrl}` para
  `multipart/form-data` (`organizationId` + arquivo). Valida tipo (`application/pdf`,
  `image/jpeg`, `image/png`) e tamanho (≤5MB) antes de gravar; mesma lógica de upsert por
  `(doctorProfileId, organizationId)` já existente (reenvio zera `status`/`reviewedAt`/
  `justification`, como hoje).
- `GET /doctors/me/credentials` (novo) — lista `organizationId`, nome do hospital, `status`,
  `justification`, `createdAt` das credenciais do médico logado, usando o novo
  `withDoctorCredentialsScope` (ver Dados abaixo). Alimenta a página "Minhas credenciais".
- `GET /credentials/:id/evidence` (novo) — stream do arquivo. Reaproveita a mesma checagem de
  `getCredential`: só o médico dono ou o admin do hospital vinculado.

**`MinioService` (novo):** encapsula put/get/delete de objetos via `@aws-sdk/client-s3`
(compatível com a API S3 do MinIO). Injetado em `CredentialsService`.

**`OrganizationsController`:** `GET /organizations` passa a aceitar também `UserRole.DOCTOR`
em `@Roles` (hoje só `SUPERADMIN`). Mesmo `ListOrganizationsUseCase`, sem mudança de dado —
a tabela `organizations` não tem RLS e os campos retornados (`id`/`name`/`city`/`address`) não
são sensíveis.

**Infra:** serviço `minio` novo em `infra/docker-compose.yml`, ao lado de `postgres`/`redis`,
com criação do bucket no entrypoint de setup. Variáveis novas em `infra/.env.example`
(`MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET`).

## Frontend

Nova rota `apps/web/app/(authenticated)/medico/credenciais/page.tsx`, seguindo o padrão de
`completar-perfil`/`shift-detail` (client component, `apiFetch`, componentes de
`components/ui`).

- Lista hospitais via `GET /organizations` (já existe) cruzada com
  `GET /doctors/me/credentials`; cada hospital mostra um badge: sem credencial / PENDING /
  APPROVED / REJECTED (com `justification` visível) / EXPIRED.
- Sem credencial, REJECTED ou EXPIRED → botão "Enviar"/"Reenviar" abre form inline com
  `<input type="file" accept=".pdf,.jpg,.jpeg,.png">`. PENDING/APPROVED → só status, sem ação.
- Validação client-side (tipo/tamanho) espelha a validação do backend, evitando gastar upload
  num arquivo que a API vai rejeitar de qualquer forma.

## Tratamento de erros

- Arquivo inválido (tipo/tamanho) → `BadRequestException` com mensagem específica, mesma
  família de erro de `validateDoctorProfileInput`.
- Falha de escrita no MinIO → erro genérico ao usuário ("não foi possível enviar o arquivo
  agora"), sem detalhe de infra — segue o padrão de `REJECTION_MESSAGES` (nunca stack/detalhe
  interno pro usuário final).
- `GET /credentials/:id/evidence` sem autorização → mesmo `ForbiddenException` de
  `getCredential` hoje.

## Testes

- **Unit:** validação de tipo/tamanho de arquivo; upsert de credencial (reenvio zera
  `status`/`reviewedAt`/`justification`, já coberto hoje, cobrir também para o novo fluxo de
  arquivo).
- **Integração (Vitest, contra MinIO de teste no mesmo docker-compose):** `POST` multipart
  gravando objeto real; `GET /doctors/me/credentials` retornando só as credenciais do médico
  logado; `GET /credentials/:id/evidence` negando acesso a médico que não é dono.
- **E2E (Playwright):** médico sem credencial vê "Enviar" → envia PDF → vê PENDING; admin
  aprova pela fila de revisão já existente; médico revisita a página e vê APPROVED.
