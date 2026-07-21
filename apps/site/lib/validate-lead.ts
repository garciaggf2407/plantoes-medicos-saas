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
