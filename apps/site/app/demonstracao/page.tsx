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
