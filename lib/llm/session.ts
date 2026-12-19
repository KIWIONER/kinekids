import crypto from "node:crypto";

export const CHAT_COOKIE_NAME = "kinekids_chat_session";
export const CHAT_SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 horas
export const MIN_CHAT_SECRET_LENGTH = 32;

export interface ChatSessionPayload {
  sessionId: string;
  role: "customer";
  scopes: ["chat:send"];
  iat: number;
  exp: number;
}

export class ChatSessionConfigError extends Error {
  constructor() {
    super("Chat session signing is not properly configured.");
    this.name = "ChatSessionConfigError";
  }
}

function getChatSessionSecret(): string {
  const secret = process.env.CHAT_SESSION_SECRET?.trim() || "";
  if (secret.length < MIN_CHAT_SECRET_LENGTH) {
    if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
      throw new ChatSessionConfigError();
    }
    throw new ChatSessionConfigError();
  }
  return secret;
}

function signData(data: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(data)
    .digest("base64url");
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const bufA = crypto.createHash("sha256").update(a).digest();
  const bufB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Crea un token firmado para la sesión del chat (`HttpOnly`, `Secure` en prod, `SameSite=Strict`).
 * Falla cerrado si `CHAT_SESSION_SECRET` falta o tiene menos de 32 caracteres.
 */
export function createChatSessionToken(
  sessionId: string = crypto.randomUUID()
): { token: string; payload: ChatSessionPayload } {
  const secret = getChatSessionSecret();
  const now = Math.floor(Date.now() / 1000);
  const payload: ChatSessionPayload = {
    sessionId,
    role: "customer",
    scopes: ["chat:send"],
    iat: now,
    exp: now + CHAT_SESSION_TTL_SECONDS,
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signData(encoded, secret);
  return { token: `${encoded}.${signature}`, payload };
}

/**
 * Verifica una cookie firmada de sesión del chat usando `crypto.timingSafeEqual`.
 * Lanza `ChatSessionConfigError` en producción si falta `CHAT_SESSION_SECRET`.
 */
export function verifyChatSessionToken(
  token: string | undefined | null
): ChatSessionPayload | null {
  const secret = getChatSessionSecret();
  if (!token) return null;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf(".")) return null;

  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  const expectedSig = signData(encoded, secret);

  if (!timingSafeCompareStrings(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<ChatSessionPayload>;
    const now = Math.floor(Date.now() / 1000);

    if (
      typeof parsed.sessionId !== "string" ||
      !parsed.sessionId ||
      parsed.role !== "customer" ||
      !Array.isArray(parsed.scopes) ||
      !parsed.scopes.includes("chat:send") ||
      typeof parsed.exp !== "number" ||
      parsed.exp < now
    ) {
      return null;
    }

    return {
      sessionId: parsed.sessionId,
      role: "customer",
      scopes: ["chat:send"],
      iat: typeof parsed.iat === "number" ? parsed.iat : now,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Extrae `sessionId`, `role` y `scopes` exclusivamente desde la cookie `HttpOnly` firmada.
 * Ignora cualquier identidad enviada en el body.
 */
export function resolveOrCreateChatSession(request: Request): {
  session: ChatSessionPayload;
  newCookieToken: string | null;
} {
  const cookieHeader = request.headers.get("cookie") || "";
  let rawCookie: string | undefined;

  for (const pair of cookieHeader.split(";")) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === CHAT_COOKIE_NAME) {
      rawCookie = decodeURIComponent(pair.slice(idx + 1).trim());
      break;
    }
  }

  const verified = verifyChatSessionToken(rawCookie);
  if (verified) {
    return { session: verified, newCookieToken: null };
  }

  const created = createChatSessionToken();
  return { session: created.payload, newCookieToken: created.token };
}

export function buildChatCookieOptions(token: string) {
  return {
    name: CHAT_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: CHAT_SESSION_TTL_SECONDS,
  };
}
