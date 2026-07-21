import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sobre",
  description: "Por que a Aval existe e por que ela não é mais um marketplace de plantão médico.",
};

export default function SobrePage() {
  return (
    <section className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="font-serif text-4xl font-semibold text-primary">Sobre a Aval</h1>
      <div className="mt-8 flex flex-col gap-5 text-lg text-foreground">
        <p>
          A Aval nasceu de uma pergunta simples: se um médico atender um plantão no seu hospital
          hoje e, daqui a seis meses, alguém perguntar se o CRM dele estava válido naquele dia, você
          teria como provar?
        </p>
        <p>
          Na maioria dos hospitais, a resposta depende de e-mail, WhatsApp ou uma pasta física —
          nenhum dos três resiste a uma auditoria de verdade.
        </p>
        <p>
          Trabalhamos com uma premissa diferente da maioria das plataformas de plantão médico:
          velocidade de preenchimento de vaga não é o problema mais caro para uma rede hospitalar. O
          problema mais caro é não conseguir provar, meses depois, que o processo foi seguido.
        </p>
        <p>
          Por isso a Aval não é um marketplace — é a camada de verificação e auditoria que fica entre
          o médico e o plantão, construída para responder a uma fiscalização com uma consulta, não
          uma investigação.
        </p>
        <p>
          Se sua rede já resolveu a parte de encontrar médico e o que falta é conseguir provar que
          fez isso direito, é aí que entramos.
        </p>
      </div>
    </section>
  );
}
