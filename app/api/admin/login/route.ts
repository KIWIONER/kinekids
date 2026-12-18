import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_TOKEN_TTL_SECONDS,
  DEMO_TOKEN_TTL_SECONDS,
  MIN_JWT_SECRET_LENGTH,
  createAdminToken,
  safeCompareStrings,
} from "@/lib/auth";

const RATE_LIMIT_MAX_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const MAX_TRACKED_IPS = 1000;

interface AttemptRecord {
  count: number;
  resetAt: number;
}

const loginAttempts = new Map<string, AttemptRecord>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function pruneExpiredAttempts(now: number) {
  if (loginAttempts.size < MAX_TRACKED_IPS) return;
  for (const [ip, record] of loginAttempts.entries()) {
    if (record.resetAt <= now) {
      loginAttempts.delete(ip);
    }
  }
}

function checkRateLimit(ip: string, now: number): { allowed: boolean; retryAfterSec: number } {
  const record = loginAttempts.get(ip);
  if (!record || record.resetAt <= now) {
    if (record) loginAttempts.delete(ip);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (record.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((record.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailedAttempt(ip: string, now: number) {
  pruneExpiredAttempts(now);
  const record = loginAttempts.get(ip);
  if (!record || record.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    record.count += 1;
  }
}

export async function POST(request: Request) {
  try {
    const jwtSecret = process.env.ADMIN_JWT_SECRET;
    if (!jwtSecret || jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
      return NextResponse.json(
        { error: "Autenticación de administrador no configurada en el servidor." },
        { status: 500 }
      );
    }

    const body = await request.json();

    // Modo Demo (solo lectura, mínimos privilegios para reclutadores)
    if (body?.mode === "demo") {
      if (process.env.DEMO_MODE_ENABLED === "false") {
        return NextResponse.json(
          { error: "El acceso demo está deshabilitado." },
          { status: 403 }
        );
      }

      const token = await createAdminToken("demo@kinekids.es", "demo");
      const response = NextResponse.json({ success: true, role: "demo" });
      response.cookies.set({
        name: ADMIN_COOKIE_NAME,
        value: token,
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/",
        maxAge: DEMO_TOKEN_TTL_SECONDS,
      });
      return response;
    }

    const clientIp = getClientIp(request);
    const now = Date.now();
    const rateStatus = checkRateLimit(clientIp, now);
    if (!rateStatus.allowed) {
      return NextResponse.json(
        { error: "Demasiados intentos fallidos. Inténtalo más tarde." },
        {
          status: 429,
          headers: { "Retry-After": String(rateStatus.retryAfterSec) },
        }
      );
    }

    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminEmail || !adminPassword) {
      return NextResponse.json(
        { error: "Credenciales de administrador no configuradas en el servidor." },
        { status: 500 }
      );
    }

    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Introduce correo electrónico y contraseña." },
        { status: 400 }
      );
    }

    const [emailOk, passwordOk] = await Promise.all([
      safeCompareStrings(email.toLowerCase(), adminEmail.trim().toLowerCase()),
      safeCompareStrings(password, adminPassword),
    ]);

    if (!emailOk || !passwordOk) {
      recordFailedAttempt(clientIp, now);
      return NextResponse.json(
        { error: "Credenciales incorrectas." },
        { status: 401 }
      );
    }

    loginAttempts.delete(clientIp);
    const token = await createAdminToken(adminEmail.trim(), "admin");
    const response = NextResponse.json({ success: true, role: "admin" });

    response.cookies.set({
      name: ADMIN_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: ADMIN_TOKEN_TTL_SECONDS,
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "Error al procesar el inicio de sesión." },
      { status: 400 }
    );
  }
}
