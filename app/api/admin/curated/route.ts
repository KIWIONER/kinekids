import { z } from "zod";
import { NextResponse } from "next/server";
import { getCatalogRepository } from "@/lib/adapters";
import { Product } from "@/lib/ports/catalog.port";
import { getAdminSession, isAdminAuthenticated } from "@/lib/auth";

const curatedProductSchema = z
  .object({
    id: z.union([z.string().min(1).max(100), z.number()]).transform(String),
    title: z.string().min(1).max(300),
    category: z.enum(["set", "module", "accessory"]).optional(),
    price: z.number().finite().nonnegative().optional(),
    description: z.string().max(10000).optional(),
    imageUrl: z.string().max(2000).optional(),
    ageRange: z.string().max(200).optional(),
    dimensions: z.string().max(300).optional(),
    brand: z.string().max(200).optional(),
    brand_name: z.string().max(200).optional(),
    brand_slug: z.string().max(200).optional(),
    wholesale_price: z.number().finite().nonnegative().optional(),
    markup_multiplier: z.number().finite().positive().optional(),
    retail_price: z.number().finite().nonnegative().optional(),
    retail_price_override: z.number().finite().nonnegative().optional(),
    shipping_cost: z.number().finite().nonnegative().optional(),
    stock_status: z.string().max(50).optional(),
    stock: z.number().int().nonnegative().nullable().optional(),
  })
  .strict();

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
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  }

  const parsedProduct = curatedProductSchema.safeParse(rawBody);
  if (!parsedProduct.success) {
    return NextResponse.json(
      { error: "Payload de producto inválido o con campos no permitidos." },
      { status: 400 }
    );
  }

  try {
    const product = parsedProduct.data as Product;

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
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Error desconocido";
    return NextResponse.json({ error: message }, { status: 500 });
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
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Error desconocido";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
