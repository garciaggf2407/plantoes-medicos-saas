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
