import { describe, expect, it, vi, beforeEach } from "vitest";
import { apiFetch, apiFetchBlob, ApiError } from "./api";

describe("apiFetch", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("não força Content-Type quando o body é FormData", async () => {
    const form = new FormData();
    form.set("organizationId", "org-1");
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ id: "cred-1" }),
    });

    await apiFetch("/doctors/me/credentials", { method: "POST", body: form });

    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect((init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
  });

  it("continua forçando Content-Type json quando o body não é FormData", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, json: async () => ({}) });
    await apiFetch("/doctors/me/profile", { method: "PUT", body: JSON.stringify({ crmNumber: "x" }) });
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });
});

describe("apiFetchBlob", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("retorna um Blob quando a resposta é ok", async () => {
    const blob = new Blob(["conteúdo"], { type: "application/pdf" });
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, blob: async () => blob });
    const result = await apiFetchBlob("/credentials/cred-1/evidence?organizationId=org-1");
    expect(result).toBe(blob);
  });

  it("lança ApiError quando a resposta não é ok", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: "Forbidden" }),
    });
    await expect(apiFetchBlob("/credentials/cred-1/evidence?organizationId=org-1")).rejects.toBeInstanceOf(ApiError);
  });
});
