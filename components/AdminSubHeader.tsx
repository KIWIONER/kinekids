"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Search, Sparkles, LayoutDashboard, ArrowLeft, LogOut, Eye } from "lucide-react";

export default function AdminSubHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [role, setRole] = useState<"admin" | "demo" | null>(null);

  useEffect(() => {
    fetch("/api/admin/session")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.role) setRole(data.role);
      })
      .catch(() => {});
  }, []);

  const isCatalog = pathname === "/admin/catalogo";
  const isCurated = pathname === "/admin/curados";

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await fetch("/api/admin/logout", { method: "POST" });
    } finally {
      router.push("/admin/login");
      router.refresh();
    }
  };

  return (
    <div className="bg-brand-sand-light border-b border-brand-sand-dark sticky top-20 z-30 shadow-2xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
        {/* Breadcrumb / Regreso a Tienda */}
        <div className="flex items-center space-x-3">
          <Link
            href="/"
            className="inline-flex items-center space-x-1.5 text-xs font-bold text-brand-charcoal/60 hover:text-brand-clay transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver a la Web Oficial</span>
          </Link>
          <span className="text-brand-sand-dark font-light">|</span>
          <div className="flex items-center space-x-1.5 text-xs font-extrabold uppercase tracking-widest text-brand-charcoal">
            <LayoutDashboard className="w-4 h-4 text-brand-clay" />
            <span>Panel de Control Admin</span>
          </div>
          {role === "demo" && (
            <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-extrabold uppercase tracking-wider">
              <Eye className="w-3 h-3" />
              <span>Modo Demo · Solo Lectura</span>
            </span>
          )}
        </div>

        {/* Pestañas de Navegación del Panel Admin */}
        <nav className="flex items-center space-x-2">
          <Link
            href="/admin/curados"
            className={`inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
              isCurated
                ? "bg-brand-clay text-white shadow-xs"
                : "bg-brand-sand-dark/40 text-brand-charcoal/70 hover:bg-brand-sand-dark/80 hover:text-brand-charcoal"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Productos Curados (Web Oficial)</span>
          </Link>

          <Link
            href="/admin/catalogo"
            className={`inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
              isCatalog
                ? "bg-brand-charcoal text-brand-sand-light shadow-xs"
                : "bg-brand-sand-dark/40 text-brand-charcoal/70 hover:bg-brand-sand-dark/80 hover:text-brand-charcoal"
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Catálogo Mayorista (Hertwill)</span>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            title="Cerrar sesión"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-red-50 text-red-700 hover:bg-red-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isLoggingOut ? "Saliendo..." : "Salir"}</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
