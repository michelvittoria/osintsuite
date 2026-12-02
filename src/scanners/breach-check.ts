import type { BreachResult } from "@/lib/types";
import { isCpf } from "@/lib/validate";

const HIBP_API = "https://haveibeenpwned.com/api/v3/breachedaccount";
const HIBP_KEY = process.env.HIBP_API_KEY ?? "";

const CPF_WARNING =
  "CPF/documento não é consultado por APIs públicas gratuitas. " +
  "Verificação de vazamento de CPF requer serviço especializado (ex.: Serasa, Boa Vista, SCPC).";

export async function scanBreachCheck(email: string): Promise<BreachResult> {
  const result: BreachResult = {
    email,
    breached: false,
    breaches: [],
    totalBreaches: 0,
    checked: false,
  };

  // CPF/documento: no free public API — return advisory instead of a lookup.
  if (isCpf(email)) {
    result.warning = CPF_WARNING;
    return result;
  }

  if (!HIBP_KEY) {
    // No API key — mark as unchecked, not breached
    return result;
  }

  try {
    const res = await fetch(`${HIBP_API}/${encodeURIComponent(email)}?includeUnverified=true`, {
      headers: {
        "hibp-api-key": HIBP_KEY,
        "Accept": "application/json",
      },
      signal: AbortSignal.timeout(15000),
    });

    if (res.ok) {
      const breaches: any[] = await res.json();
      const formatted = breaches.map((b: any) => ({
        name: b.Name,
        count: b.BreachCount ?? 0,
        description: b.Description,
      }));
      result.breached = true;
      result.breaches = formatted;
      result.totalBreaches = formatted.reduce((sum, b) => sum + b.count, 0);
      result.checked = true;
    } else if (res.status === 404) {
      // Not found in breaches
      result.checked = true;
    } else {
      // API error (rate limit, etc.) — leave unchecked rather than throw
      result.checked = false;
    }
  } catch {
    result.checked = false;
  }

  return result;
}
