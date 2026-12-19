# Design System & System Architecture: KineKids
## Core Infrastructure
**Project:** KineKids E-commerce Engine (Powered by Agencialquimia)
**Paradigm:** Major League Architecture (Headless, AI-Driven, Event-Driven)

### 1. Technology Stack
- **Infrastructure:** Vercel (Next.js App Router, Serverless Functions & Edge Proxy).
- **Frontend / Client Layer:** Next.js App Router optimized for Web Vitals performance.
- **Data Persistence & Auth:** Supabase (PostgreSQL 15+). Utilizing Row Level Security (RLS) for data isolation and `pgvector` for embedding storage (product semantic search and AI context).
- **Rate Limiting & Edge Protection:** Upstash Redis (`@upstash/ratelimit`) for distributed sliding-window rate limiting on login and AI routes.
- **AI Brain:** Gemini (via Google AI Studio API / AI SDK) integrated into the server route `/api/chat` for real-time conversational sales.

### 2. Dropshipping Integration (Hertwill)
- **Data Synchronization:** Server-side REST API calls to Hertwill endpoints persisted into Supabase.
- **Idempotency:** Implementation of strict idempotency keys using `hertwill_sku` in `UPSERT` operations to prevent duplicate product entries during DB synchronization.
- **Fulfillment Pipeline:** Verified server-side webhook processing -> Supabase (Order Creation) -> Hertwill `POST /orders`.

### 3. Visual & UI Context (Stitch Prototypes & Brand Identity)
The frontend architecture must rigidly map to the generated Stitch prototypes and the **KineKids** brand essence:
- **Brand Essence (KineKids):** Derived from *kinesis* (movement). It dictates a UI that feels active yet serene. The design must position the site as a premium developmental studio, not a standard toy store.
- **Hero & Core Aesthetic (`image_9fd935.jpg`):** Scandinavian minimalism. The hero section must focus on high-ticket items (IGLU sets) emphasizing "natural movement." Heavy use of negative space, earth tones, and highly legible geometric typography.
- **Value Ladder Grid (`image_9fd971.jpg`):** The product grid must inherently support cross-selling logic. Divided strictly into:
  - High Ticket (Sets Completos 250€+)
  - Mid Ticket (Módulos 90-150€)
  - Low Ticket (Accesorios Sensoriales 30-50€)
- **Conversion & AI Integration (`image_9fd997.png`):** 
  - *Checkout:* One-step frictionless checkout.
  - *AI Agent:* Docked to the bottom-right viewport. Functions as a Pedagogical Advisor, intercepting users to upsell via developmental advice.

### 4. Constraints & Non-Functional Requirements
- **Race Conditions:** Strict synchronous stock validation against Supabase cache (max TTL 15 mins) before finalizing Stripe payment intent.
- **Rate Limiting:** Upstash Redis enforces distributed sliding-window limits on `/api/admin/login` and `/api/chat`; Hertwill API calls should be throttled to respect HTTP 429 limits.
- **Latency:** AI Agent responses must achieve a Time to First Token (TTFT) of < 800ms utilizing Server-Sent Events (SSE) or WebSockets.
