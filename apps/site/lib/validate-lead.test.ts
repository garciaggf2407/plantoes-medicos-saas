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
