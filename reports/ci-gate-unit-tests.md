# Portão de CI — job `unit-tests`

Investigação de 17/08/2026, sobre `f239dac`. Branch `worktree-ci-unit-tests-services`.

O ponto de partida era a pendência registrada no `CLAUDE.md`: *"o job `unit-tests`
do CI não provisiona Postgres/Redis/MinIO, então ele não pode passar como está"*.
Isso era verdade, mas não era a primeira barreira, e o número citado junto estava
medido no ambiente errado.

## Como isto foi verificado

O CI só dispara em push/PR para `main`, e push é proibido neste projeto — então o
workflow **não foi executado no GitHub**. O que foi executado é um ensaio local
que reproduz o job:

- containers `postgres:16`, `redis:7`, `minio/minio` compartilhando um mesmo
  namespace de rede (`--network container:<nome>`), o que faz `localhost:5432`,
  `:6379` e `:9000` resolverem entre eles **sem publicar porta no host** — o
  contorno para o PostgreSQL 16 nativo do Windows que ocupa a 5432 e que a sessão
  não tem privilégio para parar;
- a suíte rodando dentro de `node:22-bookworm`, ou seja, Linux e a mesma major do
  runner, em vez do Node 24 da máquina;
- banco virgem, migrations aplicadas pelos mesmos comandos do workflow.

O que isso **não** cobre: a sintaxe do workflow interpretada pelo GitHub Actions.
Estrutura e YAML foram validados (`js-yaml`), a sequência de comandos foi
executada, mas o arquivo nunca rodou no runner.

## Achados

### 1. pnpm 11 não roda no Node 20 — bloqueava os seis jobs

`PNPM_VERSION: "11"` com `NODE_VERSION: "20"` é uma combinação impossível. O pnpm
11 exige Node >= 22.13 e aborta na inicialização:

```
Error [ERR_UNKNOWN_BUILTIN_MODULE]: No such built-in module: node:sqlite
```

`node:sqlite` só existe a partir do Node 22. Como **todos** os seis jobs rodam
`pnpm install`, nenhum deles conseguia sequer instalar dependências — lint,
typecheck, unit-tests, build, gitleaks e `pnpm audit` incluídos. A pendência
conhecida (serviços ausentes) era real, mas ficava atrás desta.

Corrigido para `NODE_VERSION: "22"` — não 24 — porque `infra/api.Dockerfile` e
`infra/web.Dockerfile` já rodam `node:22-bookworm-slim`; subir para 24 criaria uma
terceira versão em jogo. `engines.node` no `package.json` raiz também foi corrigido
de `">=20"` para `">=22.13"`, que é a restrição real da toolchain.

### 2. Serviços ausentes — o item originalmente previsto

Postgres e Redis entraram como service containers com health-check. MinIO **não
pode** ser service container: a imagem `minio/minio` exige o argumento
`server /data`, e o bloco `services:` do GitHub Actions não aceita `command`. Sobe
num passo com `docker run`, que faz o papel dos serviços `minio` +
`minio-createbucket` do `infra/docker-compose.yml`.

Armadilha da imagem `minio/mc`: seu entrypoint é `mc`, então `docker run minio/mc
sh -c "..."` vira `mc sh` e falha com ``mc: <ERROR> `sh` is not a recognized
command``. Exige `--entrypoint sh`. O `docker-compose.yml` nunca sofreu disso
porque declara `entrypoint` explicitamente. **Esta falha só apareceu na execução —
revisão de YAML não a pegaria.**

### 3. A role de runtime nasce sem senha

A migration `app_role_grants` cria `plantoes_app` **sem senha**, de propósito
(fail-closed). Aplicar migrations não basta: é preciso rodar
`ALTER ROLE plantoes_app WITH PASSWORD ...`, que é o que
`infra/entrypoint-migrate.sh` faz para o compose. No CI isso virou um passo, usando
`prisma db execute` em vez de `psql` para não depender do que vem pré-instalado na
imagem do runner.

### 4. `DATABASE_URL` deliberadamente ausente no passo de teste

Dos 26 arquivos de teste que tocam o banco, **23 fazem
`process.env.DATABASE_URL = <url do plantoes_app>`** (forçado, imune ao ambiente) e
**3 fazem `??=`**: `test/identity/auth`, `/authorization` e `/me`.

