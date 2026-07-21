import { describe, it, expect, vi, beforeEach } from "vitest";

const { validateMock, sendMock } = vi.hoisted(() => ({
  validateMock: vi.fn(),
  sendMock: vi.fn(),
}));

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

  it("returns 400 for a JSON body that isn't an object (e.g. null)", async () => {
    const response = await POST(jsonRequest(null));
    expect(response.status).toBe(400);
    const payload = await response.json();
    expect(payload.error).toBe("JSON inválido");
    expect(validateMock).not.toHaveBeenCalled();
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
