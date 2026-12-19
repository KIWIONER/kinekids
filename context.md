# CONTEXT — KineKids

## Arquitectura vigente
- **Aplicación única:** Next.js 16 (App Router) en la raíz del repositorio. No existen carpetas `uis/backend/` ni `uis/frontend/`.
- **Despliegue:** **Vercel** (Serverless Functions + Edge Proxy). Ya no se utiliza VPS ni Coolify ni n8n.
- **Persistencia (puerto hexagonal `CatalogRepository`):**
  - **Producción / Vercel (`VERCEL=1`):** **Supabase** (`SupabaseCatalogAdapter`) obligatorio y *fail-closed* si faltan `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
  - **Desarrollo local:** fallback opcional a `data/curated_catalog.json` (`LocalFileCatalogAdapter`). Las escrituras a disco están explícitamente bloqueadas en Vercel/producción.
- **Rate Limiting:** **Upstash Redis** (`lib/rateLimit.ts`) con `Ratelimit.slidingWindow`:
  - `/api/admin/login`: 5 intentos / 15 min (*fail-closed* en producción si falta Upstash).
  - `/api/chat`: 20 peticiones / 15 min (degradación controlada en memoria en preview si falta Upstash).
- **Autenticación Admin:**
  - JWT HS256 con Web Crypto API (`lib/auth.ts`), `ADMIN_JWT_SECRET` ≥ 32 caracteres, TTL `8h` (`4h` demo).
  - `proxy.ts` protege `/admin/:path*` y `/api/admin/:path*` y cada Route Handler repite la verificación (defensa en profundidad).
  - `DEMO_MODE_ENABLED` es **opt-in estricto** (`=== "true"`).
- **Catálogo e IA:**
  - Catálogo mayorista vía **Hertwill API v1** (sin N+1 de detalle en listados para evitar `429`).
  - La API pública `/api/products` elimina `wholesale_price` y `markup_multiplier`.
  - `/api/chat` (`force-dynamic`) valida estructura y longitud de mensajes, exige `Content-Type: application/json`, incluye kill-switch `CHAT_ENABLED` y directiva anti-*prompt injection*.
- **Backend Python opcional (`backend/python/`):**
  - FastAPI con CORS restringido por `ALLOWED_ORIGINS` (sin `*`) y `X-Internal-Token` *fail-closed* con `secrets.compare_digest`.
