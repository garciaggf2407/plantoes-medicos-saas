import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Segurança & Compliance",
  description:
    "Verificação de CRM, trilha de auditoria imutável e isolamento de dado por hospital — como a Aval garante isso na prática.",
};

const SECTIONS = [
  {
    title: "Verificação de CRM por hospital",
    body: "O médico envia a comprovação de CRM (PDF, JPG ou PNG) diretamente na plataforma, por hospital — não existe um cadastro genérico que vale para qualquer instituição. A equipe do hospital revisa e decide: aprovar ou pedir reenvio, com justificativa registrada. O arquivo de evidência nunca fica exposto por um link público — todo acesso passa pela própria aplicação, autenticado e autorizado por requisição, nunca por uma URL que possa vazar.",
  },
  {
    title: "Trilha de auditoria imutável",
    body: "Toda decisão do hospital sobre uma credencial — aprovar, pedir reenvio, marcar como expirada — gera um registro de auditoria com quem agiu, quando e por quê. Esse histórico não é editável pela interface: é a fonte de verdade para responder a qualquer questionamento sobre um plantão específico, meses depois do fato.",
  },
  {
    title: "Isolamento por hospital (RLS)",
    body: "O isolamento entre hospitais não é uma checagem feita na tela — é uma política aplicada dentro do próprio banco de dados (Row-Level Security do PostgreSQL). Mesmo que uma camada da aplicação tivesse um erro, o banco em si recusa devolver dado de um hospital para uma consulta de outro.",
  },
  {
    title: "Minimização de dado (LGPD)",
    body: "A fila de revisão do hospital mostra só o necessário para a triagem — CRM, especialidade, e-mail. O arquivo de evidência e o telefone de contato do médico só aparecem quando alguém abre aquela credencial específica, nunca na listagem. Menos dado exposto por padrão, mais fácil de justificar em uma auditoria de LGPD.",
  },
];

export default function SegurancaPage() {
  return (
    <section className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="font-serif text-4xl font-semibold text-primary">Segurança & Compliance</h1>
      <p className="mt-4 max-w-2xl text-lg text-foreground-secondary">
        Isso não é uma lista de intenções — é o que o sistema faz hoje, linha por linha.
      </p>

      <div className="mt-12 flex flex-col gap-8">
        {SECTIONS.map((section) => (
          <article key={section.title} className="rounded-card bg-surface p-6 shadow-card">
            <h2 className="font-serif text-xl font-semibold text-primary">{section.title}</h2>
            <p className="mt-3 text-foreground">{section.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
