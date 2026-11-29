import { NextResponse } from "next/server";
import { getCatalogRepository } from "@/lib/adapters";
import { Product } from "@/lib/ports/catalog.port";
import { getAdminSession, isAdminAuthenticated } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAdminAuthenticated(request))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  try {
    const repository = getCatalogRepository();
    const products = await repository.getCuratedProducts();
    return NextResponse.json({ products });
  } catch (error) {
    console.error("Error GET curated products:", error);
    return NextResponse.json({ products: [] });
  }
}

export async function POST(request: Request) {
  const session = await getAdminSession(request);
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Modo Demo (Solo Lectura): no tienes permisos para modificar el catálogo." },
      { status: 403 }
    );
  }
  try {
    const body = await request.json();
    const product = body as Product;
    if (!product || !product.id) {
      return NextResponse.json({ error: "Falta el producto o su ID" }, { status: 400 });
    }

    const repository = getCatalogRepository();
    const current = await repository.getCuratedProducts();
    const existingIdx = current.findIndex((p) => String(p.id) === String(product.id));

    if (existingIdx >= 0) {
      current[existingIdx] = { ...current[existingIdx], ...product };
    } else {
      current.push(product);
    }

    await repository.saveCuratedProducts(current);
    return NextResponse.json({ success: true, product, total: current.length });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await getAdminSession(request);
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Modo Demo (Solo Lectura): no tienes permisos para eliminar productos." },
      { status: 403 }
    );
  }
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Falta el ID del producto" }, { status: 400 });
    }

    const repository = getCatalogRepository();
    const current = await repository.getCuratedProducts();
    const updated = current.filter((p) => String(p.id) !== String(id));
    
    await repository.saveCuratedProducts(updated);

    return NextResponse.json({ success: true, id, total: updated.length });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
