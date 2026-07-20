"use client";

import { useEffect, useState } from "react";
import type { OrganizationSummaryDto, MyCredentialDto, CredentialStatusDto } from "@plantoes/shared";
import { apiFetch, apiFetchBlob, ApiError } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";

const MAX_EVIDENCE_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["application/pdf", "image/jpeg", "image/png"];

const STATUS_LABEL: Record<CredentialStatusDto, string> = {
  PENDING: "Em análise",
  APPROVED: "Aprovada",
  REJECTED: "Rejeitada",
  EXPIRED: "Expirada",
};
const STATUS_BADGE: Record<CredentialStatusDto, "positive" | "pending" | "negative" | "neutral"> = {
  PENDING: "pending",
  APPROVED: "positive",
  REJECTED: "negative",
  EXPIRED: "negative",
};

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; organizations: OrganizationSummaryDto[]; credentials: MyCredentialDto[] };

type RowState = { submitting: boolean; error: string | null };

export default function CredenciaisPage() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [rowStates, setRowStates] = useState<Record<string, RowState>>({});

  async function reload() {
    try {
      const [organizations, credentials] = await Promise.all([
        apiFetch<OrganizationSummaryDto[]>("/organizations"),
        apiFetch<MyCredentialDto[]>("/doctors/me/credentials"),
      ]);
      setState({ status: "ready", organizations, credentials });
    } catch {
      setState({ status: "error", message: "Não foi possível carregar hospitais/credenciais." });
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  function getRowState(organizationId: string): RowState {
    return rowStates[organizationId] ?? { submitting: false, error: null };
  }

  async function submitFile(organizationId: string, fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setRowStates((prev) => ({ ...prev, [organizationId]: { submitting: false, error: "Arquivo deve ser PDF, JPG ou PNG" } }));
      return;
    }
    if (file.size > MAX_EVIDENCE_FILE_BYTES) {
      setRowStates((prev) => ({ ...prev, [organizationId]: { submitting: false, error: "Arquivo deve ter no máximo 5MB" } }));
      return;
    }

    setRowStates((prev) => ({ ...prev, [organizationId]: { submitting: true, error: null } }));
    const form = new FormData();
    form.set("organizationId", organizationId);
    form.set("file", file);
    try {
      await apiFetch("/doctors/me/credentials", { method: "POST", body: form });
      await reload();
      setRowStates((prev) => {
        const next = { ...prev };
        delete next[organizationId];
        return next;
      });
    } catch (err) {
      const message =
        err instanceof ApiError && err.body && typeof err.body === "object" && "message" in err.body
          ? String((err.body as { message: unknown }).message)
          : "Não foi possível enviar o arquivo agora.";
      setRowStates((prev) => ({ ...prev, [organizationId]: { submitting: false, error: message } }));
    }
  }

  async function downloadEvidence(credentialId: string, organizationId: string) {
    const win = window.open("", "_blank");
    if (win) {
      win.opener = null;
    }
    try {
      const blob = await apiFetchBlob(`/credentials/${credentialId}/evidence?organizationId=${organizationId}`);
      const url = URL.createObjectURL(blob);
      if (win) {
        win.location.href = url;
      } else {
        setRowStates((prev) => ({
          ...prev,
          [organizationId]: { submitting: false, error: "Não foi possível abrir o arquivo enviado. Verifique o bloqueador de pop-ups." },
        }));
      }
    } catch {
      setRowStates((prev) => ({ ...prev, [organizationId]: { submitting: false, error: "Não foi possível abrir o arquivo enviado." } }));
    }
  }

  if (state.status === "loading") return <LoadingState />;
  if (state.status === "error") return <ErrorState message={state.message} />;

  const credentialByOrg = new Map(state.credentials.map((c) => [c.organizationId, c]));

  return (
    <>
      <PageHeader title="Minhas credenciais" description="Envie a evidência do seu CRM para cada hospital onde deseja se candidatar." />
      <div className="flex flex-col gap-3">
        {state.organizations.map((org) => {
          const credential = credentialByOrg.get(org.id);
          const row = getRowState(org.id);
          const canSubmit = !credential || credential.status === "REJECTED" || credential.status === "EXPIRED";

          return (
            <Card key={org.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-label">{org.name}</div>
                  {org.city && <div className="text-xs text-label-tertiary">{org.city}</div>}
                </div>
                {credential ? (
                  <div className="flex items-center gap-2">
                    <Badge variant={STATUS_BADGE[credential.status]}>{STATUS_LABEL[credential.status]}</Badge>
                    <Button type="button" variant="ghost" size="sm" onClick={() => downloadEvidence(credential.id, org.id)}>
                      Ver arquivo enviado
                    </Button>
                  </div>
                ) : (
                  <Badge variant="neutral">Nenhuma credencial enviada</Badge>
                )}
              </div>
              {credential?.status === "REJECTED" && credential.justification && (
                <p className="mt-2 text-sm text-negative">Motivo da rejeição: {credential.justification}</p>
              )}
              {canSubmit && (
                <div className="mt-3">
                  <label className="flex flex-col gap-1 text-sm text-label-secondary">
                    {credential ? "Reenviar arquivo (PDF, JPG ou PNG, até 5MB)" : "Enviar arquivo (PDF, JPG ou PNG, até 5MB)"}
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      disabled={row.submitting}
                      onChange={(e) => submitFile(org.id, e.target.files)}
                      className="text-sm"
                    />
                  </label>
                </div>
              )}
              {(row.submitting || row.error) && (
                <div className="mt-3">
                  {row.submitting && <LoadingState message="Enviando…" />}
                  {row.error && <ErrorState message={row.error} />}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
