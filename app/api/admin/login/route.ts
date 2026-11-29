import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminToken,
  safeCompareStrings,
} from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const jwtSecret = process.env.ADMIN_JWT_SECRET;
    if (!jwtSecret || jwtSecret.length < 16) {
      return NextResponse.json(
        { error: "Autenticación de administrador no configurada en el servidor." },
        { status: 503 }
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
        maxAge: 60 * 60 * 4,
      });
      return response;
    }

    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminEmail || !adminPassword) {
      return NextResponse.json(
        { error: "Credenciales de administrador no configuradas en el servidor." },
        { status: 503 }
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
      maxAge: 60 * 60 * 24,
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "Error al procesar el inicio de sesión." },
      { status: 400 }
    );
  }
}
