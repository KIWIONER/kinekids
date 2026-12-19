# Auditoría Final AppSec & OWASP Top 10 / LLM Top 10 — KineKids (`2026-12-19`)

- **Rama auditada:** `chore/security-polish-ci`
- **Entorno verificado en vivo:** `https://kinekids.store` (Vercel) + `https://llm.kinekids.store` (Cloudflare WAF + Túnel GPU)
- **Veredicto:** **APTO para producción** (`0` hallazgos críticos · `0` altos · `0` vulnerabilidades en `npm audit` prod y dev · `CodeQL` en verde).

---

## 1. Matriz OWASP Top 10 & AppSec

| Control | Estado | Evidencia verificada |
| :--- | :---: | :--- |
| **A01 — Broken Access Control** | **OK** | `proxy.ts` protege `/admin/:path*` y `/api/admin/:path*` (`401 JSON`, modo demo solo lectura) + verificación explícita en todos los handlers. `GET /api/admin/brands` sin sesión → **`401`**. |
| **A02 — Cryptographic Failures / Auth** | **OK** | `ADMIN_JWT_SECRET` ≥ 32 chars (TTL `8h`, demo `4h`, Web Crypto HMAC-SHA256). `CHAT_SESSION_SECRET` independiente ≥ 32 chars (`crypto.timingSafeEqual`). Cookies `HttpOnly; SameSite=Strict; Secure`. |
| **A03 — Injection & ReDoS** | **OK** | Zod `.strict()` + parseo JSON aislado (`400`) en `POST` de `/api/chat`, `/api/admin/login`, `/api/admin/curated`, `/api/admin/products/sync`. ReDoS en `Pre-Guard` eliminado (`O(n)`), **CodeQL `SUCCESS`**. |
| **A04 — Insecure Design / Fail-Closed** | **OK** | Sin fallbacks de credenciales ni de secretos. `DEMO_MODE_ENABLED` opt-in (`=== "true"`). Supabase obligatorio en `VERCEL=1` / producción. `X-Internal-Token` en FastAPI fail-closed (`500`) con `secrets.compare_digest`. |
| **A05 — Security Misconfiguration** | **OK** | `poweredByHeader: false`, `productionBrowserSourceMaps: false`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, CSP sin `'unsafe-eval'` en producción + `frame-ancestors 'none'`. |
| **A06 — Vulnerable Components** | **OK** | `npm audit` (producción + desarrollo) → **`found 0 vulnerabilities`**. `backend/python/requirements.txt` fijado con `==`. |
| **A07 — Auth & Rate Limiting** | **OK** | Upstash Redis (`slidingWindow`): login `5/15m` fail-closed en prod, chat `20/15m`. `POST /api/admin/login` con creds malas → **`401`** (no `500`). |
| **A08/A10 — Redirects & Data Exposure** | **OK** | Validación de redirect `next` mediante `new URL(nextPath, baseOrigin)`. `/api/products` público elimina `wholesale_price` y `markup_multiplier`. `0` secretos en código cliente ni en Git. |

---

## 2. Matriz OWASP LLM Top 10

| Riesgo | Estado | Mitigación aplicada |
| :--- | :---: | :--- |
| **LLM01 — Prompt Injection** | **OK** | `Pre-Guard` lineal `O(n)` (`runPreGuard`) bloquea instrucciones maliciosas, etiquetas `<system>`/`<developer>`/`<assistant>` ofuscadas y exfiltración de secretos. Verificado en vivo en `https://kinekids.store/api/chat`. |
| **LLM02 — Sensitive Info Disclosure** | **OK** | Secretos (`LLM_GATEWAY_SECRET`, `CF_ACCESS_*`, `CHAT_SESSION_SECRET`) strictly server-only (`lib/llm/`). Respuestas de error opacas. |
| **LLM05/LLM06 — Hallucinations / Price Integrity** | **OK** | `Post-Verifier` (`verifyCatalogClaims`) valida precios (`€`/`EUR`) y SKUs/IDs frente al catálogo oficial de Supabase. |
| **LLM04 — Denial of Wallet / Model DoS** | **OK** | GPU local (`Ollama` `qwen2.5:14b`) sin coste por token + Upstash rate limit (`20/15m`) + kill-switch `CHAT_ENABLED` + `AbortController` (`15s`) + `max_tokens: 180` + prompt compacto top-15. |
| **Perímetro GPU (Zero Trust)** | **OK** | Cloudflare WAF bloquea **`403`** sin cabecera `X-Alquimia-Gateway-Key` en `https://llm.kinekids.store` y permite **`200 OK`** con cabecera válida. |

---

## 3. Verificaciones ejecutadas (`2026-12-19`)

- `npx tsc --noEmit` → Exit code **`0`**
- `npm run lint -- --quiet` → Exit code **`0`** (`0` errores)
- `npm test` (`vitest@5.1.2`) → **`12 passed (12)`**
- `python -m pytest backend/python/test_main.py -q` → **`9 passed`**
- `npm run build` (Next.js 16) → Exit code **`0`** (`50/50` páginas)
- `npm audit` (prod + dev) → **`found 0 vulnerabilities`**
- CodeQL (PR #41, commit `73ecc33`) → **`SUCCESS`** (`javascript-typescript`, `python`, `CodeQL`)

## 4. Acciones operativas manuales recomendadas
- Confirmar que el túnel temporal/vacío `gpu-kinekids` (no usado) fue eliminado en Cloudflare.
- Confirmar políticas RLS en Supabase (`products`: solo `SELECT` público).
- Confirmar que la regla WAF **`Block llm without gateway key`** tiene el último valor rotado de `LLM_GATEWAY_SECRET` (`len=43`).