Nesses três, uma `DATABASE_URL` vinda do workflow ganharia. Se fosse a URL de
superusuário — o gesto natural ao escrever um job — eles rodariam como `postgres`,
que **ignora Row-Level Security em silêncio**, e passariam verdes sem exercer
autorização nenhuma. Justamente os testes onde isso é mais caro.

A ausência da variável é o que mantém o `??=` caindo na role restrita. Está
comentada no `ci.yml` para não ser "consertada" por engano.

### 5. Asserção defasada em `identity/auth`

O teste forçava `COOKIE_SECURE=true` e exigia `SameSite=Lax` — contraditório sob a
implementação atual. `git log -L 45,45:src/identity/session.service.ts` mostra o
commit `c720e4c` (*"cookie de sessao usar SameSite=None em producao"*), que trocou
`sameSite: "lax"` por `sameSite: cookieSecure ? "none" : "lax"` **sem atualizar a
asserção**. O motivo da mudança está documentado no próprio serviço: front e API em
domínios diferentes em produção, e `fetch()` cross-site com `credentials:"include"`
não envia cookie `Lax`.

Corrigido para `SameSite=None`.

## Pendência aberta: cluster instável em `notifications/*`

**Não corrigido, deliberadamente.** Três execuções da suíte completa, mesma árvore,
mesmo container:

| Execução | Banco | Resultado `apps/api` |
|---|---|---|
| A | virgem | 1 arquivo vermelho — `email` (1 teste) |
| B | virgem | 2 arquivos vermelhos — `email` (2 testes), `in-app` (1) |
| C | quente (após B) | **27/27 verdes** |

As falhas mudam de identidade entre execuções e desaparecem com o banco quente. As
três asserções observadas:

- `email`: `expected [] to have a length of 1` — linha de `EmailDelivery` ainda não
  gravada quando a asserção roda;
- `email`: `expected 3 to be 2` — o handler de teste é registrado por **tipo** de
  evento e `worker.pollOnce([orgA.id])` drena todos os eventos pendentes da org, de
  modo que sobras de testes anteriores somam invocações;
- `in-app`: paginação devolvendo o mesmo id em página 1 e 2, apesar de a ordenação
  em `in-app.service.ts:102` ser estável (`[{createdAt: desc}, {id: desc}]`) —
  compatível com a lista deslocando entre as duas leituras.

Todas são consistentes com uma única causa: **os testes aguardam uma condição
específica (`waitFor(..., 5000)`) e assumem que o resto do pipeline assíncrono já
assentou.** Num banco frio isso não vale.

Consequência para o portão: **todo run de CI parte de banco recém-migrado**, que é
o pior caso. Mesmo com o provisionamento correto, `unit-tests` ficará vermelho de
forma intermitente.

Por que não foi corrigido aqui: o teste mais afetado prova **idempotência de envio
de email**. Relaxar a asserção de `2` para `3` deixaria o portão verde e destruiria
exatamente o que o teste existe para garantir. O conserto certo é de isolamento
(escopar o handler ao evento em teste, ou aguardar quiescência do outbox em vez de
uma condição pontual) — mudança que merece avaliação própria, não um atalho dentro
de uma frente de infraestrutura de CI.

## Estado final medido

Em Linux/Node 22, banco virgem, serviços de pé: **183 de 184 testes passam**
(`apps/site` 3/3, `apps/web` 1/1, `apps/api` 26 de 27 arquivos) na melhor execução;
o restante é o cluster instável acima.

`pnpm lint` limpo (1 warning preexistente em `apps/web/e2e/`, 0 erros).
`pnpm -r exec tsc --noEmit` sai 0. `gitleaks detect --no-git` sobre a árvore:
`no leaks found` — as senhas literais de CI adicionadas ao workflow
(`postgres_ci_ephemeral`, `plantoes_app_dev_local`, credenciais do MinIO) não
disparam as regras padrão.

## Correção ao `CLAUDE.md`

A armadilha #3 dizia *"`pnpm test` sozinho falha 37 testes"*. Esse 37 é um número
**local**: esta máquina tem um PostgreSQL 16 nativo do Windows (serviço
`postgresql-x64-16`) com o banco já migrado, então nenhuma das 37 falhas é de
banco — são 126 recusas na 6379 (Redis) e 54 na 9000 (MinIO), zero na 5432, zero
`P1001`. Num runner vazio quebram também os testes de banco. Quem repetir "37"
como número do CI está citando o ambiente errado.
