import { z } from "zod";
import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getCatalogRepository, hasSupabaseConfig, isReadOnlyRuntime } from "@/lib/adapters";
import { Product } from "@/app/api/products/route";
import { getAdminSession, isAdminAuthenticated } from "@/lib/auth";

const syncProductSchema = z
  .object({
    id: z.union([z.string().min(1).max(100), z.number()]).transform(String),
    title: z.string().min(1).max(300),
    category: z.enum(["set", "module", "accessory"]).optional(),
    price: z.number().finite().nonnegative(),
    description: z.string().max(10000).optional(),
    imageUrl: z.string().max(2000).optional(),
    ageRange: z.string().max(200).optional(),
    dimensions: z.string().max(300).optional(),
    brand: z.string().max(200).optional(),
    brand_name: z.string().max(200).optional(),
    brand_slug: z.string().max(200).optional(),
    wholesale_price: z.number().finite().nonnegative().optional(),
    markup_multiplier: z.number().finite().positive().nullable().optional(),
    retail_price: z.number().finite().nonnegative().optional(),
    retail_price_override: z.number().finite().nonnegative().optional(),
    shipping_cost: z.number().finite().nonnegative().optional(),
    stock_status: z.string().max(50).optional(),
    stock: z.number().int().nonnegative().nullable().optional(),
  })
  .strict();

export const dynamic = "force-dynamic";

const catalogPath = path.join(process.cwd(), "data", "curated_catalog.json");

function canWriteLocalCatalog(): boolean {
  return process.env.VERCEL !== "1" && process.env.NODE_ENV !== "production";
}

function updateLocalJsonCatalog(product: Product, isDelete: boolean = false) {
  if (!canWriteLocalCatalog()) return;
  try {
    let list: Product[] = [];
    if (fs.existsSync(catalogPath)) {
      list = JSON.parse(fs.readFileSync(catalogPath, "utf-8"));
    }

    if (isDelete) {
      list = list.filter((p) => String(p.id) !== String(product.id));
    } else {
      const idx = list.findIndex((p) => String(p.id) === String(product.id));
      if (idx >= 0) {
        const existingWholesale = list[idx].wholesale_price;
        const finalWholesale = product.wholesale_price || existingWholesale || product.price;
        list[idx] = {
          ...list[idx],
          ...product,
          wholesale_price: finalWholesale,
        };
      } else {
        list.push(product);
      }
    }

    const dir = path.dirname(catalogPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(catalogPath, JSON.stringify(list, null, 2), "utf-8");
  } catch (e) {
    console.error("Error al actualizar data/curated_catalog.json:", e);
  }
}

export async function GET(request: Request) {
  if (!(await isAdminAuthenticated(request))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  return NextResponse.json({ status: "ok" });
}

export async function POST(request: Request) {
  const session = await getAdminSession(request);
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Modo Demo (Solo Lectura): no tienes permisos para sincronizar o editar." },
      { status: 403 }
    );
  }
  if (isReadOnlyRuntime() && !hasSupabaseConfig()) {
    return NextResponse.json(
      {
        success: false,
        error: "Persistencia no disponible: Supabase es obligatorio en Vercel/producción.",
      },
      { status: 500 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  }

  const parsedProduct = syncProductSchema.safeParse(rawBody);
  if (!parsedProduct.success) {
    return NextResponse.json(
      { error: "Payload de sincronización inválido o con campos no permitidos." },
      { status: 400 }
    );
  }

  try {
    const product = parsedProduct.data as Product;

    const retailPrice: number =
      product.retail_price_override ??
      product.retail_price ??
      product.price;

    const wholesalePrice: number = product.wholesale_price ?? product.price;

    const updatedProduct: Product = {
      ...product,
      retail_price_override: retailPrice,
      retail_price: retailPrice,
      wholesale_price: wholesalePrice,
      price: retailPrice,
    };

    // 1. Persistir mediante CatalogRepository (Supabase obligatorio en Vercel/producción)
    const repository = getCatalogRepository();
    const current = await repository.getCuratedProducts();
    const existingIdx = current.findIndex((p) => String(p.id) === String(updatedProduct.id));
    if (existingIdx >= 0) {
      const existingWholesale = current[existingIdx].wholesale_price;
      current[existingIdx] = {
        ...current[existingIdx],
        ...updatedProduct,
        wholesale_price: updatedProduct.wholesale_price || existingWholesale || updatedProduct.price,
      };
    } else {
      current.push(updatedProduct);
    }
    await repository.saveCuratedProducts(current);

    // 2. Volcado opcional a JSON únicamente en desarrollo local
    if (canWriteLocalCatalog()) {
      updateLocalJsonCatalog(updatedProduct, false);
    }

    return NextResponse.json({
      success: true,
      message: "Producto sincronizado con éxito.",
      wholesale_price: wholesalePrice,
      retail_price: retailPrice,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Error al sincronizar el producto.";
    console.error("Error al sincronizar producto:", error);
    return NextResponse.json(
      {
        success: false,
        error: message,
      },
      { status: 500 }
    );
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
  if (isReadOnlyRuntime() && !hasSupabaseConfig()) {
    return NextResponse.json(
      {
        success: false,
        error: "Persistencia no disponible: Supabase es obligatorio en Vercel/producción.",
      },
      { status: 500 }
    );
  }

  try {
    let id: string | null = null;
    try {
      const { searchParams } = new URL(request.url);
      id = searchParams.get("id");
    } catch (_) {}

    if (!id) {
      return NextResponse.json({ success: true, message: "Operación completada." });
    }

    // 1. Eliminar mediante CatalogRepository (Supabase obligatorio en Vercel/producción)
    const repository = getCatalogRepository();
    const current = await repository.getCuratedProducts();
    const updated = current.filter((p) => String(p.id) !== String(id));
    await repository.saveCuratedProducts(updated);

    // 2. Volcado opcional a JSON únicamente en desarrollo local
    if (canWriteLocalCatalog()) {
      updateLocalJsonCatalog({ id } as Product, true);
    }

    return NextResponse.json({
      success: true,
      message: "Producto eliminado con éxito.",
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Error al eliminar el producto.";
    console.error("Error al eliminar producto:", error);
    return NextResponse.json(
      {
        success: false,
        error: message,
      },
      { status: 500 }
    );
  }
}
