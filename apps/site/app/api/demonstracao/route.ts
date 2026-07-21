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

  if (typeof body !== "object" || body === null) {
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
