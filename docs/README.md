# Índice de Documentación — KineKids

Índice único siguiendo la convención de `lmsalquimia` y `agencialquimia`, separando documentación vigente, arquitectura, auditorías e histórico.

## Documentación vigente
- [README.md](../README.md) — Visión general, arquitectura Mermaid, métricas verificadas, ADRs, quickstart y validación.
- [context.md](../context.md) — Documento maestro de contexto técnico, endpoints, variables de entorno e invariantes de seguridad.
- [AGENTS.md](../AGENTS.md) — Topología de agentes y reglas de ejecución (incluye control de `git push`).
- [SECURITY.md](../SECURITY.md) — Política de reporte privado de vulnerabilidades.
- [design.md](../design.md) — Identidad visual, Escalera de Valor y arquitectura de sistema.
- [skill.md](../skill.md) — Matriz técnica y habilidades requeridas.

## Arquitectura y decisiones (`docs/architecture/`)
- [decisions.md](architecture/decisions.md) — ADRs 0001–0005 (Vercel + Supabase, Cloudflare WAF + Ollama GPU, Upstash Redis, Pre-Guard + Post-Verifier, fix N+1 Hertwill).

## Auditorías y seguridad (`docs/audits/`)
- [2026-12-19-owasp-and-security-audit.md](audits/2026-12-19-owasp-and-security-audit.md) — Auditoría final OWASP Top 10 + LLM Top 10 verificada en vivo (`kinekids.store` + `llm.kinekids.store`).
- [informe-auditoria-seguridad.md](audits/informe-auditoria-seguridad.md) — Informe base inicial de auditoría (histórico de referencia).
- Checklists base en `.github/checklist-audit/`.

## Archivo histórico (`docs/archive/`)
Planes de implementación conservados únicamente como referencia histórica:
- [admin-panel-implementation-plan.md](archive/admin-panel-implementation-plan.md)
- [curation-implementation-plan.md](archive/curation-implementation-plan.md)
- [hertwill-api-implementation-plan.md](archive/hertwill-api-implementation-plan.md)
- [hexagonal-refactoring-implementation-plan.md](archive/hexagonal-refactoring-implementation-plan.md)
- [kinekids-web-refinement-plan.md](archive/kinekids-web-refinement-plan.md)
- [kinekit-implementation-plan.md](archive/kinekit-implementation-plan.md)
- [pagination-implementation-plan.md](archive/pagination-implementation-plan.md)
- [pricing-margin-plan.md](archive/pricing-margin-plan.md)
