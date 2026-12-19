import { CatalogRepository } from "../ports/catalog.port";
import { LocalFileCatalogAdapter } from "./LocalFileCatalogAdapter";
import { SupabaseCatalogAdapter } from "./SupabaseCatalogAdapter";

// Patrón Singleton para mantener una única instancia del repositorio en memoria
let repositoryInstance: CatalogRepository | null = null;

export function isReadOnlyRuntime(): boolean {
  return process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
}

export function hasSupabaseConfig(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * Factory (Fábrica) para inyectar la dependencia de infraestructura correcta.
 * En Vercel/producción exige Supabase (fail-closed) y prohíbe escrituras a disco.
 * En desarrollo local permite LocalFileCatalogAdapter como fallback.
 */
export function getCatalogRepository(): CatalogRepository {
  if (repositoryInstance) {
    return repositoryInstance;
  }

  const isVercel = process.env.VERCEL === "1";
  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";

  // Si tenemos credenciales de Supabase (Producción / Staging configurado), usamos Supabase
  if (hasSupabaseConfig()) {
    console.log("[DI] Inyectando SupabaseCatalogAdapter para persistencia del catálogo.");
    repositoryInstance = new SupabaseCatalogAdapter();
    return repositoryInstance;
  }

  // En Vercel (build o runtime) o en producción en ejecución: fail-closed
  if (isVercel || (process.env.NODE_ENV === "production" && !isBuildPhase)) {
    throw new Error(
      "Supabase es obligatorio en Vercel/producción: configura NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }

  // Fallback únicamente para desarrollo local / build estático local sin VERCEL=1
  console.warn(
    "[DI] Faltan credenciales de Supabase. Inyectando LocalFileCatalogAdapter únicamente para desarrollo local."
  );
  repositoryInstance = new LocalFileCatalogAdapter();

  return repositoryInstance;
}
