import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Planos",
  description: "Planos Aval por porte de hospital — fale com vendas para conhecer os valores.",
};

const TIERS = [
  {
    name: "Até 100 leitos",
    description: "Ideal para hospitais e clínicas de uma unidade.",
    features: [
      "Verificação de CRM ilimitada",
      "Trilha de auditoria completa",
      "Fila de revisão integrada",
      "Suporte por e-mail",
    ],
  },
  {
    name: "100 a 300 leitos",
    description: "Para redes com mais de uma unidade.",
    features: [
      "Tudo do plano anterior",
      "Isolamento de dado por unidade dentro da mesma rede",
      "Suporte prioritário",
    ],
  },
  {
    name: "Acima de 300 leitos",
    description: "Para grandes redes hospitalares e múltiplas unidades.",
    features: [
      "Tudo do plano anterior",
      "Dados de auditoria completos para apoiar acreditação (ONA/JCI)",
      "Gestor de conta dedicado",
    ],
  },
];

export default function PlanosPage() {
  return (
    <section className="mx-auto max-w-5xl px-6 py-16">
      <h1 className="font-serif text-4xl font-semibold text-primary">Planos</h1>
      <p className="mt-4 max-w-2xl text-lg text-foreground-secondary">
        O valor depende do porte e do número de unidades — conversamos e montamos a proposta certa
        pro seu hospital.
      </p>

      <div className="mt-12 grid gap-6 md:grid-cols-3">
        {TIERS.map((tier) => (
          <div key={tier.name} className="flex flex-col rounded-card bg-surface p-6 shadow-card">
            <h2 className="font-serif text-xl font-semibold text-primary">{tier.name}</h2>
            <p className="mt-2 text-sm text-foreground-secondary">{tier.description}</p>
            <ul className="mt-4 flex flex-1 flex-col gap-2 text-sm text-foreground">
              {tier.features.map((feature) => (
                <li key={feature} className="flex gap-2">
                  <span className="text-accent-gold" aria-hidden="true">✓</span>
                  {feature}
                </li>
              ))}
            </ul>
            <Link
              href="/demonstracao"
              className="mt-6 rounded-control bg-primary px-4 py-2 text-center font-semibold text-white transition-colors hover:bg-primary-hover"
            >
              Falar com vendas
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
