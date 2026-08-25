"use client";

import { useEffect, useState } from "react";
import type { PendingCredentialDto, PendingApplicationDto } from "@plantoes/shared";
import { apiFetch, apiFetchBlob, ApiError } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";

function centsToReais(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/**
 * O CRM chega do banco em duas formas -- "123456-SP" e "CRM-SP-123456",
 * conforme a origem do cadastro. Prefixar cego produzia "CRM CRM-SP-...".
 * Normaliza só para exibição; o dado não é tocado.
 */
function formatCrm(raw: string): string {
  return `CRM ${raw.replace(/^CRM[\s-]*/i, "")}`;
}

/** Mesmo dia: "27/08/2026, 10:09 – 22:09" em vez de repetir a data. */
function formatRange(startIso: string, endIso: string): string {
  const ini = new Date(startIso);
  const fim = new Date(endIso);
  const dia = ini.toLocaleDateString("pt-BR", { dateStyle: "short" });
  const hIni = ini.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const hFim = fim.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (ini.toDateString() === fim.toDateString()) return `${dia}, ${hIni} – ${hFim}`;
  return `${dia}, ${hIni} – ${fim.toLocaleDateString("pt-BR", { dateStyle: "short" })}, ${hFim}`;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/** "há 2 dias" — quanto tempo o médico está esperando, que é o que gera urgência. */
function elapsed(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return "há menos de 1 hora";
  if (hours < 24) return `há ${hours} ${hours === 1 ? "hora" : "horas"}`;
  const days = Math.floor(hours / 24);
  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}

const ERROR_MESSAGES: Record<string, string> = {
  shift_already_filled: "Este plantão já foi aprovado para outro médico enquanto você decidia.",
  credential_not_approved:
    "A credencial deste médico ainda não foi aprovada neste hospital. Aprove a credencial antes de liberar o plantão.",
};

type ItemState = { justification: string; submitting: boolean; error: string | null };
type EvidenceState = { loading: boolean; error: string | null };

export function ReviewQueue() {
  const meState = useMe();
  const [credentials, setCredentials] = useState<PendingCredentialDto[] | null>(null);
  const [applications, setApplications] = useState<PendingApplicationDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [itemStates, setItemStates] = useState<Record<string, ItemState>>({});
  const [evidenceStates, setEvidenceStates] = useState<Record<string, EvidenceState>>({});

  async function reload() {
    try {
      const [creds, apps] = await Promise.all([
        apiFetch<PendingCredentialDto[]>("/credentials/pending"),
        apiFetch<PendingApplicationDto[]>("/applications/pending"),
      ]);
      setCredentials(creds);
      setApplications(apps);
    } catch (err) {
      setLoadError(
        err instanceof ApiError
          ? `Não foi possível carregar a fila (erro ${err.status})`
          : "Não foi possível carregar a fila",
      );
    }
  }

  useEffect(() => {
    if (meState.status === "ready") {
      void reload();
    }
  }, [meState.status]);

  function getItemState(id: string): ItemState {
    return itemStates[id] ?? { justification: "", submitting: false, error: null };
  }
  function setJustification(id: string, justification: string) {
    setItemStates((prev) => ({ ...prev, [id]: { ...getItemState(id), justification } }));
  }

  /**
   * Abre o documento que o médico enviou.
   *
   * A rota já existia e já autorizava HOSPITAL_ADMIN -- só a tela do
   * médico a consumia. O gestor, que é quem decide, era o único sem
   * acesso visual ao documento: aprovava com base num CRM digitado.
   */
  async function openEvidence(credentialId: string, organizationId: string) {
    setEvidenceStates((prev) => ({ ...prev, [credentialId]: { loading: true, error: null } }));
    try {
      const blob = await apiFetchBlob(
        `/credentials/${credentialId}/evidence?organizationId=${organizationId}`,
      );
      const url = URL.createObjectURL(blob);
      const opened = window.open(url, "_blank", "noopener");
      if (!opened) {
        setEvidenceStates((prev) => ({
          ...prev,
          [credentialId]: {
            loading: false,
            error: "Não foi possível abrir o documento. Verifique o bloqueador de pop-ups.",
          },
        }));
        return;
      }
      setEvidenceStates((prev) => ({ ...prev, [credentialId]: { loading: false, error: null } }));
    } catch {
      setEvidenceStates((prev) => ({
        ...prev,
        [credentialId]: { loading: false, error: "Não foi possível abrir o documento enviado." },
      }));
    }
  }

  async function decide(
    kind: "credential" | "application",
    id: string,
    decision: "APPROVED" | "REJECTED",
    organizationId: string,
  ) {
    const current = getItemState(id);
    if (!current.justification.trim()) {
      setItemStates((prev) => ({ ...prev, [id]: { ...current, error: "Justificativa é obrigatória" } }));
      return;
    }
    setItemStates((prev) => ({ ...prev, [id]: { ...current, submitting: true, error: null } }));

    const path = kind === "credential" ? `/credentials/${id}/review` : `/applications/${id}/review`;
    try {
      await apiFetch(path, {
        method: "POST",
        body: JSON.stringify({ organizationId, decision, justification: current.justification.trim() }),
      });
      // Nunca otimista: a lista só reflete o que o servidor confirmar.
      await reload();
      setItemStates((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch (err) {
      const message =
        err instanceof ApiError && err.body && typeof err.body === "object" && "reason" in err.body
          ? (ERROR_MESSAGES[(err.body as { reason: string }).reason] ?? "Não foi possível concluir a decisão")
          : err instanceof ApiError && err.body && typeof err.body === "object" && "error" in err.body
            ? (ERROR_MESSAGES[(err.body as { error: string }).error] ?? "Não foi possível concluir a decisão")
            : "Não foi possível concluir a decisão";
      setItemStates((prev) => ({ ...prev, [id]: { ...getItemState(id), submitting: false, error: message } }));
      // Estado pode ter mudado (ex.: outro admin decidiu antes) — recarrega para refletir a realidade do servidor.
      await reload();
    }
  }

  if (meState.status === "loading") return <LoadingState />;
  if (meState.status === "error") return <ErrorState message="Não foi possível carregar seus dados." />;
  if (loadError) return <ErrorState message={loadError} />;

  const organizationId = meState.me.organizationId ?? "";
  const pendingCount = (credentials?.length ?? 0) + (applications?.length ?? 0);

  return (
    <div>
      {pendingCount > 0 && (
        <p className="mb-6 border-l-[3px] border-pending bg-pending-bg px-4 py-3 text-sm text-label">
          Cada decisão é registrada com o seu nome numa trilha que não pode ser alterada depois. A
          justificativa é obrigatória para aprovar e para rejeitar, com ao menos 5 caracteres, e fica
          visível para o médico.
        </p>
      )}

      <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-label-secondary">
        Credenciais pendentes {credentials !== null && credentials.length > 0 && `· ${credentials.length}`}
      </h2>
      {credentials === null ? (
        <LoadingState />
      ) : credentials.length === 0 ? (
        <div className="mb-8">
          <EmptyState message="Nenhuma credencial pendente." />
        </div>
      ) : (
        <ul className="mb-8 flex flex-col">
          {credentials.map((c) => {
            const state = getItemState(c.id);
            const evidence = evidenceStates[c.id] ?? { loading: false, error: null };
            return (
              <li
                key={c.id}
                className="border border-t-0 border-separator bg-surface p-5 first:border-t"
              >
                <div className="flex items-start gap-4">
                  <Badge variant="pending" className="shrink-0">
                    Em análise
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="tabular text-lg font-semibold text-label">
                      {formatCrm(c.doctorProfile.crmNumber)}
                    </div>
                    <div className="mt-0.5 text-sm text-label-secondary">
                      {c.doctorProfile.user.email}
                    </div>
                    {c.doctorProfile.specialties.length > 0 && (
                      <div className="mt-1 text-sm text-label-secondary">
                        {c.doctorProfile.specialties.join(", ")}
                      </div>
                    )}
                    <div className="tabular mt-2 text-xs text-label-tertiary">
                      Enviado em {formatDateTime(c.createdAt)} · {elapsed(c.createdAt)}
                    </div>
                  </div>
                </div>

                {/* O documento vem ANTES das ações: a ordem na tela é a ordem da decisão. */}
                <div className="mt-4 border border-separator bg-background px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm text-label">
                      Documento enviado pelo médico
                      <div className="mt-0.5 text-xs text-label-secondary">
                        Confira o número do registro no documento antes de decidir.
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={evidence.loading}
                      onClick={() => void openEvidence(c.id, organizationId)}
                    >
                      {evidence.loading ? "Abrindo…" : "Abrir documento"}
                    </Button>
                  </div>
                  {evidence.error && (
                    <p role="alert" className="mt-2 text-sm text-negative">
                      {evidence.error}
                    </p>
                  )}
                </div>

                <ReviewActions
                  idPrefix={`cred-${c.id}`}
                  state={state}
                  onJustificationChange={(v) => setJustification(c.id, v)}
                  onApprove={() => decide("credential", c.id, "APPROVED", organizationId)}
                  onReject={() => decide("credential", c.id, "REJECTED", organizationId)}
                />
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-label-secondary">
        Candidaturas pendentes {applications !== null && applications.length > 0 && `· ${applications.length}`}
      </h2>
      {applications === null ? (
        <LoadingState />
      ) : applications.length === 0 ? (
        <EmptyState message="Nenhuma candidatura pendente." />
      ) : (
        <ul className="flex flex-col">
          {applications.map((a) => {
            const state = getItemState(a.id);
            return (
              <li
                key={a.id}
                className="border border-t-0 border-separator bg-surface p-5 first:border-t"
              >
                <div className="flex items-start gap-4">
                  <Badge variant="pending" className="shrink-0">
                    Em análise
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="tabular text-lg font-semibold text-label">
                      {formatCrm(a.doctorProfile.crmNumber)}
                    </div>
                    <div className="mt-0.5 text-sm text-label-secondary">
                      {a.doctorProfile.user.email}
                    </div>
                    <div className="mt-2 text-sm text-label">
                      {a.shift.specialty} ·{" "}
                      <span className="tabular">{formatRange(a.shift.startsAt, a.shift.endsAt)}</span>
                    </div>
                    <div className="tabular mt-1 text-sm text-label-secondary">
                      {centsToReais(a.shift.valueCents)}
                    </div>
                    <div className="tabular mt-2 text-xs text-label-tertiary">
                      Candidatura enviada em {formatDateTime(a.appliedAt)} · {elapsed(a.appliedAt)}
                    </div>
                  </div>
                </div>

                <ReviewActions
                  idPrefix={`app-${a.id}`}
                  state={state}
                  onJustificationChange={(v) => setJustification(a.id, v)}
                  onApprove={() => decide("application", a.id, "APPROVED", organizationId)}
                  onReject={() => decide("application", a.id, "REJECTED", organizationId)}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ReviewActions({
  idPrefix,
  state,
  onJustificationChange,
  onApprove,
  onReject,
}: {
  idPrefix: string;
  state: ItemState;
  onJustificationChange: (value: string) => void;
  onApprove: () => void;
  onReject: () => void;
}) {
  const fieldId = `${idPrefix}-justificativa`;
  return (
    <div className="mt-4 border-t border-separator-hair pt-4">
      {/* Rótulo visível acima do campo, nunca placeholder fazendo as vezes de
          rótulo: o placeholder some ao digitar, e é justamente na revisão do
          que foi escrito que este usuário é cuidadoso. */}
      <label htmlFor={fieldId} className="block text-xs font-semibold uppercase tracking-[0.08em] text-label-secondary">
        Justificativa da decisão
      </label>
      <input
        id={fieldId}
        type="text"
        required
        value={state.justification}
        onChange={(e) => onJustificationChange(e.target.value)}
        className="mt-1.5 w-full rounded-control border border-separator bg-surface px-3 py-2.5 text-sm text-label focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      />

      {/* Peso assimétrico: aprovar é sólido, rejeitar é contornado. */}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="button" disabled={state.submitting} onClick={onApprove}>
          {state.submitting ? "Enviando…" : "Aprovar"}
        </Button>
        <Button type="button" variant="danger" disabled={state.submitting} onClick={onReject}>
          Rejeitar…
        </Button>
      </div>

      {state.error && (
        <div className="mt-3">
          <ErrorState message={state.error} />
        </div>
      )}
    </div>
  );
}
