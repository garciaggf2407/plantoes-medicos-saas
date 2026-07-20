import path from "node:path";
import { test, expect } from "@playwright/test";
import { loginAs } from "./support/auth";
import { seedSc7, cleanup, type Sc7Fixture } from "./support/fixtures";

test.describe("SC-7: médico sem credencial envia CRM pela página Minhas credenciais", () => {
  let fixture: Sc7Fixture;

  test.beforeAll(() => {
    fixture = seedSc7();
  });

  test.afterAll(() => {
    cleanup("sc7");
  });

  test("envia um PDF e vê o status mudar para Em análise", async ({ page, context, request }) => {
    await loginAs(context, request, fixture.doctorSubject, fixture.doctorEmail);

    await page.goto("/medico/credenciais");
    // Cada hospital renderiza via <Card> (div.rounded-card.bg-surface.shadow-card,
    // ver components/ui/card.tsx) -- com 60+ hospitais na lista (dados reais de
    // CNES), um locator genérico `div` com hasText casaria com todo ancestral
    // (incluindo o wrapper que envolve todos os cards), não só o card deste
    // hospital; escopar pela classe do Card garante exatamente 1 elemento.
    const card = page.locator(".rounded-card.bg-surface.shadow-card").filter({ hasText: fixture.orgName });
    await expect(card.getByText("Nenhuma credencial enviada")).toBeVisible();

    const fixturePdf = path.resolve(__dirname, "support/fixture-files/crm-sample.pdf");
    await card.getByLabel(/Enviar arquivo/).setInputFiles(fixturePdf);

    await expect(card.getByText("Em análise")).toBeVisible({ timeout: 10_000 });
  });
});
