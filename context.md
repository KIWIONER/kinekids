# CONTEXT — KineKids (Documento Maestro)

Fuente única de verdad sobre la arquitectura, contratos, seguridad, variables de entorno y convenciones vigentes en producción (`https://kinekids.store`).

---

## 1. Arquitectura vigente
- **Aplicación única:** Next.js 16 (App Router) + React 19 + TypeScript 5 en la raíz del repositorio.
- **Hosting:** **Vercel** (Serverless Functions + Edge Proxy). Se retiraron VPS, Coolify y n8n.
- **Persistencia (`CatalogRepository`):**
  - **Vercel / Producción (`VERCEL=1`):** **Supabase** (`SupabaseCatalogAdapter`) obligatorio y *fail-closed* si faltan `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
  - **Desarrollo local:** fallback opcional a `data/curated_catalog.json` (`LocalFileCatalogAdapter`). Las escrituras a disco (`writeFileSync`) están bloqueadas explícitamente en Vercel/producción (`sync/route.ts`, `LocalFileCatalogAdapter.ts`, `translator.ts`).
- **Rate Limiting (`lib/rateLimit.ts`):**
  - **Upstash Redis** (`@upstash/ratelimit`, `slidingWindow`): acepta `UPSTASH_REDIS_REST_*` o `KV_REST_API_*`.
  - `login`: `5` intentos / `15 min` (*fail-closed* `500` en producción si falta Redis).
  - `chat`: `20` peticiones / `15 min` (degradación controlada en memoria con warning si falta Redis en preview).
- **IA Propia en GPU (`lib/llm/`):**
  - Puente `Vercel → Cloudflare WAF (X-Alquimia-Gateway-Key) → cloudflared (https://llm.kinekids.store) → Ollama (qwen2.5:14b)`.
  - Soporte opcional para Cloudflare Access (`CF-Access-Client-Id` / `CF-Access-Client-Secret`).
  - `Pre-Guard` lineal `O(n)` (`runPreGuard`) + `Post-Verifier` determinista de precios/SKUs (`verifyCatalogClaims`) + `AbortController` (`15s`) + fallback de catálogo (`buildDeterministicFallback`).
  - Prompt compacto top-15 + `max_tokens: 180` para respuestas rápidas (~`8,68 s` E2E).
- **Backend Python opcional (`backend/python/`):**
  - FastAPI con CORS estricto por `ALLOWED_ORIGINS` (sin `*`), `X-Internal-Token` *fail-closed* (`500`) con `secrets.compare_digest` y dependencias fijadas con `==`.

---

## 2. Endpoints API

| Ruta | Método | Auth / Protecciones | Función |
| :--- | :---: | :--- | :--- |
| `/api/products` | `GET` | Pública (catálogo curado saneado) / Admin (`?page=&escalera=`) | Lista curada sin `wholesale_price` ni `markup_multiplier`. |
| `/api/products/[id]` | `GET` | Pública | Ficha detallada de producto. |
| `/api/chat` | `POST` | Cookie `kinekids_chat_session` (`HttpOnly`, `Secure`, `SameSite=Strict`), Zod `.strict()`, `415`, Upstash `20/15m`, `CHAT_ENABLED`, Pre-Guard, Post-Verifier | Asesora pedagógica IA (Ollama `qwen2.5:14b`). |
| `/api/admin/login` | `POST` | Zod `.strict()`, `415`, Upstash `5/15m`, `safeCompareStrings`, `DEMO_MODE_ENABLED` opt-in | Emite cookie `admin_session` (`8h` admin / `4h` demo). |
| `/api/admin/logout` | `POST` | Pública | Limpia cookie `admin_session`. |
| `/api/admin/session` | `GET` | `admin_session` | Estado y rol de la sesión actual. |
| `/api/admin/brands` | `GET` | `proxy.ts` + handler | Lista de marcas de Hertwill. |
| `/api/admin/categories` | `GET` | `proxy.ts` + handler | Categorías agrupadas de Hertwill + Escalera de Valor. |
| `/api/admin/curated` | `GET/POST/DELETE` | `proxy.ts` + handler (`admin` para mutar) + Zod `.strict()` | CRUD sobre catálogo curado. |
| `/api/admin/products/search` | `GET` | `proxy.ts` + handler | Búsqueda profunda en Hertwill API. |
| `/api/admin/products/sync` | `GET/POST/DELETE` | `proxy.ts` + handler (`admin` para mutar) + Zod `.strict()` | Sincronización hacia Supabase (sin escritura a disco en Vercel). |

---

## 3. Variables de entorno

| Variable | Alcance | Obligatoria en Vercel | Descripción |
| :--- | :---: | :---: | :--- |
| `ADMIN_JWT_SECRET` | Secret | Sí | ≥ 32 chars para firmar `admin_session` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Secret | Sí | Credenciales admin (sin fallbacks) |
| `CHAT_SESSION_SECRET` | Secret | Sí | ≥ 32 chars (independiente) para `kinekids_chat_session` |
| `NEXT_PUBLIC_SUPABASE_URL` | Config | Sí | URL del proyecto Supabase (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Config | Sí | `publishable key` (`sb_publishable_...`) con RLS activo |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Secret | Sí | Upstash Redis vía Vercel Marketplace (o `UPSTASH_REDIS_REST_*`) |
| `HERTWILL_API_KEY` | Secret | Sí | API key en vivo de Hertwill |
| `LLM_BASE_URL` | Config | Sí (chat) | URL pública del túnel Cloudflare (`https://llm.kinekids.store`) |
| `OLLAMA_MODEL` / `LLM_MODEL` | Config | Opcional | Modelo por defecto: `qwen2.5:14b` |
| `LLM_GATEWAY_SECRET` | Secret | Sí (WAF) | Valor de `X-Alquimia-Gateway-Key` |
| `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET` | Secret | Opcional | Cloudflare Access Service Token |
| `DEMO_MODE_ENABLED` | Config | Opcional | Opt-in estricto (`"true"` habilita demo solo lectura) |
| `CHAT_ENABLED` | Config | Opcional | Kill-switch (`"false"` desactiva `/api/chat` con `503`) |
| `ALLOWED_DEV_ORIGINS` | Local | No | Orígenes extra para `next dev` |
| `KINEKIDS_INTERNAL_TOKEN` / `ALLOWED_ORIGINS` | Python | Solo FastAPI | Auth M2M y CORS para `backend/python/` |

---

## 4. Invariantes de seguridad y Git
- Nunca exponer `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_GATEWAY_SECRET`, `CF_ACCESS_*`, `CHAT_SESSION_SECRET`, `ADMIN_JWT_SECRET` ni `ADMIN_PASSWORD` en componentes cliente (`'use client'`).
- Nunca ejecutar `git push` sin autorización explícita del usuario.
- Toda validación `POST` usa esquemas **Zod `.strict()`** y parseo JSON aislado (`400`).
- Todos los secrets/firmas se comparan en tiempo constante (`crypto.timingSafeEqual` / HMAC-SHA256 / `secrets.compare_digest`).
