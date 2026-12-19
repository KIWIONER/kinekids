import { NextResponse } from "next/server";
import { getHertwillProducts, getCuratedProducts } from "@/lib/hertwill";
import { isAdminAuthenticated } from "@/lib/auth";

export const dynamic = "force-dynamic";

function sanitizePublicProduct(p: Product): Product {
  const { wholesale_price: _wp, markup_multiplier: _mm, variants, ...rest } = p;
  return {
    ...rest,
    ...(variants
      ? {
          variants: variants.map(({ wholesale_price: _vw, ...vRest }) => vRest),
        }
      : {}),
  };
}

export interface Product {
  id: string;
  title: string;
  category: "set" | "module" | "accessory";
  price: number;           // Precio mayorista (coste Hertwill)
  description: string;
  imageUrl: string;
  ageRange: string;
  dimensions: string;
  brand?: string;
  brand_name?: string;
  brand_slug?: string;
  // Campos de pricing (presentes en el catálogo del admin, opcionales en curados)
  wholesale_price?: number;      // = price (coste del proveedor)
  markup_multiplier?: number;    // Multiplicador aplicado según peldaño
  retail_price?: number;         // PVP calculado y redondeado (precio que ve el cliente)
  retail_price_override?: number;// PVP fijado manualmente por el admin
  shipping_cost?: number;        // Coste de envío de la marca a España
  stock_status?: "instock" | "outofstock" | string;
  stock?: number | null;
  variants?: {
    id: string;
    title: string;
    variantName: string;
    price: number;
    imageUrl: string;
    wholesale_price?: number;
    shipping_cost?: number;
  }[];
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const pageStr = searchParams.get("page");
    const limitStr = searchParams.get("limit");

    // Si tiene parámetros de paginación o filtros, es del Admin Panel solicitando el catálogo bruto
    if (pageStr || limitStr || searchParams.has("brand") || searchParams.has("category") || searchParams.has("escalera")) {
      if (!(await isAdminAuthenticated(request))) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
      }
      const page = parseInt(pageStr || "1", 10);
      const limit = parseInt(limitStr || "20", 10);
      const brand = searchParams.get("brand") || undefined;
      let category = searchParams.get("category") || undefined;
      let escalera = searchParams.get("escalera") || undefined; // 'set' | 'module' | 'accessory'
      
      // Si la categoría seleccionada es de la Escalera de Valor de KineKids, redirigirla al filtro de escalera
      if (category === "set" || category === "module" || category === "accessory") {
        escalera = category;
        category = undefined;
      }
      
      const start = (page - 1) * limit;
      const end = start + limit;

      // 1. Filtrado y paginación por Escalera de Valor (Server-Side, soporta multi-selección separada por comas)
      if (escalera) {
        const allowedEscalera = new Set(
          escalera
            .split(",")
            .map((s) => s.trim().toLowerCase())
            .filter((s) => s === "set" || s === "module" || s === "accessory")
        );

        // Escanear en lotes pequeños para evitar ráfagas 429 contra la API de Hertwill
        const MAX_PAGES = 8;
        const BATCH_SIZE = 4;
        const results = [];
        for (let startPage = 1; startPage <= MAX_PAGES; startPage += BATCH_SIZE) {
          const batchPages = Array.from(
            { length: Math.min(BATCH_SIZE, MAX_PAGES - startPage + 1) },
            (_, i) => startPage + i
          );
          const batchResults = await Promise.all(
            batchPages.map((p) => getHertwillProducts(p, 50, brand, category))
          );
          results.push(...batchResults);
        }

        let allProducts: Product[] = [];
        results.forEach((res) => {
          if (res && Array.isArray(res.products)) {
            allProducts.push(...res.products);
          }
        });

        // Deduplicar
        const seen = new Set<string>();
        allProducts = allProducts.filter((p) => {
          if (seen.has(p.id)) return false;
          seen.add(p.id);
          return true;
        });

        const totalScanned = allProducts.length;
        const missingPricesCount = allProducts.filter(
          (p) => (p.wholesale_price ?? p.price ?? 0) <= 0
        ).length;

        // Filtrar según el coste de proveedor (soporta 1 o varias categorías seleccionadas)
        if (allowedEscalera.size > 0) {
          allProducts = allProducts.filter((p) => {
            const wholesalePrice = p.wholesale_price ?? p.price ?? 0;
            let cat: "set" | "module" | "accessory" = "accessory";
            if (wholesalePrice > 80) {
              cat = "set";
            } else if (wholesalePrice >= 20) {
              cat = "module";
            }
            return allowedEscalera.has(cat);
          });
        }

        const total = allProducts.length;
        const pageCount = Math.ceil(total / limit) || 1;
        const startIndex = (page - 1) * limit;
        const slicedProducts = allProducts.slice(startIndex, startIndex + limit);

        return NextResponse.json({
          products: slicedProducts,
          pagination: {
            page,
            per_page: limit,
            total,
            page_count: pageCount,
          },
          facets: results[0]?.facets || [],
          meta: {
            totalScanned,
            missingPricesCount,
            allPricesMissing: totalScanned > 0 && missingPricesCount === totalScanned,
          },
        });
      }

