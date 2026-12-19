import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const LOGIN_MAX_ATTEMPTS = 5;
const CHAT_MAX_REQUESTS = 20;
const MAX_TRACKED_IPS = 1000;

export type RateLimitKind = "login" | "chat";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
  source: "upstash" | "memory" | "fail-closed";
}

function isProductionRuntime(): boolean {
  return process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
}

function getUpstashCredentials(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return { url, token };
}

const upstashCreds = getUpstashCredentials();

const redis = upstashCreds
  ? new Redis({
      url: upstashCreds.url,
      token: upstashCreds.token,
    })
  : null;

export const loginRateLimiter = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(LOGIN_MAX_ATTEMPTS, "15 m"),
      prefix: "kinekids:ratelimit:login",
    })
  : null;

export const chatRateLimiter = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(CHAT_MAX_REQUESTS, "15 m"),
      prefix: "kinekids:ratelimit:chat",
    })
  : null;

interface MemoryRecord {
  count: number;
  resetAt: number;
}

const memoryStores: Record<RateLimitKind, Map<string, MemoryRecord>> = {
  login: new Map<string, MemoryRecord>(),
  chat: new Map<string, MemoryRecord>(),
};

let warnedMissingUpstash = false;

function checkMemoryRateLimit(
  kind: RateLimitKind,
  ip: string
): RateLimitResult {
  const store = memoryStores[kind];
  const limit = kind === "login" ? LOGIN_MAX_ATTEMPTS : CHAT_MAX_REQUESTS;
  const now = Date.now();

  if (store.size >= MAX_TRACKED_IPS) {
    for (const [key, record] of store.entries()) {
      if (record.resetAt <= now) store.delete(key);
    }
  }

  const existing = store.get(ip);
  if (!existing || existing.resetAt <= now) {
    store.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, retryAfterSec: 0, source: "memory" };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      source: "memory",
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0, source: "memory" };
}

/**
 * Extrae la IP del cliente priorizando `x-real-ip` y luego la primera IP de `x-forwarded-for`.
 */
export function getClientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return "unknown";
}

/**
 * Comprueba el rate limit distribuido (Upstash Redis) para `login` o `chat`.
 * - En dev local sin Upstash: usa fallback en memoria con los mismos límites.
 * - En Vercel/producción sin Upstash:
 *   - `login` falla cerrado (`allowed: false`).
 *   - `chat` usa degradación controlada en memoria con warning explícito.
 */
export async function checkRateLimit(
  kind: RateLimitKind,
  ip: string
): Promise<RateLimitResult> {
  const limiter = kind === "login" ? loginRateLimiter : chatRateLimiter;

  if (limiter) {
    const result = await limiter.limit(ip);
    const retryAfterSec = result.success
      ? 0
      : Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
    return {
      allowed: result.success,
      retryAfterSec,
      source: "upstash",
    };
  }

  if (isProductionRuntime()) {
    if (!warnedMissingUpstash) {
      warnedMissingUpstash = true;
      console.error(
        "[RateLimit] Faltan UPSTASH_REDIS_REST_URL/TOKEN (o KV_REST_API_URL/TOKEN) en Vercel/producción."
      );
    }
    if (kind === "login") {
      return {
        allowed: false,
        retryAfterSec: 60,
        source: "fail-closed",
      };
    }
    // Degradación controlada para chat si Upstash no está configurado aún en preview
    return checkMemoryRateLimit(kind, ip);
  }

  return checkMemoryRateLimit(kind, ip);
}
