# Aval — Site de Marketing/Vendas (Design Spec)

## Contexto

`plantoes-medicos-saas` (o produto autenticado já em produção) é um marketplace B2B2C de
plantões médicos: hospitais publicam vagas, médicos se candidatam, admin do hospital aprova e
revisa evidência de CRM (`docs/superpowers/plans/2026-07-19-credencial-upload.md`).

Pesquisa de mercado (2026-07-21) mostra o espaço já disputado por operações com efeito de rede
estabelecido — Revoluna (39 mil médicos, matching por IA, 100% grátis pro médico), Pega Plantão,
MedMap, MedPlantão, Escala App, LinkEscala, Escalize, A.R Escala Médica, Meus Plantões. Nenhum
concorrente pesquisado destaca verificação de credencial auditável como diferencial central —
todos competem em velocidade/alcance de marketplace (frequentemente nativo em WhatsApp).

**Decisão de posicionamento:** não competir em marketplace/velocidade. O ativo diferenciado já
construído é o par verificação de CRM por hospital + trilha de auditoria imutável (`AuditLog`)
+ isolamento de dado por tenant (RLS no Postgres). Isso é infraestrutura de confiança/compliance,
não recurso de marketplace — vende para rede hospitalar de médio/grande porte, não pronto-socorro
isolado.

## Nome do produto

**Aval.** Termo financeiro/jurídico real (ato de garantir, endossar, responder por alguém) —
carrega a proposta de valor no próprio nome sem precisar de slogan explicativo. Domínio/marca
ainda não verificados — checar antes de registrar.

## Comprador-alvo e objetivo de conversão

- **Persona primária:** diretor(a)/gestor(a) hospitalar — decide contrato e orçamento, fala a
  língua de risco operacional e responsabilidade, não jargão técnico de segurança.
- **Objetivo único de conversão:** solicitar demonstração. Venda consultiva B2B, ciclo longo —
  **sem** cadastro self-service, **sem** preço público (evita ancoragem errada antes da
  conversa comercial).

## Modelo de monetização (contexto — não implementado neste site)

Assinatura SaaS por hospital/unidade, faixas por porte (nº de médicos credenciados ativos ou
plantões/mês) — modelo validado pelos concorrentes pesquisados (Pega Plantão, MedPlantão cobram
do hospital, não do médico). Cobrança por verificação (API de credenciamento) fica como upsell
futuro, fora do escopo deste site.

## Estrutura do site (multi-página)

| Página | Conteúdo | Objetivo |
|---|---|---|
| **Home** (`/`) | Hero (a dor: prova de CRM válido no plantão), como funciona em 3 passos, resumo de segurança, CTA | Ponto de entrada, resumo do argumento completo |
| **Segurança & Compliance** (`/seguranca`) | Verificação de CRM por hospital, trilha de auditoria imutável, isolamento por tenant (RLS), postura LGPD | Página do diferencial real — onde a engenharia já construída vira argumento de venda |
| **Como funciona** (`/como-funciona`) | Passo a passo com screenshots reais do produto (reaproveitar `reports/screenshots/*.png` já existentes — não criar mockup falso) | Prova de que o produto existe e funciona, não é vaporware |
| **Planos** (`/planos`) | Faixas por porte de hospital, sem número público, CTA de demonstração | Qualifica lead sem ancorar preço errado |
| **Sobre** (`/sobre`) | Curta, 1 seção — missão, por que compliance-first | Contexto/credibilidade |
| **Solicitar demonstração** (`/demonstracao`) | Formulário (hospital, porte, cargo, contato) | Página de conversão; CTA também repetido no header/rodapé de todas as páginas |

Idioma: PT-BR apenas (público é hospital brasileiro).

## Identidade visual

Identidade própria, **não herdada** do design system do produto autenticado (`apps/web`) — a
audiência e o contexto de uso são diferentes (venda consultiva vs. ferramenta operacional
diária), então não há por que forçar reuso.

- **Cor primária:** azul-marinho profundo (institucional — tom de seguradora/auditoria), distinto
  do azul "ação" já usado no produto.
