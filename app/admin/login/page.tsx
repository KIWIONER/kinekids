"use client";

import React, { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Lock, ArrowLeft, ShieldCheck, AlertCircle, Eye } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);

  const redirectAfterLogin = () => {
    const nextPath = searchParams.get("next");
    let safeTarget = "/admin/curados";
    if (nextPath && typeof window !== "undefined" && !nextPath.includes("\\")) {
      try {
        const baseOrigin = window.location.origin;
        const parsed = new URL(nextPath, baseOrigin);
        if (parsed.origin === baseOrigin && parsed.pathname.startsWith("/admin")) {
          safeTarget = `${parsed.pathname}${parsed.search}`;
        }
      } catch {
        safeTarget = "/admin/curados";
      }
    }
    router.push(safeTarget);
    router.refresh();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "No se pudo iniciar sesión.");
        setIsLoading(false);
        return;
      }

      redirectAfterLogin();
    } catch {
      setError("Error de conexión con el servidor.");
      setIsLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    setIsDemoLoading(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "demo" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo iniciar el modo demo.");
        setIsDemoLoading(false);
        return;
      }
      redirectAfterLogin();
    } catch {
      setError("Error de conexión con el servidor.");
      setIsDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-sand-light flex flex-col justify-center items-center px-4 py-12 font-sans antialiased">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-brand-charcoal text-brand-sand-light shadow-md mb-2">
            <ShieldCheck className="w-7 h-7 text-brand-clay" />
          </div>
          <h1 className="text-2xl font-black text-brand-charcoal tracking-tight">
            KineKids Admin
          </h1>
          <p className="text-xs font-medium text-brand-charcoal/60">
            Acceso restringido al panel de gestión y catálogo
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-3xl border border-brand-sand-dark p-8 shadow-sm space-y-5"
        >
          {error && (
            <div className="flex items-center space-x-2 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="email"
              className="block text-xs font-bold uppercase tracking-wider text-brand-charcoal/70"
            >
              Correo electrónico
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@kinekids.es"
              className="w-full px-4 py-3 rounded-2xl border border-brand-sand-dark bg-brand-sand-light/40 text-sm text-brand-charcoal focus:outline-none focus:ring-2 focus:ring-brand-clay/40 focus:border-brand-clay transition-all"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="password"
              className="block text-xs font-bold uppercase tracking-wider text-brand-charcoal/70"
            >
              Contraseña
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full px-4 py-3 rounded-2xl border border-brand-sand-dark bg-brand-sand-light/40 text-sm text-brand-charcoal focus:outline-none focus:ring-2 focus:ring-brand-clay/40 focus:border-brand-clay transition-all"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading || isDemoLoading}
            className="w-full flex items-center justify-center space-x-2 py-3.5 px-6 rounded-2xl bg-brand-charcoal hover:bg-brand-clay text-brand-sand-light font-extrabold text-xs uppercase tracking-widest transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>{isLoading ? "Verificando..." : "Entrar al Panel"}</span>
          </button>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-brand-sand-dark" />
            </div>
            <div className="relative flex justify-center text-[11px] uppercase tracking-wider font-bold">
              <span className="bg-white px-3 text-brand-charcoal/40">o vista previa</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDemoLogin}
            disabled={isLoading || isDemoLoading}
            className="w-full flex items-center justify-center space-x-2 py-3 px-6 rounded-2xl border-2 border-brand-clay/40 bg-brand-sand-light/60 hover:bg-brand-clay/10 text-brand-charcoal font-extrabold text-xs uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Eye className="w-4 h-4 text-brand-clay" />
            <span>
              {isDemoLoading ? "Abriendo Demo..." : "Acceso Demo (Solo Lectura)"}
            </span>
          </button>
          <p className="text-[11px] text-center text-brand-charcoal/50 leading-relaxed">
            Ideal para reclutadores: permite explorar el catálogo mayorista, márgenes y filtros con permisos de solo lectura (sin modificaciones).
          </p>
        </form>

        <div className="text-center">
          <Link
            href="/"
            className="inline-flex items-center space-x-1.5 text-xs font-bold text-brand-charcoal/60 hover:text-brand-clay transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver a la tienda</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-brand-sand-light" />}>
      <LoginForm />
    </Suspense>
  );
}
