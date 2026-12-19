import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getCatalogRepository, hasSupabaseConfig, isReadOnlyRuntime } from "@/lib/adapters";
import { Product } from "@/app/api/products/route";
import { getAdminSession, isAdminAuthenticated } from "@/lib/auth";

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

  try {
    const product = await request.json();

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
  } catch (error: any) {
    console.error("Error al sincronizar producto:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Error al sincronizar el producto.",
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
      updateLocalJsonCatalog({ id } as any, true);
    }

    return NextResponse.json({
      success: true,
      message: "Producto eliminado con éxito.",
    });
  } catch (error: any) {
    console.error("Error al eliminar producto:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Error al eliminar el producto.",
      },
      { status: 500 }
    );
  }
}
