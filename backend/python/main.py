import os
import secrets
from typing import Optional
from fastapi import FastAPI, Header, HTTPException, status, Depends
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

from backend.python.hertwill_client import HertwillClient, OrderPayload
from backend.python.pricing import get_pricing_breakdown

load_dotenv()

app = FastAPI(
    title="KineKids Dropshipping Backend API",
    description="Microservicio en Python para automatización de catálogo, márgenes y sincronización de pedidos con Hertwill.",
    version="1.0.0",
)

# Configuración CORS estricta desde variable de entorno
raw_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
allowed_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip() and origin.strip() != "*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Internal-Token"],
)

client = HertwillClient()

def verify_internal_token(x_internal_token: Optional[str] = Header(None)):
    """
    Middleware de seguridad: Protege endpoints privados contra invocaciones no autorizadas (fail-closed).
    """
    expected_token = os.getenv("KINEKIDS_INTERNAL_TOKEN")
    if not expected_token:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="KINEKIDS_INTERNAL_TOKEN no está configurado en el servidor.",
        )
    if not x_internal_token or not secrets.compare_digest(x_internal_token, expected_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Acceso Denegado: Cabecera X-Internal-Token inválida o ausente.",
        )
    return x_internal_token

@app.get("/health")
def health_check():
    """Endpoint público para verificar el estado de salud del backend."""
    return {
        "status": "healthy",
        "service": "kinekids-python-core",
        "environment": os.getenv("NODE_ENV", "development"),
        "version": "1.0.0",
    }

@app.get("/api/pricing/calculate")
def calculate_price_endpoint(wholesale_price: float, shipping_cost: float = 14.99):
    """Calcula el desglose financiero de un producto según la Escalera de Valor."""
    return get_pricing_breakdown(wholesale_price, shipping_cost)

@app.post("/api/sync/catalog", dependencies=[Depends(verify_internal_token)])
async def sync_catalog_endpoint(page: int = 1, limit: int = 50, brand: Optional[str] = None):
    """
    Endpoint privado: Obtiene y procesa el catálogo de Hertwill con reintentos y resolución de marcas.
    """
    try:
        data = await client.get_products(page=page, limit=limit, brand=brand)
        return {
            "status": "success",
            "count": len(data.get("products", [])),
            "data": data,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error durante la sincronización de catálogo: {str(e)}",
        )

@app.post("/api/orders/fulfill", dependencies=[Depends(verify_internal_token)])
async def fulfill_order_endpoint(payload: OrderPayload):
    """
    Endpoint privado: Procesa un pedido verificado en la API de Hertwill.
    """
    try:
        res = await client.Fulfill_order(payload)
        return {
            "status": "success",
            "hertwill_response": res,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Error de comunicación con proveedor Hertwill: {str(e)}",
        )
