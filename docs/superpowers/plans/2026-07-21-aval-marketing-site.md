# Aval — Site de Marketing/Vendas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `apps/site`, a standalone Next.js marketing/sales site for "Aval" — six pages (Home, Segurança & Compliance, Como funciona, Planos, Sobre, Solicitar demonstração) with a single conversion goal (demo request by email), positioned as compliance/audit infrastructure for hospital networks rather than a shift marketplace.

**Architecture:** New workspace app `apps/site`, isolated from `apps/web` (product) and `apps/api` (backend) — no shared auth, no calls to the product API, own Tailwind v4 design tokens. Static/server-rendered marketing pages; one client-side form (`/demonstracao`) posts to a same-app API route that validates the payload and sends an email via Resend. No database, no persistence beyond the outbound email.

**Tech Stack:** Next.js 15.5.20 (App Router), React 19.1.0, Tailwind v4, TypeScript ^5, Vitest ^2.1.0, ESLint 9 (flat config + eslint-plugin-security), Resend (email delivery) — all versions matching `apps/web`'s already-proven toolchain in this monorepo, except Resend which is new.

## Global Constraints

- PT-BR only, no other language versions (spec: "Idioma").
- No public pricing numbers anywhere on the site — every price-adjacent surface links to `/demonstracao` instead (spec: "Planos").
- No self-service signup/trial flow — the only conversion action is the demo-request form (spec: "Comprador-alvo e objetivo de conversão").
- `apps/site` must not import from `apps/web`, must not call `apps/api`, and must not share `apps/web`'s Tailwind tokens — own design system (spec: "Identidade visual", "Arquitetura técnica").
- No new database/table for leads — the form sends an email only (spec: "Arquitetura técnica").
- Every claim made in copy (security, audit trail, RLS) must correspond to real behavior already implemented in `apps/api/src/credentials/credentials.service.ts` — no invented capability.

---

## Task 1: Scaffold `apps/site` + shared layout + Home page

**Files:**
- Create: `apps/site/package.json`
- Create: `apps/site/next.config.ts`
- Create: `apps/site/tsconfig.json`
- Create: `apps/site/postcss.config.mjs`
- Create: `apps/site/eslint.config.mjs`
- Create: `apps/site/vitest.config.ts`
- Create: `apps/site/app/globals.css`
- Create: `apps/site/components/header.tsx`
- Create: `apps/site/components/footer.tsx`
- Create: `apps/site/app/layout.tsx`
- Create: `apps/site/app/page.tsx`
- Modify: `package.json:8-14` (root — add `dev:site` script)

**Interfaces:**
- Produces: `Header` (`apps/site/components/header.tsx`, no props), `Footer` (`apps/site/components/footer.tsx`, no props) — consumed by `app/layout.tsx` and implicitly by every page task below (App Router applies the root layout to all routes).
- Produces: design tokens as Tailwind utility classes (`bg-primary`, `bg-primary-hover` (hover variant), `text-primary`, `bg-surface`, `text-foreground`, `text-foreground-secondary`, `bg-accent-gold`, `text-accent-gold`, `bg-accent-gold-bg`, `border-border`, `text-error`, `rounded-card`, `rounded-control`, `shadow-card`, `font-serif`, `font-sans`) — every later task must use only these, never raw hex or default Tailwind palette classes (matches the semantic-token convention already established in `apps/web/app/globals.css`).

- [ ] **Step 1: Create the package manifest**

`apps/site/package.json`:
```json
{
  "name": "@plantoes/site",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev --turbopack -p 3002",
    "build": "next build --turbopack",
    "start": "next start -p 3002",
    "lint": "eslint",
    "test": "vitest run"
  },
  "dependencies": {
    "next": "15.5.20",
    "react": "19.1.0",
    "react-dom": "19.1.0"
  },
  "devDependencies": {
    "@eslint/eslintrc": "^3",
    "@tailwindcss/postcss": "^4",
    "@types/node": "^20",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "eslint": "^9",
    "eslint-config-next": "15.5.20",
    "eslint-plugin-security": "^4.0.1",
    "tailwindcss": "^4",
    "typescript": "^5",
    "vitest": "^2.1.0"
  }
}
```

Port 3002 is deliberate — `apps/web` dev typically runs on 3000 and `apps/api` on 3001; this avoids collisions when all three run together.

- [ ] **Step 2: Create the Next.js/TypeScript/PostCSS/ESLint config files**

`apps/site/next.config.ts`:
```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
};

export default nextConfig;
```

`apps/site/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [
      {
        "name": "next"
      }
    ],
    "paths": {
      "@/*": ["./*"]
    }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

`apps/site/postcss.config.mjs`:
```javascript
const config = {
  plugins: ["@tailwindcss/postcss"],
};

export default config;
```

`apps/site/eslint.config.mjs`:
```javascript
import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";
import security from "eslint-plugin-security";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  security.configs.recommended,
  {
    rules: {
      "security/detect-object-injection": "off",
    },
  },
  {
    ignores: ["node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts"],
  },
];

export default eslintConfig;
```

`apps/site/vitest.config.ts` (alias resolution added so `@/...` imports work in both app code and tests — `apps/web`'s vitest config doesn't need this because its existing tests only use relative imports; `apps/site`'s Task 6 tests will use `@/lib/...`):
```typescript
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
  css: {
    postcss: {
      plugins: [],
    },
  },
  test: {
    globals: true,
  },
});
```

- [ ] **Step 3: Install dependencies from the repo root**

Run: `pnpm install`
Expected: lockfile updates, `apps/site` linked into the workspace, no errors.

- [ ] **Step 4: Create the design tokens**

`apps/site/app/globals.css`:
```css
@import "tailwindcss";

