import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAdminAuthenticated(request))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  try {
    const apiKey = process.env.HERTWILL_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "No HERTWILL_API_KEY" }, { status: 500 });
    }

    const res = await fetch("https://api.hertwill.com/v1/brands", {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      next: { revalidate: 86400 }, // Cachear 24h
    });

    if (!res.ok) {
      throw new Error(`Hertwill brands status: ${res.status}`);
    }

    const json = await res.json();
    const rawBrands = (json.data || []) as { name: string; slug: string; id: string | number }[];

    // Ordenar alfabéticamente
    const brands = rawBrands
      .map((b) => ({
        name: b.name,
        slug: b.slug,
        id: b.id,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({ brands });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Error desconocido";
    console.error("Error al obtener marcas de Hertwill:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
