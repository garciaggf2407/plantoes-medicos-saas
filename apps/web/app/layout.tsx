import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

/*
 * IBM Plex no lugar de Inter (direção "C" — ver .design-canvas-produto/).
 * Motivo: herança técnica, desenhada para densidade, e a variante
 * monoespaçada casa com a de texto — o que importa aqui porque número
 * é dado neste produto (CRM, data, hora, valor) e mora em mono tabular.
 */
const plexSans = IBM_Plex_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Plantões Médicos",
  description: "Plataforma de gerenciamento de plantões médicos",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className={`${plexSans.variable} ${plexMono.variable} antialiased`}>{children}</body>
    </html>
  );
}
