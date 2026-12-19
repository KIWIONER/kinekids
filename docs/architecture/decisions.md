# Decisiones de Arquitectura y Trade-offs (ADRs) — KineKids

Registro conciso de las decisiones técnicas vigentes que sostienen la arquitectura en producción (`https://kinekids.store`).

---

## ADR-0001 — Migración de VPS/Coolify a Vercel + Supabase (*Fail-Closed*)
- **Estado:** Aceptado (2026-12-19)
- **Decisión:** Desplegar la aplicación única Next.js 16 (App Router) en **Vercel** y usar **Supabase (PostgreSQL)** como única fuente de verdad persistente en producción mediante `SupabaseCatalogAdapter` (`getCatalogRepository()`).
- **Alternativa descartada:** Mantener `data/curated_catalog.json` en disco en un VPS gestionado por Coolify + n8n.
- **Motivo y trade-off:** Vercel ofrece TLS automático, escalado serverless y CDN global sin mantener un VPS, pero su filesystem es *read-only* y efímero. Por ello, si `VERCEL === "1"` (build o runtime) o `NODE_ENV === "production"` sin credenciales de Supabase, el adaptador falla cerrado (`throw` / `500`), y las escrituras a disco solo se permiten en desarrollo local.

---

## ADR-0002 — LLM propio en GPU local (`Ollama` `qwen2.5:14b`) detrás de Cloudflare WAF
- **Estado:** Aceptado (2026-12-19)
- **Decisión:** Servir `/api/chat` desde **Ollama (`qwen2.5:14b`)** ejecutándose en GPU local, expuesto únicamente a través del túnel **`cloudflared`** en `https://llm.kinekids.store`, protegido por:
  1. Regla personalizada en **Cloudflare WAF** que bloquea (`403`) cualquier petición sin la cabecera `X-Alquimia-Gateway-Key` (`LLM_GATEWAY_SECRET`).
  2. Soporte opcional de **Cloudflare Access Service Token** (`CF-Access-Client-Id` / `CF-Access-Client-Secret`).
  3. **`AbortController`** con timeout de `15s` y respuesta determinista de respaldo (`buildDeterministicFallback`).
  4. Selección ligera de contexto (**top 15 productos relevantes** + representación de la Escalera de Valor) y `max_tokens: 180`.
- **Alternativa descartada:** Depender exclusivamente de APIs externas de pago por token (Gemini / OpenAI) o enviar los 79 productos completos en el prompt.
- **Motivo y trade-off:** Coste cero por token y privacidad total; a cambio, la latencia y disponibilidad dependen de la GPU local (mitigado con timeout de `15s` + fallback determinista del catálogo oficial y prompt compacto que bajó la respuesta E2E a `~8,68 s`).

---

## ADR-0003 — Rate limiting distribuido con Upstash Redis (`KV_REST_API_*`)
- **Estado:** Aceptado (2026-12-19)
- **Decisión:** Centralizar el rate limiting en `lib/rateLimit.ts` usando `@upstash/ratelimit` (`slidingWindow`):
  - `login`: `5` intentos / `15 min` (*fail-closed* `500` en producción si falta Redis).
  - `chat`: `20` peticiones / `15 min` (degradación controlada en memoria con warning si falta Redis en preview).
  - Acepta indistintamente `UPSTASH_REDIS_REST_*` o `KV_REST_API_*` (inyectadas por Vercel Marketplace).
- **Alternativa descartada:** `Map` en memoria local por instancia.
- **Motivo y trade-off:** En funciones serverless el estado en memoria no se comparte entre réplicas ni *cold starts*. Redis añade una llamada ligera de red (~pocas decenas de ms) pero hace efectivo el bloqueo contra fuerza bruta y abuso de IA.

---

## ADR-0004 — Doble defensa IA: `Pre-Guard` lineal `O(n)` + `Post-Verifier` determinista
- **Estado:** Aceptado (2026-12-19)
- **Decisión:**
  - **`Pre-Guard` (`lib/llm/guards.ts`):** normalización y búsqueda exacta en tiempo lineal `O(n)` (sin regex polinomiales ni truncado, evitando tanto ReDoS como bypass con espacios) para bloquear *prompt injection*, etiquetas de rol ofuscadas y exfiltración de secretos.
  - **`Post-Verifier` (`verifyCatalogClaims`):** comprueba que todo precio (`€`/`EUR`) y SKU/ID mencionado por el LLM exista en el catálogo oficial de Supabase; si detecta discrepancias, añade un aviso de verificación.
- **Alternativa descartada:** Regex con `.*` / `\s*` (que disparó una alerta High de CodeQL por ReDoS) o confiar ciegamente en el texto del LLM.
- **Motivo y trade-off:** Garantiza seguridad determinista frente a OWASP LLM Top 10 con latencia insignificante (`12/12` tests en `29ms`).

---

## ADR-0005 — Eliminación de N+1 en Hertwill API y protección de costes mayoristas
- **Estado:** Aceptado (2026-12-19)
- **Decisión:** Eliminar el bucle `Promise.all` de hasta 50 llamadas individuales a `/v1/products/{id}` dentro del listado `getHertwillProducts()`, y soportar multi-selección de Escalera de Valor (`escalera=set,module`) escaneando en lotes pequeños (`BATCH_SIZE = 4`, `MAX_PAGES = 8`). Además, `/api/products` público siempre elimina `wholesale_price` y `markup_multiplier` antes de responder.
- **Alternativa descartada:** Enriquecer stock por producto en cada vista de página del listado.
- **Motivo y trade-off:** Reduce en ~98% las peticiones por carga de listado, evitando errores `429 Too Many Requests` del proveedor. El stock detallado se consulta bajo demanda en la ficha de producto.
