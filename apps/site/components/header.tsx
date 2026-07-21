import Link from "next/link";

const NAV_LINKS = [
  { href: "/seguranca", label: "Segurança & Compliance" },
  { href: "/como-funciona", label: "Como funciona" },
  { href: "/planos", label: "Planos" },
  { href: "/sobre", label: "Sobre" },
];

export function Header() {
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-4">
        <Link href="/" className="font-serif text-2xl font-semibold text-primary">
          Aval
        </Link>
        <nav aria-label="Navegação principal" className="hidden gap-6 text-sm font-medium text-foreground md:flex">
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-primary">
              {link.label}
            </Link>
          ))}
        </nav>
        <Link
          href="/demonstracao"
          className="rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
        >
          Solicitar demonstração
        </Link>
      </div>
    </header>
  );
}
