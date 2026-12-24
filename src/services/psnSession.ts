// Zero-storage PlayStation Network session helper.
// The optional npsso token lives ONLY in sessionStorage (cleared when the tab closes)
// and is NEVER saved to Supabase, localStorage, or server logs.

const SESSION_KEY = "gp_psn_npsso_session";
const PS_PLUS_KEY = "gp_psn_plus_pref";

export function getPsnSessionToken(): string {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) || "";
  } catch {
    return "";
  }
}

export function setPsnSessionToken(token: string): void {
  const clean = String(token || "").trim();
  try {
    if (!clean) {
      window.sessionStorage.removeItem(SESSION_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_KEY, clean);
    }
  } catch {
    // ignore storage failures
  }
}

export function clearPsnSessionToken(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage failures
  }
}

export function hasPsnSessionToken(): boolean {
  return getPsnSessionToken().length >= 32;
}

export function getPsPlusPreference(): boolean {
  try {
    return window.localStorage.getItem(PS_PLUS_KEY) === "1";
  } catch {
    return false;
  }
}

export function setPsPlusPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(PS_PLUS_KEY, enabled ? "1" : "0");
  } catch {
    // ignore storage failures
  }
}

export function getPsnRequestHeaders(): Record<string, string> {
  const token = getPsnSessionToken();
  return token ? { "x-psn-npsso": token } : {};
}

export async function verifyPsnSessionToken(token: string): Promise<boolean> {
  const clean = String(token || "").trim();
  if (!/^[A-Za-z0-9]{32,128}$/.test(clean)) {
    throw new Error("Invalid npsso format. Paste the 64-character token value from Sony's ssocookie page.");
  }
  const res = await fetch("/api/xbox-search?store=ps&mode=verify-session", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-psn-npsso": clean,
    },
  });
  const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !payload?.ok) {
    throw new Error(payload?.error || "Could not verify PSN session token.");
  }
  return true;
}
