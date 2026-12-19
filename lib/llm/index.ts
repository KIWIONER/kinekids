export {
  buildOllamaHeaders,
  normalizeLlmBaseUrl,
  resolveLlmBaseUrl,
  resolveLlmModel,
} from "./headers";
export {
  CHAT_COOKIE_NAME,
  CHAT_SESSION_TTL_SECONDS,
  MIN_CHAT_SECRET_LENGTH,
  ChatSessionConfigError,
  buildChatCookieOptions,
  createChatSessionToken,
  verifyChatSessionToken,
  resolveOrCreateChatSession,
  type ChatSessionPayload,
} from "./session";
export {
  runPreGuard,
  verifyCatalogClaims,
  buildDeterministicFallback,
  type CatalogFact,
  type PreGuardResult,
  type PostVerifierResult,
} from "./guards";

import {
  buildOllamaHeaders,
  resolveLlmBaseUrl,
  resolveLlmModel,
} from "./headers";

export const OLLAMA_TIMEOUT_MS = 15_000;

export interface ChatCompletionMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * Llama al endpoint compatible con OpenAI `${LLM_BASE_URL}/v1/chat/completions`
 * pasando por Cloudflare WAF (`X-Alquimia-Gateway-Key`) con `AbortController` (15s).
 */
export async function callOllamaChatCompletion(
  messages: ChatCompletionMessage[],
  options?: { timeoutMs?: number; temperature?: number; maxTokens?: number }
): Promise<string> {
  const baseUrl = resolveLlmBaseUrl();
  if (!baseUrl) {
    throw new Error("LLM provider URL is not configured.");
  }

  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? OLLAMA_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: buildOllamaHeaders(),
      body: JSON.stringify({
        model: resolveLlmModel(),
        messages,
        stream: false,
        temperature: options?.temperature ?? 0.4,
        max_tokens: options?.maxTokens ?? 180,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`LLM upstream error: ${response.status}`);
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("LLM returned empty response.");
    }

    return content.trim();
  } finally {
    clearTimeout(timer);
  }
}
