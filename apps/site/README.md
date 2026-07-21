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