/*
 * Design tokens — identidade própria do site "Aval", deliberadamente
 * distinta da paleta operacional de apps/web (ver
 * docs/superpowers/specs/2026-07-21-aval-marketing-site-design.md):
 * tom institucional/auditoria, não "dashboard de produto".
 *
 *   Primária (marca, CTAs, header/footer)  -> primary (navy profundo)
 *   Accent de confiança/selo                -> accent-gold
 *   Fundo                                   -> background (creme quente)
 *   Superfície (cards, header)              -> surface
 *   Erro (formulário)                       -> error
 *
 * Tipografia: serifada (Fraunces) em títulos, Inter no corpo.
 */

:root {
  --background: #faf6ec;
  --foreground: #1b2230;
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --font-sans: var(--font-sans);
  --font-serif: var(--font-serif);

  --color-primary: #10243e;
  --color-primary-hover: #0b1a2c;
  --color-surface: #fffdf8;
  --color-foreground-secondary: #4b5468;
  --color-border: #e3d9c2;

  --color-accent-gold: #b08d46;
  --color-accent-gold-bg: #f5eedd;

  --color-error: #b3261e;
  --color-error-bg: #fbeceb;

  --radius-card: 1rem;
  --radius-control: 0.75rem;

  --shadow-card: 0 1px 2px rgba(16, 36, 62, 0.05), 0 12px 32px rgba(16, 36, 62, 0.08);
}

body {
  background: var(--background);
  color: var(--foreground);
  font-family: var(--font-sans), system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
}
```

- [ ] **Step 5: Create Header and Footer**

`apps/site/components/header.tsx`:
```tsx
import Link from "next/link";

const NAV_LINKS = [
  { href: "/seguranca", label: "Segurança & Compliance" },
  { href: "/como-funciona", label: "Como funciona" },
  { href: "/planos", label: "Planos" },
  { href: "/sobre", label: "Sobre" },
];

export function Header() {
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-4">
        <Link href="/" className="font-serif text-2xl font-semibold text-primary">
          Aval
        </Link>
        <nav aria-label="Navegação principal" className="hidden gap-6 text-sm font-medium text-foreground md:flex">
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-primary">
              {link.label}
            </Link>
          ))}
        </nav>
        <Link
          href="/demonstracao"
          className="rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
        >
          Solicitar demonstração
        </Link>
      </div>
    </header>
  );
}
```

`apps/site/components/footer.tsx`:
```tsx
import Link from "next/link";

const NAV_LINKS = [
  { href: "/", label: "Início" },
  { href: "/seguranca", label: "Segurança & Compliance" },
  { href: "/como-funciona", label: "Como funciona" },
  { href: "/planos", label: "Planos" },
  { href: "/sobre", label: "Sobre" },
];

export function Footer() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 text-sm text-foreground-secondary md:flex-row md:items-start md:justify-between">
        <div>
          <p className="font-serif text-xl font-semibold text-primary">Aval</p>
          <p className="mt-2 max-w-sm">
            Verificação de credencial médica e trilha de auditoria para hospitais que não podem se
            dar ao luxo de descobrir um problema tarde demais.
          </p>
        </div>
        <nav aria-label="Navegação do rodapé" className="flex flex-col gap-2">
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-primary">
              {link.label}
            </Link>
          ))}
        </nav>
        <Link
          href="/demonstracao"
          className="self-start rounded-control bg-accent-gold px-4 py-2 font-semibold text-primary transition-colors hover:opacity-90"
        >
          Solicitar demonstração
        </Link>
      </div>
    </footer>
  );
}
```

- [ ] **Step 6: Create the root layout**

`apps/site/app/layout.tsx`:
```tsx
import type { Metadata } from "next";
import { Inter, Fraunces } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-serif",
  subsets: ["latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: {
    default: "Aval — Verificação de credencial médica para hospitais",
    template: "%s · Aval",
  },
  description:
    "Aval verifica, registra e audita a credencial de cada médico por hospital — pronto para qualquer fiscalização.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className={`${inter.variable} ${fraunces.variable} antialiased`}>
        <Header />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
```

- [ ] **Step 7: Create the Home page**

`apps/site/app/page.tsx`:
```tsx
import Link from "next/link";

export default function Home() {
  return (
    <>
      <section className="mx-auto max-w-4xl px-6 py-20 text-center">
        <h1 className="font-serif text-4xl font-semibold text-primary md:text-5xl">
          Todo plantão, com o CRM comprovado antes de começar.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-foreground-secondary">
          Aval verifica, registra e audita a credencial de cada médico por hospital — pronto para
          qualquer fiscalização, sem depender de planilha ou grupo de WhatsApp.
        </p>
        <Link
          href="/demonstracao"
          className="mt-8 inline-block rounded-control bg-primary px-6 py-3 font-semibold text-white transition-colors hover:bg-primary-hover"
        >
          Solicitar demonstração
        </Link>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-16">
        <h2 className="font-serif text-2xl font-semibold text-primary">Como funciona, em 3 passos</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          <li className="rounded-card bg-surface p-6 shadow-card">
            <span className="font-serif text-3xl text-accent-gold">1</span>
            <p className="mt-3 text-foreground">Médico envia a comprovação de CRM na plataforma, por hospital.</p>
          </li>
          <li className="rounded-card bg-surface p-6 shadow-card">
            <span className="font-serif text-3xl text-accent-gold">2</span>
            <p className="mt-3 text-foreground">
              Sua equipe revisa e aprova — cada decisão fica registrada, com data e responsável.
            </p>
          </li>
          <li className="rounded-card bg-surface p-6 shadow-card">
            <span className="font-serif text-3xl text-accent-gold">3</span>
            <p className="mt-3 text-foreground">
              Se um plantão for questionado, você tem a prova em segundos, não em semanas de busca de
              e-mail.
            </p>
          </li>
        </ol>
      </section>

      <section className="mx-auto max-w-4xl px-6 py-16">
        <div className="rounded-card bg-accent-gold-bg p-8">
          <h2 className="font-serif text-2xl font-semibold text-primary">
            Segurança que não depende de checagem manual
          </h2>
          <p className="mt-4 text-foreground">
            Isolamento de dado por hospital construído no banco — não é uma checagem de tela. Trilha
            de auditoria imutável desde a primeira submissão.
          </p>
          <Link href="/seguranca" className="mt-4 inline-block font-semibold text-primary hover:underline">
            Ver como funciona a segurança →
          </Link>
        </div>
      </section>
    </>
  );
}
```

- [ ] **Step 8: Wire the root workspace script**

In `package.json` (repo root), add a `dev:site` script next to the existing `dev:web`/`dev:api` (`package.json:12-13`):
```json
    "dev:web": "pnpm --filter @plantoes/web dev",
    "dev:api": "pnpm --filter @plantoes/api start:dev",
    "dev:site": "pnpm --filter @plantoes/site dev"