      // 2. Optimización para la Página 1: pre-cargamos sets reales en paralelo de la Pág 4 y los ponemos al principio
      if (page === 1 && !brand && !category) {
        const [res1, res4] = await Promise.all([
          getHertwillProducts(1, 50),
          getHertwillProducts(4, 50)
        ]);

        const sets = res4.products.filter(p => (p.wholesale_price ?? p.price ?? 0) > 80);
        const combined = [...sets, ...res1.products];

        const seen = new Set<string>();
        const deduplicated = combined.filter((p) => {
          if (seen.has(p.id)) return false;
          seen.add(p.id);
          return true;
        });

        const sliced = deduplicated.slice(0, limit);

        return NextResponse.json({
          products: sliced,
          pagination: {
            page: 1,
            per_page: limit,
            total: res1.pagination.total,
            page_count: Math.ceil(res1.pagination.total / limit)
          },
          facets: res1.facets
        });
      }

      // 3. Mapeo matemático general a bloques de 50 de la API de Hertwill
      const pageA = Math.floor(start / 50) + 1;
      const pageB = Math.floor((end - 1) / 50) + 1;

      if (pageA === pageB) {
        const resA = await getHertwillProducts(pageA, 50, brand, category);
        const startIdx = start % 50;
        const sliced = resA.products.slice(startIdx, startIdx + limit);
        
        return NextResponse.json({
          products: sliced,
          pagination: {
            page,
            per_page: limit,
            total: resA.pagination.total,
            page_count: Math.ceil(resA.pagination.total / limit)
          },
          facets: resA.facets
        });
      } else {
        const [resA, resB] = await Promise.all([
          getHertwillProducts(pageA, 50, brand, category),
          getHertwillProducts(pageB, 50, brand, category)
        ]);

        const combined = [...resA.products, ...resB.products];
        const startIdx = start % 50;
        const sliced = combined.slice(startIdx, startIdx + limit);

        return NextResponse.json({
          products: sliced,
          pagination: {
            page,
            per_page: limit,
            total: resA.pagination.total,
            page_count: Math.ceil(resA.pagination.total / limit)
          },
          facets: resA.facets
        });
      }
    }

    // Si no tiene parámetros, es una consulta de la tienda para el catálogo curado
    let curated = await getCuratedProducts();

    // Fallback en vivo a la API de Hertwill si Supabase no tiene datos
    if (!curated || curated.length === 0) {
      const [res1, res2, res3, res4] = await Promise.all([
        getHertwillProducts(1, 50),
        getHertwillProducts(2, 50),
        getHertwillProducts(3, 50),
        getHertwillProducts(4, 50),
      ]);
      curated = [...res1.products, ...res2.products, ...res3.products, ...res4.products];
    }

    const { translateDescription } = await import("@/lib/translator");
    const translatedCurated = await Promise.all(
      curated.map(async (p) => {
        const desc = await translateDescription(p.id, p.description || "");
        return { ...p, description: desc };
      })
    );
    const { groupCuratedProducts } = await import("@/lib/variants");
    const grouped = groupCuratedProducts(translatedCurated).map(sanitizePublicProduct);
    return NextResponse.json(grouped);
  } catch (error) {
    console.error("Error en GET /api/products:", error);
    return NextResponse.json({ error: "No se pudieron cargar los productos." }, { status: 500 });
  }
}
