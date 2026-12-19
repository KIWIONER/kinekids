import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_TOKEN_TTL_SECONDS,
  DEMO_TOKEN_TTL_SECONDS,
  MIN_JWT_SECRET_LENGTH,
  createAdminToken,
  safeCompareStrings,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return NextResponse.json(
      { error: "Se requiere Content-Type: application/json." },
      { status: 415 }
    );
  }

  try {
    const jwtSecret = process.env.ADMIN_JWT_SECRET;
    if (!jwtSecret || jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
      return NextResponse.json(
        { error: "Autenticación de administrador no configurada en el servidor." },
        { status: 500 }
      );
    }

    const body = await request.json();

    // Modo Demo (solo lectura, opt-in estricto en producción/entorno)
    if (body?.mode === "demo") {
      if (process.env.DEMO_MODE_ENABLED !== "true") {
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
    const rateStatus = await checkRateLimit("login", clientIp);
    if (!rateStatus.allowed) {
      const errorMessage =
        rateStatus.source === "fail-closed"
          ? "Rate limiting no configurado en el servidor (Upstash Redis requerido en producción)."
          : "Demasiados intentos fallidos. Inténtalo más tarde.";
      return NextResponse.json(
        { error: errorMessage },
        {
          status: rateStatus.source === "fail-closed" ? 500 : 429,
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
      return NextResponse.json(
        { error: "Credenciales incorrectas." },
        { status: 401 }
      );
    }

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
