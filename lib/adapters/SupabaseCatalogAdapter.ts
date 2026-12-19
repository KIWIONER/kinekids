import { CatalogRepository, Product } from "../ports/catalog.port";
import { supabase } from "@/lib/supabase";

/**
 * Adaptador de Supabase Cloud.
 * Implementa CatalogRepository interactuando directamente con la base de datos PostgreSQL en la nube.
 * Es la fuente de verdad y persistencia obligatoria para producción (Vercel).
 */
export class SupabaseCatalogAdapter implements CatalogRepository {
  async getCuratedProducts(): Promise<Product[]> {
    if (!supabase) {
      console.warn("[SupabaseAdapter] Cliente Supabase no inicializado. Faltan variables de entorno.");
      return [];
    }

    try {
      const { data, error } = await supabase.from("products").select("*");

      if (error) {
        console.error("[SupabaseAdapter] Error de consulta a Supabase:", error);
        return [];
      }

      if (data && data.length > 0) {
        // Mapeo seguro desde el esquema de la DB hacia nuestro Dominio (Product)
        return (data as Record<string, unknown>[]).map((p) => {
          const parsedPrice = p.price !== null && p.price !== undefined ? parseFloat(String(p.price)) : 0;
          const parsedWholesale =
            p.wholesale_price !== null && p.wholesale_price !== undefined
              ? parseFloat(String(p.wholesale_price))
              : undefined;
          return {
            id: String(p.id),
            title: typeof p.title === "string" && p.title ? p.title : "Producto sin título",
            category: (typeof p.category === "string" && p.category ? p.category : "accessory") as Product["category"],
            price: parsedPrice,
            description: typeof p.description === "string" ? p.description : "",
            imageUrl: typeof p.image_url === "string" ? p.image_url : "",
            ageRange: typeof p.age_range === "string" ? p.age_range : "",
            dimensions: typeof p.dimensions === "string" ? p.dimensions : "",
            wholesale_price: parsedWholesale,
            retail_price_override: p.price !== null && p.price !== undefined ? parsedPrice : undefined,
            retail_price: p.price !== null && p.price !== undefined ? parsedPrice : undefined,
          };
        }) as Product[];
      }
      
      return [];
    } catch (err) {
      console.error("[SupabaseAdapter] Excepción inesperada al cargar productos:", err);
      return [];
    }
  }

  async saveCuratedProducts(products: Product[]): Promise<void> {
    if (!supabase) {
      throw new Error("[SupabaseAdapter] No se puede guardar: Cliente Supabase no inicializado.");
    }

    try {
      // Mapeo inverso: De nuestro Dominio (Product) hacia el esquema de la base de datos
      const dbPayload = products.map(p => ({
        id: p.id,
        title: p.title,
        category: p.category,
        price: p.retail_price_override ?? p.retail_price ?? p.price,
        description: p.description,
        image_url: p.imageUrl,
        age_range: p.ageRange,
        dimensions: p.dimensions,
        wholesale_price: p.wholesale_price,
      }));

      // Realizamos un UPSERT (Update or Insert) en bloque basándonos en la Primary Key (id)
      const { error } = await supabase
        .from("products")
        .upsert(dbPayload, { onConflict: "id" });

      if (error) {
        console.error("[SupabaseAdapter] Error al realizar UPSERT en Supabase:", error);
        throw error;
      }

      console.log(`[SupabaseAdapter] ${products.length} productos sincronizados exitosamente con Supabase.`);
    } catch (error) {
      console.error("[SupabaseAdapter] Excepción al guardar catálogo en Supabase:", error);
      throw error;
    }
  }
}
