import Link from "next/link";

const NAV_LINKS = [
  { href: "/", label: "Início" },
  { href: "/seguranca", label: "Segurança & Compliance" },
  { href: "/como-funciona", label: "Como funciona" },
  { href: "/planos", label: "Planos" },
  { href: "/sobre", label: "Sobre" },
];

export function Footer() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 text-sm text-foreground-secondary md:flex-row md:items-start md:justify-between">
        <div>
          <p className="font-serif text-xl font-semibold text-primary">Aval</p>
          <p className="mt-2 max-w-sm">
            Verificação de credencial médica e trilha de auditoria para hospitais que não podem se
            dar ao luxo de descobrir um problema tarde demais.
          </p>
        </div>
        <nav aria-label="Navegação do rodapé" className="flex flex-col gap-2">
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-primary">
              {link.label}
            </Link>
          ))}
        </nav>
        <Link
          href="/demonstracao"
          className="self-start rounded-control bg-accent-gold px-4 py-2 font-semibold text-primary transition-colors hover:opacity-90"
        >
          Solicitar demonstração
        </Link>
      </div>
    </footer>
  );
}