- **Accent de confiança:** dourado/âmbar (selo/certificado) em vez de verde — verde no produto já
  significa "sucesso de interface"; dourado reforça a metáfora do nome "Aval".
- **Fundo:** off-white quente (creme), não branco puro.
- **Tipografia:** serifada em títulos (peso institucional) + Inter no corpo (legibilidade,
  consistência mínima com o ecossistema).
- **Imagens:** fotografia real (ambiente hospitalar, documento, selo) em vez de ilustração
  abstrata de SaaS genérico. **Pendência declarada:** nenhuma foto própria existe hoje — precisa
  de banco de imagens licenciado ou geração, decisão separada antes do lançamento (placeholder
  neutro até lá, nunca uma imagem apresentada como real sem ser).

Referência de categoria pesquisada: SaaS de compliance/auditoria (Vanta/Drata/Secureframe) —
confirma o vocabulário geral (muito espaço em branco, ícone de escudo/selo, cor de confiança +
accent de "aprovado", sem excesso de gradiente/hype visual), adaptado aqui para um tom mais
institucional/impresso (serifa, creme, dourado) em vez do tom "startup limpa" padrão dessas
referências, por ser mais adequado ao comprador (diretor de hospital, não desenvolvedor).

## Arquitetura técnica

- **Novo app no monorepo:** `apps/site` (Next.js, mesmo padrão de `apps/web`) — decisão: mesmo
  repositório (build/deploy/toolchain já resolvidos, sem overhead de repo novo), mas app
  isolado, sem dependência de `apps/web` ou do backend autenticado (`apps/api`). Site é
  puramente estático/ISR — nenhuma chamada à API do produto, nenhuma sessão/auth.
- **Tokens de design:** próprios de `apps/site` (Tailwind v4 config dedicada) — não compartilha
  os tokens de `apps/web`, dado que a identidade visual diverge deliberadamente.
- **Formulário de lead (`/demonstracao`):** API route dentro do próprio `apps/site`
  (`app/api/demonstracao/route.ts`) que valida o payload e envia por e-mail via Resend.
  **Pendência declarada:** exige `RESEND_API_KEY` real configurada antes de funcionar em
  produção — não há credencial hoje, isso é bloqueador de lançamento, não de desenvolvimento
  (o formulário pode e deve ser construído e testado com a chave ausente tratada como erro
  claro, não uma falha silenciosa).
- **Sem banco de dados novo:** o lead vai por e-mail, não é persistido em tabela própria neste
  escopo — decisão deliberada de simplicidade (YAGNI); se volume justificar CRM/pipeline depois,
  isso é uma iteração futura, não parte deste site.

## Testes

- Testes de componente/página (Vitest, mesmo padrão de `apps/web`) para a rota da API do
  formulário: payload válido → e-mail disparado (mock do client Resend); payload inválido → 400;
  `RESEND_API_KEY` ausente → erro claro no boot ou na chamada, nunca silencioso.
- Verificação visual manual (navegador real) de todas as 6 páginas antes de considerar pronto —
  captura de tela como evidência, mesmo padrão já usado no restante do projeto
  (`reports/screenshots/`).
- Build de produção (`pnpm --filter @plantoes/site build`) precisa rodar limpo — **nota de
  ambiente herdada:** este mesmo comando falha hoje em `apps/web` por um bug de resolução do
  `lightningcss`/Turbopack pré-existente nesta máquina (ver `.superpowers/sdd/progress.md` do
  branch `credencial-upload`); se o novo app usar o mesmo toolchain, essa falha provavelmente se
  repete e não é uma regressão introduzida aqui — verificar e registrar, não tentar corrigir
  inline a menos que bloqueie o lançamento.

## Fora de escopo (deliberado)

- Self-service signup / trial automatizado.
- Preço público.
- Versão em outro idioma além de PT-BR.
- Persistência de lead em banco/CRM.
- API de verificação de credencial como produto separado (upsell futuro, não este site).
- Redesenho do produto autenticado (`apps/web`) para consistência visual com o site — não pedido,
  não faz parte deste escopo.
