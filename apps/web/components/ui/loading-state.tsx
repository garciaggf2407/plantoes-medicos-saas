export function LoadingState({ message = "Carregando…" }: { message?: string }) {
  return (
    <div role="status" className="py-6 text-sm text-label-secondary">
      <p className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-separator border-t-accent"
        />
        {message}
      </p>
      <p className="loading-slow-hint mt-2">
        Esta demo roda em plano gratuito: se a API estava parada, acordá-la leva cerca de 1 minuto.
      </p>
    </div>
  );
}
