# Plantões Médicos

SaaS multi-tenant de gestão de plantões médicos: hospitais publicam vagas, médicos se candidatam, admins credenciam e aprovam — com isolamento de dados garantido no nível do banco, não só na camada de aplicação.

> Projeto pessoal de estudo/portfólio, construído do zero (schema, API, frontend, testes, observabilidade e deploy).

## 🔗 Demo ao vivo

**[plantoes-medicos-saas.vercel.app](https://plantoes-medicos-saas.vercel.app)**

A API e o banco da demo rodam em planos gratuitos que hibernam. A primeira visita após horas parada leva cerca de 1 minuto para acordar a API; se a página ficar em "Carregando…", espere esse tempo.

Cadastro self-serve de médico (sem convite) — crie uma conta direto na página de cadastro e explore o portal do médico. Hospitais não são mais auto-cadastráveis: são semeados a partir do CNES/DataSUS (rede pública e privada — CNES é cadastro obrigatório para qualquer estabelecimento de saúde no Brasil) e o admin de cada um é convidado pelo superadmin, o mesmo fluxo de produção. Login é OIDC de verdade; em ambiente sem credenciais de provedor configuradas, cai automaticamente num double local — e-mails de notificação vão só pro console, não pra caixa de entrada.

## Índice

- [Visão geral](#visão-geral)
- [Screenshots](#screenshots)
- [Arquitetura](#arquitetura)
- [Stack](#stack)
- [Como rodar localmente](#como-rodar-localmente)
- [Testes](#testes)
- [Estrutura do monorepo](#estrutura-do-monorepo)
- [Decisões técnicas que valem destaque](#decisões-técnicas-que-valem-destaque)
- [Como foi construído](#como-foi-construído)
- [Roadmap](#roadmap)
- [Licença](#licença)

## Visão geral

Três perfis de usuário, cada um com um fluxo completo:

| Perfil | O que faz |
|---|---|
| **Hospital** (`HOSPITAL_ADMIN`) | Publica, edita e cancela plantões. Revisa e aprova/rejeita candidaturas de médicos e credenciais (CRM). Mantém o perfil público do hospital (cidade, descrição). |
| **Médico** (`DOCTOR`) | Busca plantões por cidade/especialidade/valor, se candidata, acompanha em calendário visual, recebe notificações. |
| **Superadmin** | Enxerga todos os hospitais em modo leitura (auditado), sem poder de escrita sobre dados de terceiros. |

## Screenshots

| Portal do médico | Portal do hospital |
|---|---|
| ![Listagem de plantões](reports/screenshots/reg-medico-plantoes-desktop.png) | ![Gestão de plantões](reports/screenshots/reg-admin-plantoes-desktop.png) |
| ![Detalhe de plantão](reports/screenshots/reg-medico-plantao-detalhe-desktop.png) | ![Fila de revisão](reports/screenshots/reg-admin-revisao-desktop.png) |
| ![Calendário do médico](reports/screenshots/reg-medico-calendario-desktop.png) | ![Calendário do hospital](reports/screenshots/reg-admin-calendario-desktop.png) |

![Navegação do administrador do hospital](docs/media/plantoes-demo.gif)

Administrador do hospital na versão local, com dados de teste: gestão de plantões, fila de revisão de credenciais e candidaturas, calendário e perfil.

## Arquitetura

```
┌─────────────┐        ┌──────────────────┐        ┌─────────────┐
│   Next.js   │  HTTP  │      NestJS       │  SQL   │  PostgreSQL │
│   (apps/    │◄──────►│     (apps/api)    │◄──────►│  + RLS por  │
│    web)     │        │                   │        │   tenant    │
└─────────────┘        └─────────┬─────────┘        └─────────────┘
                                  │ outbox
                                  ▼
                         ┌─────────────────┐
                         │  Worker (BullMQ  │
                         │   + Redis)       │───► Email transacional
                         │  notificações    │
                         └─────────────────┘
```

- **Multi-tenancy real**: cada hospital é uma `Organization`; isolamento reforçado por Row-Level Security no Postgres (`apps/api/src/organizations/tenant-context.ts`), não apenas por `WHERE organizationId = ?` na aplicação — um bug de query não vaza dados de outro tenant.
- **Outbox transacional**: eventos de domínio (candidatura aprovada, credencial revisada) são gravados na mesma transação que a mudança de estado, depois publicados por um worker assíncrono — sem perda de notificação em caso de falha entre "salvar" e "notificar".
- **Observabilidade**: OpenTelemetry (traces + métricas) instrumentado desde o início, não como afterthought.
- **Autenticação**: OIDC real via `jose`, com um provider fake local (`ALLOW_FAKE_OIDC`) só para dev/demo — nunca ativável em produção por design (`fail closed` se `OIDC_ISSUER_URL` estiver vazio e a flag não for setada).

## Stack

**Backend** — NestJS · Prisma · PostgreSQL (RLS) · Redis + BullMQ · OpenTelemetry · Vitest
**Frontend** — Next.js (App Router) · React · FullCalendar · Playwright (E2E)
**Infra** — Docker Compose · pnpm workspaces (monorepo)

## Como rodar localmente

```bash
# 1. Variáveis de ambiente
cp infra/.env.example infra/.env   # preencher os valores — nunca commitar infra/.env

# 2. Subir tudo (Postgres, Redis, migrations, API, worker, web)
docker compose -f infra/docker-compose.yml --env-file infra/.env up -d

# App em http://localhost:3000, API em http://localhost:3001
```

`docker compose up` sozinho já aplica as migrations e sobe a role de runtime restrita (`plantoes_app`, sujeita a RLS) antes de subir API/worker — nenhum passo manual extra numa máquina limpa.

Para desenvolvimento sem Docker (hot reload):

```bash
pnpm install
pnpm --filter @plantoes/api start:dev   # API
pnpm --filter @plantoes/web dev         # Web
```

## Testes

```bash
pnpm test                 # unit + integração (Vitest) em todos os workspaces
pnpm --filter @plantoes/web exec playwright test   # E2E
```

A API tem 186 testes (27 arquivos). Os de integração precisam de Postgres, Redis e um servidor S3 (adobe/s3mock) no ar; o `infra/docker-compose.yml` sobe os três.

## Estrutura do monorepo

```
apps/
  api/     NestJS — módulos: identity, organizations, shifts, applications,
           credentials, notifications, calendar, observability
  web/     Next.js — portais medico/, admin/, admin/superadmin/
  site/    Site de marketing do Aval, a marca comercial do produto
packages/
  shared/  Tipos e DTOs compartilhados entre api e web
infra/     Docker Compose, Dockerfiles, script de migração
docs/      PRD, runbooks e, em docs/design, os specs e planos de design
reports/   Relatórios de regressão E2E + screenshots
```

## Decisões técnicas que valem destaque

- **Concorrência em aprovação de candidatura**: duas candidaturas simultâneas para a mesma vaga são resolvidas com `SELECT FOR UPDATE`, não com otimismo + retry — evita condição de corrida em vez de só detectá-la depois.
- **Cidade como filtro validado, não texto livre**: a cidade do médico é sempre validada contra `Organization.city` já cadastradas, evitando o clássico "Campinas" vs "campinas" vs "Campinas-SP" como entidades distintas.
- **Superadmin é read-only por design**: nenhuma rota de escrita em nome de um hospital é exposta ao superadmin — provisionamento continua um ato deliberado e auditado, não um efeito colateral de navegação.

## Como foi construído

Este projeto foi feito com assistência de IA. Usei o Claude Code para escrever boa parte do código, dos testes e da documentação. Parte dos commits traz a linha `Co-Authored-By`, e o histórico não foi reescrito.

As decisões de projeto, e a revisão do que a IA produziu, foram minhas. Os pontos principais:

- Isolamento entre hospitais no banco. O `organizationId` vem sempre da sessão autenticada, nunca do corpo ou da query da requisição, e as tabelas de cada hospital têm política de Row-Level Security nas migrations. A API roda com uma role restrita (`plantoes_app`), sujeita a essas políticas.
- Concorrência na aprovação de candidatura. Um índice único parcial no banco garante que um plantão nunca tenha duas candidaturas aprovadas. O `SELECT ... FOR UPDATE` na linha do plantão serializa decisões simultâneas antes de qualquer `UPDATE`; sem ele, duas decisões ao mesmo tempo podiam gerar um deadlock do Postgres em vez de um conflito limpo.
- Notificações por outbox. O evento é gravado na mesma transação da decisão e um worker o publica depois, então uma falha entre salvar e notificar não perde o evento.
- Testes. A API tem 186 testes de unidade e integração, em 27 arquivos, que rodam contra Postgres real. Parte deles também precisa de Redis e de um servidor S3 (adobe/s3mock).

## Roadmap

- [x] Fluxo de envio/reenvio de credencial (CRM) pelo médico via UI — página `/medico/credenciais`, upload real de arquivo (PDF/JPG/PNG) via storage S3
- [ ] Ativar credenciais reais de provedor OIDC (Google) na demo pública — código já pronto (`RealOidcProvider`, genérico via discovery), falta só configurar `OIDC_ISSUER_URL`/`OIDC_CLIENT_ID`/`OIDC_CLIENT_SECRET` no ambiente
- [ ] Tela de notificações in-app (backend pronto — outbox + worker + email)
- [ ] Provisionamento de hospital e convite de admin para hospital *já existente* via UI de superadmin (backend pronto nos dois casos — `POST /organizations` e `POST /organizations/:id/admins` — falta só a tela; a leitura em `organization-detail.tsx` continua deliberadamente só-leitura, ver comentário no arquivo)

## Licença

[MIT](LICENSE).
