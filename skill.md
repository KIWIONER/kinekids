# Required Skills & Technical Matrix

To maintain and scale this infrastructure, the following expertise is actively utilized:

## 1. Cloud & DevOps
- **Vercel:** Serverless Functions, Next.js App Router deployments, environment variable separation (Preview vs. Production), and Edge security headers/CSP.
- **CI/CD:** Automated GitHub Actions checks (TypeScript, Next.js build, `npm audit`, pytest, and Gitleaks).

## 2. Backend & Data Engineering
- **Supabase (PostgreSQL):** Advanced SQL, Row Level Security (RLS) policies, PostgREST API optimization, Trigger/Function creation.
- **Upstash Redis:** Distributed sliding-window rate limiting for authentication and AI endpoints.
- **Vector DBs:** Utilization of `pgvector` for embedding storage and semantic retrieval (RAG pipelines).

## 3. API & Protocols
- **RESTful Architecture:** Deep understanding of HTTP methods, status codes, and Bearer token authentication.
- **Event-Driven Architecture:** Handling asynchronous webhooks (Stripe).
- **Streaming:** Server-Sent Events (SSE) and WebSockets for real-time LLM token streaming.

## 4. AI Engineering
- **Prompt Engineering:** System prompt design for autonomous sales agents.
- **Context Window Management:** Efficient handling of RAG chunks to minimize token cost and latency.
