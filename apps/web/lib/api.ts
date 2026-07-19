export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`API error ${status}`);
  }
}

/**
 * Fetch autenticado via cookie de sessão (credentials: "include").
 * A API roda em origem diferente do portal em desenvolvimento —
 * CORS com credentials está habilitado em apps/api/src/main.ts.
 *
 * Quando init.body é FormData (upload de arquivo), o Content-Type
 * NÃO é forçado -- o browser precisa definir o boundary do multipart
 * sozinho; forçar "application/json" aqui quebraria o upload.
 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...init?.headers,
    },
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, body);
  }
  return body as T;
}

/**
 * Igual a apiFetch, mas para respostas binárias (ex.: GET
 * /credentials/:id/evidence) -- res.json() quebraria num PDF/imagem.
 */
export async function apiFetchBlob(path: string, init?: RequestInit): Promise<Blob> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body);
  }
  return res.blob();
}
