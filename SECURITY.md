# Política de Seguridad — KineKids

## Reporte de vulnerabilidades

Si descubres una vulnerabilidad de seguridad en este repositorio, por favor **no abras un issue público**.

Repórtala de forma privada mediante una de estas vías:
1. **GitHub Security Advisories** (pestaña *Security* → *Report a vulnerability*).
2. Contacto directo con el responsable del repositorio si no tienes acceso a avisos privados.

Incluye, en la medida de lo posible:
- Descripción del problema e impacto estimado.
- Pasos para reproducirlo (PoC mínima).
- Archivo(s) o ruta(s) afectados.

## Alcance y entorno

- Producción se despliega en **Vercel** con **Supabase** (PostgreSQL) y **Upstash Redis** (rate limiting distribuido).
- Los secretos y claves API se gestionan exclusivamente mediante variables de entorno del proveedor.
- Nunca se incluyen credenciales reales, tokens JWT ni datos personales (PII) en el código fuente.
