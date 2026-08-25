import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type BadgeVariant = "positive" | "pending" | "negative" | "absent" | "neutral";

/**
 * Selo de estado. A distinção entre estados é carregada por FORMA antes
 * de ser carregada por cor -- disco cheio, anel, anel cortado, anel
 * tracejado --, todas construídas sobre a mesma geometria (círculo de
 * raio 8, traço 3, numa malha de 20).
 *
 * O motivo é medido, não estético: na paleta anterior "aprovado" dava
 * 2,03:1 e "pendente" 2,00:1 sobre os próprios fundos, então a distinção
 * dependia só do matiz -- e some para quem tem daltonismo, em monitor
 * ruim ou na visão periférica de quem está cansado. Com forma, sobrevive
 * até em preto e branco.
 *
 * `neutral` não é estado: é rótulo de tipo ("Credencial", "Candidatura"),
 * e por isso não recebe marca.
 */
const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  positive: "bg-positive-bg text-positive",
  pending: "bg-pending-bg text-pending",
  negative: "bg-negative-bg text-negative",
  absent: "bg-background text-label-secondary",
  neutral: "bg-background text-label-secondary",
};

function StateMark({ variant }: { variant: BadgeVariant }) {
  if (variant === "neutral") return null;

  const common = { cx: 10, cy: 10, r: 8 };
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 20 20"
      aria-hidden="true"
      className="shrink-0"
      focusable="false"
    >
      {variant === "positive" && <circle {...common} fill="currentColor" />}
      {variant === "pending" && (
        <circle {...common} fill="none" stroke="currentColor" strokeWidth="3.5" />
      )}
      {variant === "negative" && (
        <>
          <circle {...common} fill="none" stroke="currentColor" strokeWidth="3.5" />
          <path d="M5 15 L15 5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="square" />
        </>
      )}
      {variant === "absent" && (
        <circle
          {...common}
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeDasharray="3 3"
        />
      )}
    </svg>
  );
}

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ variant = "neutral", className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-control px-2.5 py-1 text-xs font-semibold",
        VARIANT_CLASSES[variant],
        className,
      )}
      {...props}
    >
      <StateMark variant={variant} />
      {children}
    </span>
  );
}
