import type { Metadata } from "next";
import Image from "next/image";

export const metadata: Metadata = {
  title: "Como funciona",
  description: "Da candidatura do médico à fila de revisão do hospital — como a Aval funciona na prática.",
};

const STEPS = [
  {
    src: "/screenshots/reg-medico-plantoes-desktop.png",
    alt: "Tela do médico listando plantões disponíveis por hospital",
    title: "O médico busca plantões, hospital por hospital",
    body: "Cada candidatura já carrega o vínculo com o hospital certo — é nesse vínculo que a credencial (CRM) é verificada, não uma vez só de forma genérica.",
    width: 1280,
    height: 900,
  },
  {
    src: "/screenshots/reg-admin-revisao-desktop.png",
    alt: "Fila de revisão do hospital com credenciais e candidaturas pendentes",
    title: "O hospital revisa numa fila única",
    body: "Credenciais pendentes de aprovação aparecem na mesma fila de revisão que o resto da operação — nenhuma ferramenta separada, nenhuma planilha paralela.",
    width: 1280,
    height: 900,
  },
  {
    src: "/screenshots/reg-admin-calendario-desktop.png",
    alt: "Calendário consolidado de plantões da unidade hospitalar",
    title: "O plantão aprovado aparece no calendário da unidade",
    body: "Depois da aprovação, o plantão preenchido fica visível no calendário da unidade — a mesma tela que a gestão já usa no dia a dia.",
    width: 1280,
    height: 1149,
  },
];

export default function ComoFuncionaPage() {
  return (
    <section className="mx-auto max-w-5xl px-6 py-16">
      <h1 className="font-serif text-4xl font-semibold text-primary">Como funciona</h1>
      <p className="mt-4 max-w-2xl text-lg text-foreground-secondary">
        Telas reais do produto, não maquete.
      </p>

      <div className="mt-12 flex flex-col gap-16">
        {STEPS.map((step) => (
          <article key={step.src} className="flex flex-col gap-4">
            <h2 className="font-serif text-2xl font-semibold text-primary">{step.title}</h2>
            <p className="max-w-2xl text-foreground">{step.body}</p>
            <div className="overflow-hidden rounded-card border border-border shadow-card">
              <Image src={step.src} alt={step.alt} width={step.width} height={step.height} className="w-full" />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
