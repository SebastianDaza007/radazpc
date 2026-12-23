// Helpers para Instagram API with Unified Login (graph.facebook.com + token SUAT).
export const DEFAULT_IG_GRAPH_BASE = "https://graph.facebook.com/v27.0";

export type InstagramAccount = {
  id: string;
  username?: string;
};

export function getInstagramGraphBase(): string {
  return (process.env.IG_GRAPH_BASE || DEFAULT_IG_GRAPH_BASE).replace(/\/$/, "");
}

/** Prefiere la cuenta @radazpc; si no aparece, usa la primera cuenta asignada al token. */
export function pickInstagramAccount(
  accounts: readonly InstagramAccount[],
  preferredUsername = "radazpc",
): InstagramAccount | undefined {
  const preferred = preferredUsername.replace(/^@/, "").toLowerCase();
  return (
    accounts.find((account) => (account.username ?? "").replace(/^@/, "").toLowerCase() === preferred) ??
    accounts[0]
  );
}

/**
 * Con un token SUAT, `/me` representa al usuario del sistema y no a la cuenta de Instagram.
 * Este endpoint devuelve las cuentas profesionales asignadas al token.
 */
export async function resolveInstagramAccount(
  token: string,
  graphBase = getInstagramGraphBase(),
): Promise<InstagramAccount> {
  const url = new URL(`${graphBase}/me/assigned_instagram_accounts`);
  url.searchParams.set("fields", "id,username");
  url.searchParams.set("access_token", token);
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const data = (await res.json().catch(() => ({}))) as {
    data?: unknown;
    error?: { message?: string };
  };
  if (!res.ok || data.error) {
    throw new Error(
      `No se pudo obtener la cuenta de Instagram asignada al token: ${data.error?.message ?? `HTTP ${res.status}`}.`,
    );
  }
  const accounts: InstagramAccount[] = Array.isArray(data.data)
    ? data.data
        .filter((item): item is { id?: unknown; username?: unknown } => Boolean(item) && typeof item === "object")
        .map((item) => ({
          id: typeof item.id === "string" ? item.id : String(item.id ?? ""),
          username: typeof item.username === "string" ? item.username : undefined,
        }))
        .filter((account) => account.id.length > 0)
    : [];
  const account = pickInstagramAccount(accounts);
  if (!account) {
    throw new Error(
      "El token no tiene cuentas de Instagram asignadas. Verificá que @radazpc tenga rol de evaluador y que la cuenta sea pública.",
    );
  }
  return account;
}
