import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md";

/**
 * `danger` deixou de ser um botão sólido.
 *
 * Na versão anterior, aprovar e rejeitar eram gêmeos: dois botões
 * preenchidos, mesmo tamanho, lado a lado, distinguidos só pela cor.
 * Para consequências opostas -- uma delas irreversível e registrada em
 * auditoria -- isso é um erro esperando um turno cansado.
 *
 * Agora o peso é assimétrico: a ação construtiva é sólida, a destrutiva
 * é contornada. Ela continua legível (6,88:1) e continua vermelha, mas
 * não disputa o olho com a primária. Use rótulo com reticências
 * ("Rejeitar…") quando a ação abrir um passo seguinte.
 *
 * Altura mínima de 44px em ambos os tamanhos: alvo de toque.
 */
const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-accent text-white hover:bg-accent-hover disabled:hover:bg-accent",
  secondary: "bg-surface text-label border border-separator hover:bg-background",
  danger: "bg-surface text-negative border border-separator hover:bg-negative-bg",
  ghost: "bg-transparent text-label-secondary hover:bg-background",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3.5 py-2 text-sm",
  md: "min-h-11 px-5 py-3 text-sm",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({ variant = "primary", size = "md", className, ...props }: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-60",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    />
  );
}
