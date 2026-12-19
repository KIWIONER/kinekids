# Informe de Auditoría de Seguridad — `KIWIONER/kinekids`

- **Repositorio auditado:** `https://github.com/KIWIONER/kinekids` (clonado en scratch, sin modificar `lmsalquimia`)
- **Marco aplicado:** [checklist_de_seguridad_appsec_cloud_e_ia_alquimia_lms.md](file:///c:/Users/balsa/.gemini/antigravity/scratch/lmsalquimia/.github/checklist-audit/checklist_de_seguridad_appsec_cloud_e_ia_alquimia_lms.md) y [checklist_de_auditor_a_de_seguridad_cr_tica_alquimia_lms.md](file:///c:/Users/balsa/.gemini/antigravity/scratch/lmsalquimia/.github/checklist-audit/checklist_de_auditor_a_de_seguridad_cr_tica_alquimia_lms.md)
- **Veredicto global:** **NO APTO para producción pública en su estado actual** (hallazgos críticos de autenticación, secretos hardcodeados, endpoints sin protección y exposición de PII).

---

## Resumen Ejecutivo

| Severidad | Cantidad | Hallazgos clave |
| :--- | :---: | :--- |
| **CRÍTICA** | **5** | Credenciales admin hardcodeadas, JWT secret fallback público, `/api/admin/*` sin autenticación, webhook WooCommerce y `/api/orders/woocommerce` abiertos, `CRON_SECRET` hardcodeado |
| **ALTA** | **4** | PII volcada a disco en webhook Stripe, credenciales WooCommerce en query string, CORS `*` con `allow_credentials=True`, proxy IA `/api/chat` sin rate limit ni validación (*Denial of Wallet*) |
| **MEDIA** | **4** | `/api/revalidate` sin secreto, IP pública del servidor en `next.config.ts`, ausencia de cabeceras de seguridad (CSP/HSTS/XFO), código y scripts debug duplicados en raíz y carpetas anidadas |
| **BAJA** | **2** | `force-static` en `/api/chat` POST, comparaciones de secretos con `!==` en lugar de `timingSafeEqual` |

---

## 1. Hallazgos Críticos (Corregir inmediatamente)

### C1. Contraseña de administrador y email personal hardcodeados en repo público
- **Archivo:** `uis/backend/app/api/admin/login/route.ts` (líneas 11, 14, 16)
- **Evidencia:**
  - Fallback público de contraseña: `process.env.ADMIN_PASSWORD || "KineKids2026!AdminKey"`
  - Email personal real incluido en `validEmails` en código fuente.
  - Comparación directa `!==` en lugar de `crypto.timingSafeEqual`.
  - **Sin rate limiting** contra fuerza bruta.
- **Acción:** rotar la contraseña en producción, eliminar fallbacks y emails personales del código (*fail-closed* si faltan `ADMIN_EMAIL`/`ADMIN_PASSWORD`), usar `timingSafeEqual` y añadir rate limiting por IP.

### C2. Secreto JWT de administración hardcodeado como fallback
- **Archivo:** `uis/backend/lib/auth.ts` (líneas 4, 40, 68)
- **Evidencia:** `const DEFAULT_SECRET = "kinekids_super_secret_jwt_key_2026_min_32_bytes_long!";`
- **Impacto:** si `ADMIN_JWT_SECRET` no está definido, cualquiera que lea el repo público puede **forjar un JWT `role: "admin"` válido**.
- **Acción:** eliminar `DEFAULT_SECRET`, exigir `ADMIN_JWT_SECRET` ≥ 32 caracteres y fallar cerrado (`throw`). Reducir TTL de 24h a 8–12h si es posible.

### C3. Rutas `/api/admin/*` completamente desprotegidas
- **Archivos:** `uis/backend/middleware.ts` (línea 33) y todos los handlers de `uis/backend/app/api/admin/*`
- **Evidencia:**
  - `middleware.ts` solo protege `matcher: ["/admin/:path*"]` — **no cubre `/api/admin/*`**.
  - Ninguno de los handlers (`brands`, `categories`, `categories/order`, `curated`, `products/search`, `products/sync`, `sync-frontend`) invoca `verifyAdminToken` ni comprueba la cookie `admin_session`.
- **Acción:** ampliar `matcher` para incluir `/api/admin/:path*` (excluyendo `/api/admin/login`) **y** verificar `admin_session` explícitamente dentro de cada Route Handler (defensa en profundidad).

### C4. Endpoints de pedidos y webhooks sin autenticación ni firma
- **Archivos:**
  - `uis/backend/app/api/webhooks/woocommerce/route.ts`: acepta cualquier `POST` sin verificar la cabecera HMAC `x-wc-webhook-signature`.
  - `uis/backend/app/api/orders/woocommerce/route.ts`: permite crear pedidos en WooCommerce sin autenticación ni validación de firma/sesión.
- **Acción:** verificar firma HMAC-SHA256 con `timingSafeEqual` en el webhook de WooCommerce; proteger `/api/orders/woocommerce` con token interno (`KINEKIDS_INTERNAL_TOKEN`) o solo crear pedidos desde el webhook verificado de Stripe.

### C5. `CRON_SECRET` hardcodeado como fallback
- **Archivo:** `uis/frontend/app/api/cron/sync/route.ts` (línea 14)
- **Evidencia:** `process.env.CRON_SECRET || "kinekids_secure_cron_99"` y bypass de autenticación cuando `NODE_ENV !== "production"`.
- **Acción:** eliminar el fallback, comparar con `timingSafeEqual` y fallar cerrado (`500` si falta `CRON_SECRET`, `401` si no coincide).

---

## 2. Hallazgos Altos

### A1. Volcado de PII de clientes a disco en webhook de Stripe
- **Archivo:** `uis/frontend/app/api/webhooks/stripe/route.ts` (líneas 5–10, 36, 86)
- **Evidencia:** `debugLog()` escribe el `metadata` y el objeto `orderData` completo (nombre, dirección, email, teléfono) en `webhook_debug.log` en texto plano.
- **Acción:** eliminar `debugLog()` / escritura a disco y registrar únicamente `event.id`, `event.type` y `order_id`.

### A2. Credenciales de WooCommerce enviadas en la query string (URL)
- **Archivos:**
  - `uis/frontend/app/api/webhooks/stripe/route.ts` (línea 87)
  - `uis/frontend/app/api/checkout/intent/route.ts` (línea 35)
  - `fix_route.py` y scripts raíz (`check_orders.py`, `debug_woo*.py`, `test_order.py`, `test_invalid_order.py`)
- **Evidencia:** `?consumer_key=${wcKey}&consumer_secret=${wcSecret}` además del header `Authorization: Basic`.
- **Impacto:** las credenciales quedan registradas en logs de proxies, WAF, CDN y servidores web.
- **Acción:** enviar **solo** la cabecera `Authorization: Basic` sobre HTTPS y quitar los parámetros de la URL.

### A3. CORS `*` con `allow_credentials=True` en FastAPI
- **Archivos:**
  - `uis/backend/backend/python/main.py` (línea 22)
  - `uis/frontend/backend/python/main.py` (línea 22)
- **Evidencia:** `allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "*"]` junto a `allow_credentials=True`.
- **Acción:** usar una lista blanca estricta desde variable de entorno (`ALLOWED_ORIGINS`).

### A4. Proxy IA (`/api/chat`) sin rate limit, sin validación Zod y expuesto a *Denial of Wallet*
- **Archivo:** `uis/frontend/app/api/chat/route.ts`
- **Evidencia:**
  - Invoca `gemini-1.5-flash` directamente sin rate limiting por IP/usuario, sin límite de longitud/número de mensajes y sin validación de esquema.
  - No separa explícitamente datos no confiables frente a *Prompt Injection*.
  - Mantiene `export const dynamic = "force-static";` en una ruta con `POST`.
- **Acción:** añadir validación Zod estricta (límite de `messages` y caracteres), rate limiting persistente (p. ej. Upstash Redis) y guardrails básicos.

---

## 3. Hallazgos Medios y Bajos

- **M1 — `/api/revalidate` abierto (`uis/frontend/app/api/revalidate/route.ts`):** cualquiera puede purgar caché ISR arbitraria. Añadir token secreto (`REVALIDATE_SECRET`) con `timingSafeEqual`.
- **M2 — IP pública del servidor en código fuente:** `<IP_VPS_RETIRADA>:3000` aparece en `uis/frontend/next.config.ts` y `uis/backend/next.config.ts`. Mover a variables de entorno si aplica.
- **M3 — Sin cabeceras de seguridad HTTP:** ninguno de los `next.config.ts` define `Content-Security-Policy`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options` ni `Referrer-Policy`.
- **M4 — Higiene de repositorio:** 12 scripts Python de debug/fix en la raíz (`debug_woo*.py`, `fix*.py`, `patch.py`, `test_*order.py`) y carpetas duplicadas (`uis/backend/backend/python` y `uis/frontend/backend/python`, además de `uis/backend/uis/`). Reduce claridad y amplía superficie de mantenimiento.
- **B1 — Fallback dummy de Stripe:** `process.env.STRIPE_SECRET_KEY || "sk_test_dummy_for_build"` en `intent/route.ts` y `webhooks/stripe/route.ts` — preferible inicializar Stripe bajo demanda y fallar cerrado si falta la clave.
- **B2 — CI básico:** `uis/backend/.github/workflows/nextjs.yml` es una plantilla de GitHub Pages; falta un CI real con lint, build, tests, `npm audit` y `gitleaks`.

---

## 4. Lo que SÍ está bien hecho

- **No se detectaron claves reales** (`sk_live_`, `AKIA`, `ck_`, `cs_`, JWTs) comprometidas en el árbol actual.
- **`intent/route.ts` recalcula el precio en el servidor desde WooCommerce** (no confía en el importe enviado por el cliente — muy buen control).
- **`main.py` usa `secrets.compare_digest`** y falla cerrado (`500`) si falta `KINEKIDS_INTERNAL_TOKEN` en endpoints privados (`/api/sync/catalog`, `/api/orders/fulfill`).
- **`poweredByHeader: false`** ya activo en `uis/frontend/next.config.ts` y `typescript.ignoreBuildErrors: false`.

---

## 5. Orden de remediación recomendado

1. **Bloque urgente (hoy):** rotar `ADMIN_PASSWORD`, `ADMIN_JWT_SECRET` y `CRON_SECRET`; eliminar fallbacks hardcodeados en `auth.ts`, `login/route.ts` y `cron/sync/route.ts`; proteger `/api/admin/*` en `middleware.ts` y en cada handler.
2. **Bloque pagos y webhooks:** eliminar `debugLog()` en Stripe webhook; quitar `consumer_key`/`consumer_secret` de URLs; añadir firma HMAC en WooCommerce webhook; cerrar `/api/orders/woocommerce` y `/api/revalidate`.
3. **Bloque IA y borde:** rate limiting + Zod en `/api/chat`; restringir CORS en `main.py`; añadir cabeceras de seguridad en `next.config.ts`.
4. **Limpieza estructural:** borrar scripts `debug_woo*.py` / `fix*.py` / `patch.py` y carpetas anidadas `uis/backend/uis/`, consolidar un solo `backend/python/`, y añadir CI con `gitleaks` + `npm audit`.
