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
