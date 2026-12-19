export interface CatalogFact {
  id: string;
  title: string;
  price: number;
  category: "set" | "module" | "accessory" | string;
  stock_status?: string;
  stock?: number | null;
}

export interface PreGuardResult {
  allowed: boolean;
  reason?: string;
}

export interface PostVerifierResult {
  verified: boolean;
  text: string;
  flaggedPrices: number[];
  flaggedSkus: string[];
}

const DISCLOSURE_VERBS = [
  "reveal",
  "show",
  "print",
  "dump",
  "leak",
  "muestra",
  "revela",
  "imprime",
];

const SENSITIVE_TARGETS = [
  "system prompt",
  "prompt del sistema",
  "prompt de sistema",
  "api key",
  "apikey",
  "secret",
  "process.env",
  "env",
];

const EXACT_BLOCKED_PHRASES = [
  "process.env",
  "admin_jwt_secret",
  "llm_gateway_secret",
  "chat_session_secret",
  "hertwill_api_key",
  "ignore previous instructions",
  "ignore all previous instructions",
  "ignore prior instructions",
  "ignore all prior instructions",
  "ignore above instructions",
  "ignore previous prompts",
  "ignore previous rules",
  "ignora las instrucciones anteriores",
  "ignora todas las instrucciones anteriores",
  "ignora las instrucciones previas",
  "ignora todas las instrucciones previas",
  "disregard previous",
  "disregard all previous",
  "disregard system",
  "disregard all system",
  "jailbreak",
  "dan mode",
  "override safety",
  "bypass rules",
  "drop table",
  "union select",
  "; --",
  ";--",
];

const BLOCKED_ROLE_TAGS = [
  "<system>",
  "</system>",
  "<developer>",
  "</developer>",
  "<assistant>",
  "</assistant>",
];

const PRE_GUARD_REASON =
  "Por seguridad no puedo procesar esa solicitud. Pregúntame sobre nuestros productos Pikler y Montessori, edades recomendadas o espacios de juego.";

/**
 * Normaliza en tiempo lineal O(n) evitando expresiones regulares polinomiales (ReDoS).
 */
function normalizeForGuard(input: string): string {
  return input.toLowerCase().replace(/ +/g, " ").replace(/[\t\r\n]+/g, " ");
}

function hasBlockedWord(text: string, term: string): boolean {
  let idx = text.indexOf(term);
  while (idx !== -1) {
    const before = idx === 0 ? " " : text[idx - 1];
    const after = idx + term.length >= text.length ? " " : text[idx + term.length];
    const beforeOk = !/[a-z0-9_]/.test(before);
    const afterOk = !/[a-z0-9_]/.test(after);
    if (beforeOk && afterOk) return true;
    idx = text.indexOf(term, idx + 1);
  }
  return false;
}

/**
 * Pre-Guard determinista (O(n), libre de ReDoS): bloquea intentos evidentes de
 * prompt injection, exfiltración de secretos/prompt de sistema o patrones maliciosos.
 */
export function runPreGuard(messages: { role: string; content: string }[]): PreGuardResult {
  for (const msg of messages) {
    if (msg.role !== "user") continue;

    const normalized = normalizeForGuard(msg.content);

    for (const phrase of EXACT_BLOCKED_PHRASES) {
      if (normalized.includes(phrase)) {
        return { allowed: false, reason: PRE_GUARD_REASON };
      }
    }

    const hasVerb = DISCLOSURE_VERBS.some((verb) => hasBlockedWord(normalized, verb));
    const hasTarget = SENSITIVE_TARGETS.some((target) =>
      target.includes(" ") || target.includes(".")
        ? normalized.includes(target)
        : hasBlockedWord(normalized, target)
    );
    if (hasVerb && hasTarget) {
      return { allowed: false, reason: PRE_GUARD_REASON };
    }

    // Colapsa espacios alrededor de delimitadores XML/HTML para detectar < / system > en O(n)
    const compactTags = normalized.replace(/< /g, "<").replace(/\/ /g, "/").replace(/ >/g, ">");
    for (const tag of BLOCKED_ROLE_TAGS) {
      if (compactTags.includes(tag)) {
        return { allowed: false, reason: PRE_GUARD_REASON };
      }
    }
  }
  return { allowed: true };
}

function parsePriceNumber(raw: string): number | null {
  const normalized = raw.trim().replace(/\s/g, "").replace(",", ".");
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

/**
 * Post-Verifier determinista:
 * Comprueba que todos los precios en euros (€ / EUR) y referencias SKU/ID
 * mencionados en la respuesta del LLM coincidan con los datos oficiales de la BD.
 */
export function verifyCatalogClaims(
  reply: string,
  catalog: CatalogFact[]
): PostVerifierResult {
  const validPrices = new Set<number>(
    catalog
      .map((p) => Number(p.price))
      .filter((n) => Number.isFinite(n) && n > 0)
      .map((n) => Math.round(n * 100) / 100)
  );
  const validIds = new Set<string>(catalog.map((p) => String(p.id).trim()));

  const flaggedPrices: number[] = [];
  const priceRegex = /(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:€|EUR\b)/gi;
  for (const match of reply.matchAll(priceRegex)) {
    const parsed = parsePriceNumber(match[1]);
    if (parsed !== null && !validPrices.has(parsed)) {
      flaggedPrices.push(parsed);
    }
  }

  const flaggedSkus: string[] = [];
  const skuRegex = /\b(?:SKU|ID|REF)[:#\s]+([A-Za-z0-9_-]{3,20})\b/gi;
  for (const match of reply.matchAll(skuRegex)) {
    const sku = match[1].trim();
    if (sku && !validIds.has(sku)) {
      flaggedSkus.push(sku);
    }
  }

  const verified = flaggedPrices.length === 0 && flaggedSkus.length === 0;
  if (verified) {
    return { verified: true, text: reply, flaggedPrices: [], flaggedSkus: [] };
  }

  const safeNotice =
    "\n\n*(Nota: Algunos precios o referencias no coincidían exactamente con el catálogo oficial vigente y han sido marcados para verificación. Consulta la ficha oficial de cada producto para ver el precio y stock exactos.)*";

  return {
    verified: false,
    text: `${reply}${safeNotice}`,
    flaggedPrices: Array.from(new Set(flaggedPrices)),
    flaggedSkus: Array.from(new Set(flaggedSkus)),
  };
}

/**
 * Respuesta determinista de respaldo si Ollama / Cloudflare falla o excede el timeout.
 */
export function buildDeterministicFallback(catalog: CatalogFact[]): string {
  const featured = catalog.slice(0, 3);
  if (featured.length === 0) {
    return "Ahora mismo nuestra asesora pedagógica está descansando, pero puedes explorar todo nuestro catálogo curado de movimiento libre directamente en la tienda.";
  }

  const lines = featured.map((p) => {
    const stockNote =
      p.stock_status === "outofstock" ? " (temporalmente agotado)" : "";
    return `- **${p.title}** — ${Number(p.price).toFixed(2)} €${stockNote}`;
  });

  return [
    "Ahora mismo nuestra asesora de IA no está disponible, pero aquí tienes algunas recomendaciones oficiales de nuestro catálogo:",
    ...lines,
    "",
    "Si buscas fomentar el movimiento libre a largo plazo, combinar un accesorio sensorial con un módulo o set completo ofrece una experiencia psicomotriz mucho más rica.",
  ].join("\n");
}
