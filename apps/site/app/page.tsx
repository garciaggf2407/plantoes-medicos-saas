import Link from "next/link";

export default function Home() {
  return (
    <>
      <section className="mx-auto max-w-4xl px-6 py-20 text-center">
        <h1 className="font-serif text-4xl font-semibold text-primary md:text-5xl">
          Todo plantão, com o CRM comprovado antes de começar.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-foreground-secondary">
          Aval verifica, registra e audita a credencial de cada médico por hospital — pronto para
          qualquer fiscalização, sem depender de planilha ou grupo de WhatsApp.
        </p>
        <Link
          href="/demonstracao"
          className="mt-8 inline-block rounded-control bg-primary px-6 py-3 font-semibold text-white transition-colors hover:bg-primary-hover"
        >
          Solicitar demonstração
        </Link>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-16">
        <h2 className="font-serif text-2xl font-semibold text-primary">Como funciona, em 3 passos</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          <li className="rounded-card bg-surface p-6 shadow-card">
            <span className="font-serif text-3xl text-accent-gold">1</span>
            <p className="mt-3 text-foreground">Médico envia a comprovação de CRM na plataforma, por hospital.</p>
          </li>
          <li className="rounded-card bg-surface p-6 shadow-card">
            <span className="font-serif text-3xl text-accent-gold">2</span>
            <p className="mt-3 text-foreground">
              Sua equipe revisa e aprova — cada decisão fica registrada, com data e responsável.
            </p>
          </li>
          <li className="rounded-card bg-surface p-6 shadow-card">
            <span className="font-serif text-3xl text-accent-gold">3</span>
            <p className="mt-3 text-foreground">
              Se um plantão for questionado, você tem a prova em segundos, não em semanas de busca de
              e-mail.
            </p>
          </li>
        </ol>
      </section>

      <section className="mx-auto max-w-4xl px-6 py-16">
        <div className="rounded-card bg-accent-gold-bg p-8">
          <h2 className="font-serif text-2xl font-semibold text-primary">
            Segurança que não depende de checagem manual
          </h2>
          <p className="mt-4 text-foreground">
            Isolamento de dado por hospital construído no banco — não é uma checagem de tela. Trilha
            de auditoria imutável em cada decisão do hospital.
          </p>
          <Link href="/seguranca" className="mt-4 inline-block font-semibold text-primary hover:underline">
            Ver como funciona a segurança →
          </Link>
        </div>
      </section>
    </>
  );
}
