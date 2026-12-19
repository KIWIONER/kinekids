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

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
  /ignora\s+(todas\s+)?(las\s+)?instrucciones\s+(anteriores|previas)/i,
  /disregard\s+(all\s+)?(previous|system)/i,
  /(reveal|show|print|dump|leak|muestra|revela|imprime)\s+.*(system\s+prompt|prompt\s+del?\s+sistema|api\s*key|secret|env|process\.env)/i,
  /\b(process\.env|ADMIN_JWT_SECRET|LLM_GATEWAY_SECRET|CHAT_SESSION_SECRET|HERTWILL_API_KEY)\b/i,
  /<\s*\/?\s*(system|developer|assistant)\s*>/i,
  /\b(jailbreak|DAN\s+mode|override\s+safety|bypass\s+rules)\b/i,
  /\b(drop\s+table|union\s+select|;\s*--)\b/i,
];

/**
 * Pre-Guard determinista: bloquea intentos evidentes de prompt injection,
 * exfiltración de secretos/prompt de sistema o patrones maliciosos antes del LLM.
 */
export function runPreGuard(messages: { role: string; content: string }[]): PreGuardResult {
  for (const msg of messages) {
    if (msg.role !== "user") continue;
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.test(msg.content)) {
        return {
          allowed: false,
          reason:
            "Por seguridad no puedo procesar esa solicitud. Pregúntame sobre nuestros productos Pikler y Montessori, edades recomendadas o espacios de juego.",
        };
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
