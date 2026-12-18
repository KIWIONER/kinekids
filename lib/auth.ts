const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const ADMIN_COOKIE_NAME = "admin_session";
export const ADMIN_TOKEN_TTL_SECONDS = 60 * 60 * 12; // 12 horas
export const DEMO_TOKEN_TTL_SECONDS = 60 * 60 * 4; // 4 horas
export const MIN_JWT_SECRET_LENGTH = 32;

function getAdminJwtSecret(): string {
  const secret = process.env.ADMIN_JWT_SECRET;
  if (!secret || secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `ADMIN_JWT_SECRET no configurado o demasiado corto (mínimo ${MIN_JWT_SECRET_LENGTH} caracteres).`
    );
  }
  return secret;
}

export interface AdminTokenPayload {
  sub: string;
  role: "admin" | "demo";
  iat: number;
  exp: number;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getSigningKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/**
 * Crea un JWT firmado con HMAC SHA-256 usando Web Crypto API.
 */
export async function createAdminToken(
  email: string,
  role: "admin" | "demo" = "admin"
): Promise<string> {
  const secret = getAdminJwtSecret();

  const now = Math.floor(Date.now() / 1000);
  const ttl = role === "demo" ? DEMO_TOKEN_TTL_SECONDS : ADMIN_TOKEN_TTL_SECONDS;
  const header = { alg: "HS256", typ: "JWT" };
  const payload: AdminTokenPayload = {
    sub: email,
    role,
    iat: now,
    exp: now + ttl,
  };

  const encodedHeader = toBase64Url(encoder.encode(JSON.stringify(header)));
  const encodedPayload = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const data = `${encodedHeader}.${encodedPayload}`;

  const key = await getSigningKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(data));

  return `${data}.${toBase64Url(new Uint8Array(signature))}`;
}

/**
 * Verifica firma y expiración del JWT de administrador.
 */
export async function verifyAdminToken(
  token: string | undefined | null
): Promise<AdminTokenPayload | null> {
  if (!token) return null;
  let secret: string;
  try {
    secret = getAdminJwtSecret();
  } catch {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSig] = parts;
  const data = `${encodedHeader}.${encodedPayload}`;

  try {
    const key = await getSigningKey(secret);
    const sigBytes = fromBase64Url(encodedSig);
    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer as ArrayBuffer,
      encoder.encode(data)
    );
    if (!isValid) return null;

    const payloadJson = decoder.decode(fromBase64Url(encodedPayload));
    const payload = JSON.parse(payloadJson) as AdminTokenPayload;

    const now = Math.floor(Date.now() / 1000);
    if (
      !payload.exp ||
      payload.exp < now ||
      (payload.role !== "admin" && payload.role !== "demo")
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

/**
 * Extrae el valor de una cookie desde la cabecera Cookie.
 */
export function getCookieFromHeader(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return undefined;
}

/**
 * Verifica si la petición entrante posee una sesión de administrador válida.
 */
export async function getAdminSession(request: Request): Promise<AdminTokenPayload | null> {
  const token = getCookieFromHeader(request.headers.get("cookie"), ADMIN_COOKIE_NAME);
  return verifyAdminToken(token);
}

/**
 * Verifica si la petición entrante posee una sesión válida (admin o demo).
 */
export async function isAdminAuthenticated(request: Request): Promise<boolean> {
  return (await getAdminSession(request)) !== null;
}

/**
 * Verifica si la petición pertenece a un administrador completo (excluye modo demo).
 */
export async function isFullAdminAuthenticated(request: Request): Promise<boolean> {
  const session = await getAdminSession(request);
  return session?.role === "admin";
}

/**
 * Comparación en tiempo constante mediante HMAC-SHA256 para credenciales.
 */
export async function safeCompareStrings(a: string, b: string): Promise<boolean> {
  const key = await crypto.subtle.generateKey(
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.sign("HMAC", key, encoder.encode(a)),
    crypto.subtle.sign("HMAC", key, encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}