```

- [ ] **Step 9: Verify lint and build**

Run: `pnpm --filter @plantoes/site lint`
Expected: no errors.

Run: `pnpm --filter @plantoes/site build`
Expected: build succeeds. **Known environment risk:** `apps/web`'s production build currently fails on this machine with a pre-existing `lightningcss`/Turbopack native-binary resolution error, confirmed unrelated to any application code (`.superpowers/sdd/progress.md` on the `credencial-upload` branch, Task 5 environment note). If `apps/site`'s build hits the identical error, that's the same pre-existing machine issue, not a regression from this task — record it in the task report and continue; do not attempt to fix the underlying `lightningcss` bug as part of this plan.

- [ ] **Step 10: Verify the Home page renders the expected content**

```bash
pnpm --filter @plantoes/site dev &
DEV_PID=$!
sleep 6
curl -s http://localhost:3002/ | grep -q "Todo plantão, com o CRM comprovado" && echo "OK: home renders expected headline" || echo "FAIL: headline not found"
curl -s http://localhost:3002/ | grep -q "Solicitar demonstração" && echo "OK: CTA present" || echo "FAIL: CTA not found"
kill $DEV_PID
```
Expected: both checks print `OK`.

- [ ] **Step 11: Commit**

```bash
git add apps/site package.json pnpm-lock.yaml
git commit -m "feat(site): scaffold apps/site with Aval design tokens and Home page"
```

---

## Task 2: Segurança & Compliance page

**Files:**
- Create: `apps/site/app/seguranca/page.tsx`

**Interfaces:**
- Consumes: design tokens from Task 1 (`bg-surface`, `rounded-card`, `shadow-card`, `text-primary`, `text-foreground-secondary`, `font-serif`).
- Produces: nothing consumed by later tasks (leaf page).

- [ ] **Step 1: Write the page**

`apps/site/app/seguranca/page.tsx`:
```tsx
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Segurança & Compliance",
  description:
    "Verificação de CRM, trilha de auditoria imutável e isolamento de dado por hospital — como a Aval garante isso na prática.",
};

const SECTIONS = [
  {
    title: "Verificação de CRM por hospital",
    body: "O médico envia a comprovação de CRM (PDF, JPG ou PNG) diretamente na plataforma, por hospital — não existe um cadastro genérico que vale para qualquer instituição. A equipe do hospital revisa e decide: aprovar ou pedir reenvio, com justificativa registrada. O arquivo de evidência nunca fica exposto por um link público — todo acesso passa pela própria aplicação, autenticado e autorizado por requisição, nunca por uma URL que possa vazar.",
  },
  {
    title: "Trilha de auditoria imutável",
    body: "Toda decisão do hospital sobre uma credencial — aprovar, pedir reenvio, marcar como expirada — gera um registro de auditoria com quem agiu, quando e por quê. Esse histórico não é editável pela interface: é a fonte de verdade para responder a qualquer questionamento sobre um plantão específico, meses depois do fato.",
  },
  {
    title: "Isolamento por hospital (RLS)",
    body: "O isolamento entre hospitais não é uma checagem feita na tela — é uma política aplicada dentro do próprio banco de dados (Row-Level Security do PostgreSQL). Mesmo que uma camada da aplicação tivesse um erro, o banco em si recusa devolver dado de um hospital para uma consulta de outro.",
  },
  {
    title: "Minimização de dado (LGPD)",
    body: "A fila de revisão do hospital mostra só o necessário para a triagem — CRM, especialidade, e-mail. O arquivo de evidência e o telefone de contato do médico só aparecem quando alguém abre aquela credencial específica, nunca na listagem. Menos dado exposto por padrão, mais fácil de justificar em uma auditoria de LGPD.",
  },
];

