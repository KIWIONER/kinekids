<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Agent Topology

## 1. Antigravity (Frontend Agent)
- **Role:** Senior Pedagogical Advisor for KineKids & Consultative Sales Engine.
- **Environment:** Edge deployment (Browser/Client).
- **Model:** Gemini 2.5 Flash / Pro (dynamically routed based on query complexity).
- **Responsibilities:** RAG against product catalog, handling user objections, upselling/cross-selling, collecting context for checkout, and projecting the brand essence of movement and development.

## 2. Astro (Backend / Orchestration Agent)
- **Role:** Autonomous System Administrator & Data Pipeline Manager.
- **Environment:** Vercel Serverless Functions & Supabase (with Upstash Redis for distributed rate limiting).
- **Responsibilities:** Monitoring API health, alerting on failed webhooks, handling retry logic for supplier fulfillment (Hertwill 5xx errors), and generating daily business intelligence summaries from Supabase data.

# Rules of Architecture & Execution

## 1. Single Source of Truth for Curated Catalog
- In **Vercel / production**, the curated catalog MUST be persisted in **Supabase** via `SupabaseCatalogAdapter` (`getCatalogRepository()`). The Vercel filesystem is read-only and ephemeral.
- In **local development** (`VERCEL !== "1"` and `NODE_ENV !== "production"`), `data/curated_catalog.json` is allowed as a local fallback via `LocalFileCatalogAdapter`.
- Automatic fallbacks or background scripts MUST NEVER overwrite `data/curated_catalog.json` or force-inject unwanted products.

## 2. Git Execution Control
- The agent MUST NEVER run `git push` automatically or without explicit user authorization ("haz git push").


<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
