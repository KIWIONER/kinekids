# KineKids

[![CI & Security](https://github.com/KIWIONER/kinekids/actions/workflows/ci.yml/badge.svg)](https://github.com/KIWIONER/kinekids/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black)
![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178C6)
![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E)
![Upstash Redis](https://img.shields.io/badge/Upstash-Rate%20Limit-00E9A3)
![Ollama](https://img.shields.io/badge/GPU%20LLM-Ollama%20qwen2.5%3A14b-111111)

**E-commerce pedagógico y motor de venta consultiva** especializado en herramientas de desarrollo psicomotriz y movimiento libre (Pikler / Montessori), desplegado en **Vercel** ([`https://kinekids.store`](https://kinekids.store)) con persistencia en **Supabase**, rate limiting distribuido en **Upstash Redis**, catálogo mayorista en **Hertwill API v1** y asesora IA ejecutándose en **GPU propia (Ollama)** protegida por **Cloudflare WAF**.

> **Documento Maestro:** [`context.md`](./context.md) · **Decisiones y Trade-offs:** [`docs/architecture/decisions.md`](./docs/architecture/decisions.md) · **Auditoría OWASP:** [`docs/audits/2026-12-19-owasp-and-security-audit.md`](./docs/audits/2026-12-19-owasp-and-security-audit.md)

---

## 1. Problema que resuelve

Curar un catálogo pedagógico especializado a partir de un proveedor dropshipping masivo (`7.831` productos en Hertwill) exige:
- **Protección comercial:** aplicar reglas de margen y Escalera de Valor (*Sets Completos*, *Módulos de Psicomotricidad*, *Accesorios Sensoriales*) sin exponer costes mayoristas en la API pública.
- **Seguridad y resiliencia en serverless:** respetar el filesystem *read-only* de Vercel con persistencia *fail-closed* en Supabase, autenticación admin `HttpOnly` + rate limiting distribuido en Redis.
- **IA segura y sin coste por token:** ejecutar `qwen2.5:14b` en GPU propia detrás de un túnel Cloudflare protegido por WAF, con doble defensa determinista (`Pre-Guard` lineal `O(n)` + `Post-Verifier` de precios y SKUs).

---

## 2. Arquitectura completa

```mermaid
flowchart TB
    subgraph Client ["Presentación — Next.js 16 App Router + React 19"]
        UI["Tienda / Fichas Producto / Carrito / Panel Admin / ChatWidget"]
    end

    subgraph VercelEdge ["Vercel — Edge Proxy, Cabeceras & Route Handlers"]
        PROXY["proxy.ts (Auth JWT / RBAC Demo) + CSP/HSTS"]
        API["API Routes (/api/products, /api/admin/*, /api/chat)"]
        REDIS[("Upstash Redis (KV_REST_API_*)\nSliding-Window Rate Limit")]
    end

    subgraph DataLayer ["Persistencia & Proveedor"]
        SUPA[("Supabase (PostgreSQL)\nCatalogRepository — Fail-Closed en Prod")]
        HERTWILL["Hertwill API v1\n(Sin N+1 en listados)"]
    end

    subgraph GPUBridge ["Puente Zero Trust — IA Propia"]
        WAF["Cloudflare WAF\nExige X-Alquimia-Gateway-Key"]
        TUNNEL["cloudflared Tunnel\nhttps://llm.kinekids.store"]
        OLLAMA["Ollama GPU Local\nqwen2.5:14b"]
    end

    subgraph OptionalPy ["Microservicio Opcional"]
        PY["backend/python (FastAPI)\nCORS estricto + X-Internal-Token"]
    end

    UI -->|HTTPS| PROXY
    PROXY --> API
    API -->|Rate Limit| REDIS
    API -->|SupabaseCatalogAdapter| SUPA
    API -->|Server-side only| HERTWILL
    API -->|Pre-Guard → Post-Verifier| WAF
    WAF -->|403 sin clave / 200 con clave| TUNNEL
    TUNNEL --> OLLAMA
    PY --> HERTWILL
```

---

## 3. Métricas reales (*Antes vs. Después*)

| Dimensión | Antes (Línea base) | Después (Verificado) | Evidencia |
| :--- | :--- | :--- | :--- |
| **Seguridad estática & CodeQL** | Fallbacks de secretos, rutas admin sin endurecer, 1 alerta High (ReDoS) | **0** hallazgos críticos/altos; **CodeQL `SUCCESS`** (`javascript-typescript`, `python`, `CodeQL`) | [`2026-12-19-owasp-and-security-audit.md`](./docs/audits/2026-12-19-owasp-and-security-audit.md) |
| **Vulnerabilidades npm** | Alertas en dev (`vitest@3`) y legacy `/uis/*` | **`found 0 vulnerabilities`** (`npm audit` prod + dev) | `package-lock.json` |
| **Calidad TypeScript / ESLint** | `94` errores ESLint | **`0` errores** (`npm run lint -- --quiet`, `npx tsc --noEmit`) | [`eslint.config.mjs`](./eslint.config.mjs) |
| **Tests automatizados** | `0` tests JS | **`12/12` Vitest** (`29ms`) + **`9/9` Pytest** (`1.00s`) | [`lib/llm/__tests__/security.test.ts`](./lib/llm/__tests__/security.test.ts) |
| **Tráfico a Hertwill API** | `1 + 50` llamadas por página de listado (disparaba `429`) | **`1` llamada por página** (~98% menos tráfico en listados) | [`lib/hertwill.ts`](./lib/hertwill.ts) |
| **Chat IA en producción** | Timeout `15s` al enviar 79 descripciones completas | **`200 OK` en `8,68 s`** (top-15 compacto, `max_tokens: 180`, Post-Verifier) | `https://kinekids.store/api/chat` |
| **Perímetro GPU (Cloudflare WAF)** | Túnel abierto (`200` sin cabecera) | **`403` sin cabecera · `200 OK` con `X-Alquimia-Gateway-Key`** | `https://llm.kinekids.store` |

---

## 4. Decisiones de arquitectura y trade-offs (ADRs)

Resumen de las 5 decisiones documentadas en [`docs/architecture/decisions.md`](./docs/architecture/decisions.md):

| ADR | Decisión | Alternativa descartada | Trade-off |
| :--- | :--- | :--- | :--- |
| **ADR-0001** | Vercel + Supabase (*fail-closed*) | VPS Coolify + `curated_catalog.json` | Menos ops y CDN global; requiere Supabase en prod |
| **ADR-0002** | Ollama `qwen2.5:14b` + Cloudflare WAF | APIs LLM de pago / enviar 79 productos | Coste `0`/token y privacidad; depende de GPU local (mitigado con fallback `15s`) |
| **ADR-0003** | Upstash Redis (`KV_REST_API_*`) | `Map` en memoria | Rate limit consistente en serverless; mínima latencia de red |
| **ADR-0004** | `Pre-Guard` `O(n)` + `Post-Verifier` | Regex con `.*` / confiar en salida LLM | Cero ReDoS y verificación determinista de precios/SKUs |
| **ADR-0005** | Listado Hertwill sin N+1 + API pública saneada | Fetch de detalle por producto en listado | ~98% menos llamadas; stock detallado bajo demanda en ficha |

---

## 5. Quickstart reproducible

```bash
# 1. Instalar dependencias Node
npm ci

# 2. Copiar plantilla de variables de entorno (sin secretos reales)
cp .env.example .env.local

# 3. Levantar en desarrollo local
npm run dev
```

Abre `http://localhost:3000` (tienda) o `http://localhost:3000/admin/login` (panel admin).

> **Acceso desde otra IP en tu red local (`next dev`):** añade `ALLOWED_DEV_ORIGINS=http://<tu-ip>:3000` en `.env.local` y reinicia el servidor.

---

## 6. Comandos de validación

```bash
npx tsc --noEmit
npm run lint -- --quiet
npm test
npm run build
npm audit
python -m pytest backend/python/test_main.py -q
```

---

## 7. Estructura del repositorio y documentación

```text
app/                 # App Router: tienda, fichas, checkout, admin y /api/*
components/          # Componentes UI (Header, ChatWidget, ProductCard, CartDrawer...)
lib/
  adapters/          # SupabaseCatalogAdapter (prod) y LocalFileCatalogAdapter (dev)
  llm/               # Puente Cloudflare/Ollama, sesión HttpOnly, Pre-Guard, Post-Verifier y tests
  ports/             # Contratos hexagonales (CatalogRepository)
  auth.ts            # JWT admin HS256 (Web Crypto API, >=32 chars, TTL 8h)
  rateLimit.ts       # Upstash Redis sliding window (UPSTASH_REDIS_REST_* / KV_REST_API_*)
  hertwill.ts        # Cliente Hertwill API v1 (sin N+1)
backend/python/      # Microservicio FastAPI opcional (CORS estricto + X-Internal-Token)
docs/                # Índice maestro, ADRs, auditorías y planes históricos en archive/
```

- Índice completo de documentación: [`docs/README.md`](./docs/README.md)
- Contexto técnico maestro: [`context.md`](./context.md)
- Reporte de vulnerabilidades: [`SECURITY.md`](./SECURITY.md)
- Reglas de agentes y Git: [`AGENTS.md`](./AGENTS.md)
