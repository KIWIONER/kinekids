const DEFAULT_LLM_MODEL = "qwen2.5:14b";

/**
 * Normaliza la URL base del proveedor LLM eliminando barras finales
 * y sufijo `/v1` duplicado para construir `${baseUrl}/v1/chat/completions`.
 */
export function normalizeLlmBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/v1") ? trimmed.slice(0, -3) : trimmed;
}

export function resolveLlmBaseUrl(): string | null {
  const raw = process.env.LLM_BASE_URL || process.env.OLLAMA_BASE_URL;
  if (!raw || !raw.trim()) return null;
  return normalizeLlmBaseUrl(raw);
}

export function resolveLlmModel(): string {
  const raw = process.env.LLM_MODEL || process.env.OLLAMA_MODEL;
  return (raw && raw.trim()) || DEFAULT_LLM_MODEL;
}

/**
 * Construye las cabeceras de servidor para el puente seguro
 * `Vercel -> Cloudflare WAF -> Túnel GPU (Ollama)`.
 *
 * Nunca importar este módulo en componentes cliente (`'use client'`).
 */
export function buildOllamaHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const resolvedApiKey =
    apiKey?.trim() ||
    process.env.LLM_API_KEY?.trim() ||
    process.env.OLLAMA_API_KEY?.trim();

  if (resolvedApiKey) {
    headers["Authorization"] = `Bearer ${resolvedApiKey}`;
  }

  const gatewaySecret = process.env.LLM_GATEWAY_SECRET?.trim();
  if (gatewaySecret) {
    headers["X-Alquimia-Gateway-Key"] = gatewaySecret;
  }

  const cfClientId = process.env.CF_ACCESS_CLIENT_ID?.trim();
  const cfClientSecret = process.env.CF_ACCESS_CLIENT_SECRET?.trim();
  if (cfClientId && cfClientSecret) {
    headers["CF-Access-Client-Id"] = cfClientId;
    headers["CF-Access-Client-Secret"] = cfClientSecret;
  }

  return headers;
}