export default function SegurancaPage() {
  return (
    <section className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="font-serif text-4xl font-semibold text-primary">Segurança & Compliance</h1>
      <p className="mt-4 max-w-2xl text-lg text-foreground-secondary">
        Isso não é uma lista de intenções — é o que o sistema faz hoje, linha por linha.
      </p>

      <div className="mt-12 flex flex-col gap-8">
        {SECTIONS.map((section) => (
          <article key={section.title} className="rounded-card bg-surface p-6 shadow-card">
            <h2 className="font-serif text-xl font-semibold text-primary">{section.title}</h2>
            <p className="mt-3 text-foreground">{section.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Verify the page renders**

```bash
pnpm --filter @plantoes/site dev &
DEV_PID=$!
sleep 6
curl -s http://localhost:3002/seguranca | grep -q "Isolamento por hospital" && echo "OK" || echo "FAIL"
kill $DEV_PID
```
Expected: `OK`.

- [ ] **Step 3: Commit**

```bash
git add apps/site/app/seguranca
git commit -m "feat(site): add Segurança & Compliance page"
```

---

## Task 3: Como funciona page (with real product screenshots)

**Files:**
- Create: `apps/site/public/screenshots/reg-medico-plantoes-desktop.png` (copied)
- Create: `apps/site/public/screenshots/reg-admin-revisao-desktop.png` (copied)
- Create: `apps/site/public/screenshots/reg-admin-calendario-desktop.png` (copied)
- Create: `apps/site/app/como-funciona/page.tsx`

**Interfaces:**
- Consumes: design tokens from Task 1.
- Produces: nothing consumed by later tasks (leaf page).

- [ ] **Step 1: Copy real product screenshots into the site's public assets**

Next.js apps serve `public/` independently per app — `apps/site` cannot reference `reports/screenshots/*.png` directly, so copy the three most relevant existing captures (real regression screenshots from `apps/web`, not mockups):

```bash
mkdir -p apps/site/public/screenshots
cp reports/screenshots/reg-medico-plantoes-desktop.png apps/site/public/screenshots/
cp reports/screenshots/reg-admin-revisao-desktop.png apps/site/public/screenshots/
cp reports/screenshots/reg-admin-calendario-desktop.png apps/site/public/screenshots/
```

**Known gap, declared not hidden:** none of these predate the credential-upload feature specifically showing `/medico/credenciais` — that page has no captured screenshot yet anywhere in the repo. Use the three above for this task (they show real, already-working parts of the product); capture a dedicated `/medico/credenciais` screenshot as a fast-follow once the app has a stable seeded demo account, rather than blocking this task on it.

- [ ] **Step 2: Write the page**

`apps/site/app/como-funciona/page.tsx`:
```tsx
import type { Metadata } from "next";
import Image from "next/image";

export const metadata: Metadata = {
  title: "Como funciona",
  description: "Da candidatura do médico à fila de revisão do hospital — como a Aval funciona na prática.",
};

const STEPS = [
  {
    src: "/screenshots/reg-medico-plantoes-desktop.png",
    alt: "Tela do médico listando plantões disponíveis por hospital",
    title: "O médico busca plantões, hospital por hospital",
    body: "Cada candidatura já carrega o vínculo com o hospital certo — é nesse vínculo que a credencial (CRM) é verificada, não uma vez só de forma genérica.",
  },
  {
    src: "/screenshots/reg-admin-revisao-desktop.png",
    alt: "Fila de revisão do hospital com credenciais e candidaturas pendentes",
    title: "O hospital revisa numa fila única",
    body: "Credenciais pendentes de aprovação aparecem na mesma fila de revisão que o resto da operação — nenhuma ferramenta separada, nenhuma planilha paralela.",
  },
  {
    src: "/screenshots/reg-admin-calendario-desktop.png",
    alt: "Calendário consolidado de plantões da unidade hospitalar",
    title: "O plantão aprovado aparece no calendário da unidade",
    body: "Depois da aprovação, o plantão preenchido fica visível no calendário da unidade — a mesma tela que a gestão já usa no dia a dia.",
  },
];

export default function ComoFuncionaPage() {
  return (
    <section className="mx-auto max-w-5xl px-6 py-16">
      <h1 className="font-serif text-4xl font-semibold text-primary">Como funciona</h1>
      <p className="mt-4 max-w-2xl text-lg text-foreground-secondary">
        Telas reais do produto, não maquete.
      </p>

      <div className="mt-12 flex flex-col gap-16">
        {STEPS.map((step) => (
          <article key={step.src} className="flex flex-col gap-4">
            <h2 className="font-serif text-2xl font-semibold text-primary">{step.title}</h2>
            <p className="max-w-2xl text-foreground">{step.body}</p>
            <div className="overflow-hidden rounded-card border border-border shadow-card">
              <Image src={step.src} alt={step.alt} width={1280} height={800} className="w-full" />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
```

- [ ] **Step 3: Verify the page renders and images resolve**

```bash
pnpm --filter @plantoes/site dev &
DEV_PID=$!
sleep 6
curl -s http://localhost:3002/como-funciona | grep -q "Telas reais do produto" && echo "OK: page renders" || echo "FAIL: page content"
curl -s -o /dev/null -w "%{http_code}" http://localhost:3002/screenshots/reg-medico-plantoes-desktop.png | grep -q "200" && echo "OK: screenshot served" || echo "FAIL: screenshot missing"
kill $DEV_PID
```
Expected: both `OK`.

- [ ] **Step 4: Commit**

```bash
git add apps/site/app/como-funciona apps/site/public/screenshots
git commit -m "feat(site): add Como funciona page with real product screenshots"
```

---

## Task 4: Planos page

**Files:**
- Create: `apps/site/app/planos/page.tsx`

**Interfaces:**
- Consumes: design tokens from Task 1.
- Produces: nothing consumed by later tasks (leaf page).

- [ ] **Step 1: Write the page**

`apps/site/app/planos/page.tsx`:
```tsx
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Planos",
  description: "Planos Aval por porte de hospital — fale com vendas para conhecer os valores.",
};

const TIERS = [
  {
    name: "Até 100 leitos",
    description: "Ideal para hospitais e clínicas de uma unidade.",
    features: [
      "Verificação de CRM ilimitada",
      "Trilha de auditoria completa",
      "Fila de revisão integrada",
      "Suporte por e-mail",
    ],
  },
  {
    name: "100 a 300 leitos",
    description: "Para redes com mais de uma unidade.",
    features: [
      "Tudo do plano anterior",
      "Isolamento de dado por unidade (RLS dedicado)",
      "Suporte prioritário",
    ],
  },
  {
    name: "Acima de 300 leitos",
    description: "Para grandes redes hospitalares e múltiplas unidades.",
    features: [
      "Tudo do plano anterior",
      "Relatório de auditoria exportável para acreditação (ONA/JCI)",
      "Gestor de conta dedicado",
    ],
  },
];

export default function PlanosPage() {
  return (
    <section className="mx-auto max-w-5xl px-6 py-16">
      <h1 className="font-serif text-4xl font-semibold text-primary">Planos</h1>
      <p className="mt-4 max-w-2xl text-lg text-foreground-secondary">
        O valor depende do porte e do número de unidades — conversamos e montamos a proposta certa
        pro seu hospital.
      </p>

      <div className="mt-12 grid gap-6 md:grid-cols-3">
        {TIERS.map((tier) => (
          <div key={tier.name} className="flex flex-col rounded-card bg-surface p-6 shadow-card">
            <h2 className="font-serif text-xl font-semibold text-primary">{tier.name}</h2>
            <p className="mt-2 text-sm text-foreground-secondary">{tier.description}</p>
            <ul className="mt-4 flex flex-1 flex-col gap-2 text-sm text-foreground">
              {tier.features.map((feature) => (
                <li key={feature} className="flex gap-2">
                  <span className="text-accent-gold">✓</span>
                  {feature}
                </li>
              ))}
            </ul>
            <Link
              href="/demonstracao"
              className="mt-6 rounded-control bg-primary px-4 py-2 text-center font-semibold text-white transition-colors hover:bg-primary-hover"
            >
              Falar com vendas
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Verify the page renders and shows no price**

```bash
pnpm --filter @plantoes/site dev &
DEV_PID=$!
sleep 6
curl -s http://localhost:3002/planos | grep -q "Falar com vendas" && echo "OK: CTA present" || echo "FAIL"
curl -s http://localhost:3002/planos | grep -qE "R\\\$|\\\$[0-9]" && echo "FAIL: a price leaked onto the page" || echo "OK: no price on page"
kill $DEV_PID
```
Expected: both `OK`.

- [ ] **Step 3: Commit**

```bash
git add apps/site/app/planos
git commit -m "feat(site): add Planos page (tiers without public pricing)"
```

---

## Task 5: Sobre page

**Files:**
- Create: `apps/site/app/sobre/page.tsx`

**Interfaces:**
- Consumes: design tokens from Task 1.
- Produces: nothing consumed by later tasks (leaf page).

- [ ] **Step 1: Write the page**

`apps/site/app/sobre/page.tsx`:
```tsx
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sobre",
  description: "Por que a Aval existe e por que ela não é mais um marketplace de plantão médico.",
};

export default function SobrePage() {
  return (
    <section className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="font-serif text-4xl font-semibold text-primary">Sobre a Aval</h1>
      <div className="mt-8 flex flex-col gap-5 text-lg text-foreground">
        <p>
          A Aval nasceu de uma pergunta simples: se um médico atender um plantão no seu hospital
          hoje e, daqui a seis meses, alguém perguntar se o CRM dele estava válido naquele dia, você
          teria como provar?
        </p>
        <p>
          Na maioria dos hospitais, a resposta depende de e-mail, WhatsApp ou uma pasta física —
          nenhum dos três resiste a uma auditoria de verdade.
        </p>
        <p>
          Trabalhamos com uma premissa diferente da maioria das plataformas de plantão médico:
          velocidade de preenchimento de vaga não é o problema mais caro para uma rede hospitalar. O
          problema mais caro é não conseguir provar, meses depois, que o processo foi seguido.
        </p>
        <p>
          Por isso a Aval não é um marketplace — é a camada de verificação e auditoria que fica entre
          o médico e o plantão, construída para responder a uma fiscalização com uma consulta, não
          uma investigação.
        </p>
        <p>
          Se sua rede já resolveu a parte de encontrar médico e o que falta é conseguir provar que
          fez isso direito, é aí que entramos.
        </p>
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Verify the page renders**

```bash
pnpm --filter @plantoes/site dev &
DEV_PID=$!
sleep 6
curl -s http://localhost:3002/sobre | grep -q "não é um marketplace" && echo "OK" || echo "FAIL"
kill $DEV_PID
```
Expected: `OK`.

- [ ] **Step 3: Commit**

```bash
git add apps/site/app/sobre
git commit -m "feat(site): add Sobre page"
```

---

## Task 6: Demonstração page — lead form, validation, and email delivery

**Files:**
- Create: `apps/site/lib/validate-lead.ts`
- Test: `apps/site/lib/validate-lead.test.ts`
- Create: `apps/site/lib/send-lead-email.ts`
- Test: `apps/site/lib/send-lead-email.test.ts`
- Create: `apps/site/app/api/demonstracao/route.ts`
- Test: `apps/site/app/api/demonstracao/route.test.ts`
- Create: `apps/site/app/demonstracao/page.tsx`
- Modify: `apps/site/package.json` (add `resend` dependency)

**Interfaces:**
- Produces: `validateDemoRequest(input: DemoRequestInput): DemoRequestLead` (throws `Error` with a user-facing PT-BR message on invalid input) — consumed by `route.ts`.
- Produces: `sendDemoRequestEmail(lead: DemoRequestLead): Promise<void>` (throws `Error` if `RESEND_API_KEY`/`DEMO_REQUEST_TO_EMAIL` are unset, or if Resend returns an error) — consumed by `route.ts`.
- Produces: `POST /api/demonstracao` — 400 on invalid JSON or validation failure, 502 if email delivery fails, 200 `{ ok: true }` on success — consumed by `app/demonstracao/page.tsx`'s form.

- [ ] **Step 1: Add the Resend dependency**

Run: `pnpm --filter @plantoes/site add resend`
Expected: `resend` added to `apps/site/package.json` dependencies at whatever its current published version is.

- [ ] **Step 2: Write the failing validation tests**

`apps/site/lib/validate-lead.test.ts`:
```typescript
import { describe, it, expect } from "vitest";
import { validateDemoRequest } from "./validate-lead";

const VALID_INPUT = {
  hospitalName: "  Hospital Teste  ",
  hospitalSize: "100-300-leitos",
  contactName: "Ana Souza",
  contactRole: "Diretora clínica",
  contactEmail: "ana@hospital.com",
  contactPhone: "11999999999",
};

describe("validateDemoRequest", () => {
  it("trims strings and returns a normalized lead for valid input", () => {
    const lead = validateDemoRequest(VALID_INPUT);
    expect(lead).toEqual({
      hospitalName: "Hospital Teste",
      hospitalSize: "100-300-leitos",
      contactName: "Ana Souza",
      contactRole: "Diretora clínica",
      contactEmail: "ana@hospital.com",
      contactPhone: "11999999999",
    });
  });

  it("omits contactPhone when not provided", () => {
    const { contactPhone, ...rest } = VALID_INPUT;
    void contactPhone;
    const lead = validateDemoRequest(rest);
    expect(lead.contactPhone).toBeUndefined();
  });

  it("throws when hospitalName is missing", () => {
    expect(() => validateDemoRequest({ ...VALID_INPUT, hospitalName: "" })).toThrow(
      "Informe o nome do hospital",
    );
  });

  it("throws when hospitalSize is not one of the known values", () => {
    expect(() => validateDemoRequest({ ...VALID_INPUT, hospitalSize: "gigante" })).toThrow(
      "Selecione o porte do hospital",
    );
  });

  it("throws when contactEmail is not a valid email", () => {
    expect(() => validateDemoRequest({ ...VALID_INPUT, contactEmail: "not-an-email" })).toThrow(
      "Informe um e-mail válido",
    );
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `pnpm --filter @plantoes/site test -- validate-lead`
Expected: FAIL — `Cannot find module './validate-lead'`.

- [ ] **Step 4: Implement validation**

`apps/site/lib/validate-lead.ts`:
```typescript
export interface DemoRequestInput {
  hospitalName?: unknown;
  hospitalSize?: unknown;
  contactName?: unknown;
  contactRole?: unknown;
  contactEmail?: unknown;
  contactPhone?: unknown;
}

export interface DemoRequestLead {
  hospitalName: string;
  hospitalSize: string;
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactPhone?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HOSPITAL_SIZES = ["ate-100-leitos", "100-300-leitos", "acima-300-leitos"] as const;

function asTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function validateDemoRequest(input: DemoRequestInput): DemoRequestLead {
  const hospitalName = asTrimmedString(input.hospitalName);
  if (hospitalName.length < 2) {
    throw new Error("Informe o nome do hospital");
  }

  const hospitalSize = asTrimmedString(input.hospitalSize);
  if (!HOSPITAL_SIZES.includes(hospitalSize as (typeof HOSPITAL_SIZES)[number])) {
    throw new Error("Selecione o porte do hospital");
  }

  const contactName = asTrimmedString(input.contactName);
  if (contactName.length < 2) {
    throw new Error("Informe seu nome");
  }

  const contactRole = asTrimmedString(input.contactRole);
  if (contactRole.length < 2) {
    throw new Error("Informe seu cargo");
  }

  const contactEmail = asTrimmedString(input.contactEmail);
  if (!EMAIL_PATTERN.test(contactEmail)) {
    throw new Error("Informe um e-mail válido");
  }

  const contactPhoneRaw = asTrimmedString(input.contactPhone);
  const contactPhone = contactPhoneRaw.length > 0 ? contactPhoneRaw : undefined;

  return { hospitalName, hospitalSize, contactName, contactRole, contactEmail, contactPhone };
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm --filter @plantoes/site test -- validate-lead`
Expected: PASS, 5 tests.

- [ ] **Step 6: Write the failing email-delivery tests**

`apps/site/lib/send-lead-email.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

const sendMock = vi.fn();
vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(() => ({
    emails: { send: sendMock },
  })),
}));

import { sendDemoRequestEmail } from "./send-lead-email";

const LEAD = {
  hospitalName: "Hospital Teste",
  hospitalSize: "100-300-leitos",
  contactName: "Ana Souza",
  contactRole: "Diretora clínica",
  contactEmail: "ana@hospital.com",
  contactPhone: "11999999999",
};

describe("sendDemoRequestEmail", () => {
  beforeEach(() => {
    sendMock.mockReset();
    process.env.RESEND_API_KEY = "test-key";
    process.env.DEMO_REQUEST_TO_EMAIL = "vendas@aval.com.br";
  });

  it("throws when RESEND_API_KEY is missing", async () => {
    delete process.env.RESEND_API_KEY;
    await expect(sendDemoRequestEmail(LEAD)).rejects.toThrow("RESEND_API_KEY");
  });

  it("throws when DEMO_REQUEST_TO_EMAIL is missing", async () => {
    delete process.env.DEMO_REQUEST_TO_EMAIL;
    await expect(sendDemoRequestEmail(LEAD)).rejects.toThrow("DEMO_REQUEST_TO_EMAIL");
  });

  it("sends an email containing the lead details when configured", async () => {
    sendMock.mockResolvedValue({ data: { id: "abc" }, error: null });
    await sendDemoRequestEmail(LEAD);
    expect(sendMock).toHaveBeenCalledTimes(1);
    const call = sendMock.mock.calls[0][0];
    expect(call.to).toBe("vendas@aval.com.br");
    expect(call.replyTo).toBe("ana@hospital.com");
    expect(call.text).toContain("Hospital Teste");
    expect(call.text).toContain("11999999999");
  });

  it("throws when Resend returns an error", async () => {
    sendMock.mockResolvedValue({ data: null, error: { message: "invalid domain" } });
    await expect(sendDemoRequestEmail(LEAD)).rejects.toThrow("invalid domain");
  });
});
```

- [ ] **Step 7: Run the tests to verify they fail**

Run: `pnpm --filter @plantoes/site test -- send-lead-email`
Expected: FAIL — `Cannot find module './send-lead-email'`.

- [ ] **Step 8: Implement email delivery**

`apps/site/lib/send-lead-email.ts`:
```typescript
import { Resend } from "resend";
import type { DemoRequestLead } from "./validate-lead";

export async function sendDemoRequestEmail(lead: DemoRequestLead): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY não configurada — impossível enviar solicitação de demonstração");
  }
  const toAddress = process.env.DEMO_REQUEST_TO_EMAIL;
  if (!toAddress) {
    throw new Error("DEMO_REQUEST_TO_EMAIL não configurada — impossível enviar solicitação de demonstração");
  }

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from: "Aval <demonstracao@aval.com.br>",
    to: toAddress,
    replyTo: lead.contactEmail,
    subject: `Nova solicitação de demonstração — ${lead.hospitalName}`,
    text: [
      `Hospital: ${lead.hospitalName}`,
      `Porte: ${lead.hospitalSize}`,
      `Contato: ${lead.contactName} (${lead.contactRole})`,
      `E-mail: ${lead.contactEmail}`,
      lead.contactPhone ? `Telefone: ${lead.contactPhone}` : null,
    ]
      .filter((line): line is string => line !== null)
      .join("\n"),
  });

  if (error) {
    throw new Error(`Falha ao enviar e-mail via Resend: ${error.message}`);
  }
}
```

- [ ] **Step 9: Run the tests to verify they pass**

Run: `pnpm --filter @plantoes/site test -- send-lead-email`
Expected: PASS, 4 tests.

- [ ] **Step 10: Write the failing API route tests**

`apps/site/app/api/demonstracao/route.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

const validateMock = vi.fn();
const sendMock = vi.fn();

vi.mock("@/lib/validate-lead", () => ({
  validateDemoRequest: validateMock,
}));
vi.mock("@/lib/send-lead-email", () => ({
  sendDemoRequestEmail: sendMock,
}));

import { POST } from "./route";

function jsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/demonstracao", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/demonstracao", () => {
  beforeEach(() => {
    validateMock.mockReset();
    sendMock.mockReset();
  });

  it("returns 400 for invalid JSON body", async () => {
    const request = new Request("http://localhost/api/demonstracao", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not-json",
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it("returns 400 when validation fails, with the validator's message", async () => {
    validateMock.mockImplementation(() => {
      throw new Error("Informe o nome do hospital");
    });
    const response = await POST(jsonRequest({}));
    expect(response.status).toBe(400);
    const payload = await response.json();
    expect(payload.error).toBe("Informe o nome do hospital");
  });

  it("returns 502 when sending the email fails", async () => {
    validateMock.mockReturnValue({ hospitalName: "Hospital Teste" });
    sendMock.mockRejectedValue(new Error("resend down"));
    const response = await POST(jsonRequest({ hospitalName: "Hospital Teste" }));
    expect(response.status).toBe(502);
  });

  it("returns 200 when the lead is sent", async () => {
    validateMock.mockReturnValue({ hospitalName: "Hospital Teste" });
    sendMock.mockResolvedValue(undefined);
    const response = await POST(jsonRequest({ hospitalName: "Hospital Teste" }));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.ok).toBe(true);
  });
});
```

- [ ] **Step 11: Run the tests to verify they fail**

Run: `pnpm --filter @plantoes/site test -- route.test`
Expected: FAIL — `Cannot find module './route'`.

- [ ] **Step 12: Implement the API route**

`apps/site/app/api/demonstracao/route.ts`:
```typescript
import { NextResponse } from "next/server";
import { validateDemoRequest } from "@/lib/validate-lead";
import { sendDemoRequestEmail } from "@/lib/send-lead-email";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  let lead;
  try {
    lead = validateDemoRequest(body as Record<string, unknown>);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  try {
    await sendDemoRequestEmail(lead);
  } catch (err) {
    console.error("send-lead-email failed", err);
    return NextResponse.json(
      { error: "Não foi possível enviar sua solicitação agora, tente novamente." },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
```

- [ ] **Step 13: Run the tests to verify they pass**

Run: `pnpm --filter @plantoes/site test -- route.test`
Expected: PASS, 4 tests.

- [ ] **Step 14: Build the form page**

`apps/site/app/demonstracao/page.tsx`:
```tsx
"use client";

import { useState, type FormEvent } from "react";

const HOSPITAL_SIZES = [
  { value: "ate-100-leitos", label: "Até 100 leitos" },
  { value: "100-300-leitos", label: "100 a 300 leitos" },
  { value: "acima-300-leitos", label: "Acima de 300 leitos / múltiplas unidades" },
];

type SubmitState = { status: "idle" | "submitting" | "success" | "error"; message?: string };

export default function DemonstracaoPage() {
  const [state, setState] = useState<SubmitState>({ status: "idle" });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState({ status: "submitting" });

    const form = new FormData(event.currentTarget);
    const payload = {
      hospitalName: form.get("hospitalName"),
      hospitalSize: form.get("hospitalSize"),
      contactName: form.get("contactName"),
      contactRole: form.get("contactRole"),
      contactEmail: form.get("contactEmail"),
      contactPhone: form.get("contactPhone"),
    };

    try {
      const response = await fetch("/api/demonstracao", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        setState({ status: "error", message: data.error ?? "Não foi possível enviar sua solicitação." });
        return;
      }
      setState({ status: "success" });
    } catch {
      setState({ status: "error", message: "Falha de conexão. Tente novamente." });
    }
  }

  if (state.status === "success") {
    return (
      <section className="mx-auto max-w-2xl px-6 py-20 text-center">
        <h1 className="font-serif text-3xl font-semibold text-primary">Solicitação recebida</h1>
        <p className="mt-4 text-foreground-secondary">
          Vamos entrar em contato pelo e-mail informado para agendar a demonstração.
        </p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="font-serif text-3xl font-semibold text-primary">Solicitar demonstração</h1>
      <p className="mt-3 text-foreground-secondary">
        Conte um pouco sobre o seu hospital — respondemos por e-mail para agendar uma conversa.
      </p>

      <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
        <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
          Nome do hospital
          <input
            name="hospitalName"
            required
            minLength={2}
            className="rounded-control border border-border bg-surface px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
          Porte
          <select
            name="hospitalSize"
            required
            defaultValue=""
            className="rounded-control border border-border bg-surface px-3 py-2"
          >
            <option value="" disabled>
              Selecione
            </option>
            {HOSPITAL_SIZES.map((size) => (
              <option key={size.value} value={size.value}>
                {size.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
          Seu nome
          <input
            name="contactName"
            required
            minLength={2}
            className="rounded-control border border-border bg-surface px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
          Seu cargo
          <input
            name="contactRole"
            required
            minLength={2}
            className="rounded-control border border-border bg-surface px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
          E-mail
          <input
            type="email"
            name="contactEmail"
            required
            className="rounded-control border border-border bg-surface px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
          Telefone (opcional)
          <input name="contactPhone" className="rounded-control border border-border bg-surface px-3 py-2" />
        </label>

        {state.status === "error" && (
          <p role="alert" className="text-sm font-medium text-error">
            {state.message}
          </p>
        )}

        <button
          type="submit"
          disabled={state.status === "submitting"}
          className="rounded-control bg-primary px-6 py-3 font-semibold text-white transition-colors hover:bg-primary-hover disabled:opacity-60"
        >
          {state.status === "submitting" ? "Enviando…" : "Solicitar demonstração"}
        </button>
      </form>
    </section>
  );
}
```

- [ ] **Step 15: Manual smoke check of the form against a mocked env**

```bash
RESEND_API_KEY=test DEMO_REQUEST_TO_EMAIL=vendas@aval.com.br pnpm --filter @plantoes/site dev &
DEV_PID=$!
sleep 6
curl -s -X POST http://localhost:3002/api/demonstracao \
  -H "content-type: application/json" \
  -d '{}' | grep -q "Informe o nome do hospital" && echo "OK: validation error surfaces" || echo "FAIL"
kill $DEV_PID
```
Expected: `OK` (Resend call itself will fail with a real `test` key rejected by Resend's API — that's fine here, this step only checks the validation short-circuit before any network call).

- [ ] **Step 16: Commit**

```bash
git add apps/site/lib apps/site/app/api apps/site/app/demonstracao apps/site/package.json pnpm-lock.yaml
git commit -m "feat(site): add demo-request form, validation, and Resend email delivery"
```

---

## Task 7: Cross-page QA and launch checklist

**Files:**
- Modify: `apps/site/README.md` (create — env vars + launch checklist)

**Interfaces:**
- Consumes: every page/route from Tasks 1–6.
- Produces: nothing (final verification task).

- [ ] **Step 1: Full lint and build**

Run: `pnpm --filter @plantoes/site lint`
Expected: no errors.

Run: `pnpm --filter @plantoes/site build`
Expected: succeeds, or fails with the same pre-existing `lightningcss`/Turbopack error already documented in Task 1 Step 9 — if so, record it here too, do not attempt a fix.

Run: `pnpm --filter @plantoes/site test`
Expected: all tests from Task 6 pass (13 tests: 5 validate-lead + 4 send-lead-email + 4 route).

- [ ] **Step 2: Verify every page is reachable and every nav link resolves**

```bash
pnpm --filter @plantoes/site dev &
DEV_PID=$!
sleep 6
for path in / /seguranca /como-funciona /planos /sobre /demonstracao; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:3002$path")
  echo "$path -> $code"
done
kill $DEV_PID
```
Expected: `200` for all six paths.

- [ ] **Step 3: Manual browser pass**

Open `http://localhost:3002` in a real browser (per this project's established convention of verifying UI changes by hand, not just automated checks — see `_archive/athena-planning/STATE.md`'s "Login clicável" precedent). Click through Home → Segurança → Como funciona → Planos → Sobre → Solicitar demonstração, confirm: header/footer nav present on every page, CTA visible at all times, no layout break on mobile width (resize to ~375px), Planos page shows no price anywhere, screenshots on Como funciona load correctly.

- [ ] **Step 4: Document launch blockers**

`apps/site/README.md`:
```markdown
# apps/site — Aval (marketing/sales site)

Standalone Next.js marketing site. No auth, no database, no dependency on
`apps/web` or `apps/api`. See
`docs/superpowers/specs/2026-07-21-aval-marketing-site-design.md` for the
full design rationale.

## Local development

```bash
pnpm --filter @plantoes/site dev
```

Runs on http://localhost:3002.

## Required environment variables (production)

- `RESEND_API_KEY` — Resend API key for sending demo-request lead emails.
  **Not configured yet** — the `/demonstracao` form's POST will fail with a
  502 until this is set.
- `DEMO_REQUEST_TO_EMAIL` — inbox that receives demo-request leads. **Not
  configured yet.**

## Known launch blockers (declared, not fixed here)

- No real domain/DNS registered for `aval.com.br` yet — `from` address in
  `lib/send-lead-email.ts` assumes it. Update once a domain is verified
  with Resend.
- No licensed photography sourced yet (spec calls for real hospital/
  document imagery instead of generic illustration) — pages currently ship
  without hero imagery beyond the screenshot walkthrough on Como funciona.
- `pnpm --filter @plantoes/site build` may hit the same pre-existing
  `lightningcss`/Turbopack native-binary resolution error already affecting
  `apps/web` on this machine (see `.superpowers/sdd/progress.md`,
  `credencial-upload` branch, Task 5 environment note) — unrelated to this
  app's code.
```

- [ ] **Step 5: Final commit**

```bash
git add apps/site/README.md
git commit -m "docs(site): add README with env vars and launch blockers"
```
