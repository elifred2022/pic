import type { SupabaseClient } from "@supabase/supabase-js";

export const PEDIDOS_VISIBLES_INICIAL = 40;

/** Columnas de la grilla. `comparativa_prov` se pide al abrir el pedido. */
const COLUMNAS_LISTA_PIC = [
  "id",
  "uuid",
  "created_at",
  "updated_at",
  "necesidad",
  "categoria",
  "solicita",
  "nota_solicitante",
  "sector",
  "cc",
  "cant",
  "cant_exist",
  "articulo",
  "descripcion",
  "articulos",
  "notas",
  "controlado",
  "superviso",
  "estado",
  "historico_estado",
  "aprueba",
  "notas_aprobador",
  "nota_aprobador",
  "oc",
  "proveedor_selec",
  "usd",
  "eur",
  "tc",
  "ars",
  "porcent",
  "ars_desc",
  "total_simp",
  "fecha_conf",
  "fecha_prom",
  "fecha_ent",
  "rto",
  "fac",
  "mod_pago",
  "proceso",
  "prov_uno",
  "cost_prov_uno",
  "subt_prov1",
  "prov_dos",
  "cost_prov_dos",
  "subt_prov2",
  "prov_tres",
  "cost_prov_tres",
  "subt_prov3",
  "notas_comprador",
  "comprador",
].join(", ");

const COLUMNAS_LISTA_PRODUCTIVOS = [
  "id",
  "uuid",
  "created_at",
  "updated_at",
  "necesidad",
  "categoria",
  "solicita",
  "nota_solicitante",
  "sector",
  "estado",
  "observ",
  "aprueba",
  "notas_aprobador",
  "nota_aprobador",
  "numero_oc",
  "proveedor_seleccionado",
  "articulos",
  "historico_estado",
  "comprador",
  "nota_comprador",
  "documento_path",
  "fecha_conf",
  "fecha_prom",
  "fecha_ent",
  "rto",
  "fac",
  "usd",
  "eur",
  "ars",
  "controlado",
  "supervisor",
].join(", ");

type TablaPedidos = "pic" | "pedidos_productivos";

function columnaInexistente(message: string | undefined): string | null {
  const match = message?.match(/column (?:[\w"]+\.)?"?([a-zA-Z_][\w]*)"? does not exist/i);
  return match?.[1] ?? null;
}

async function fetchListaTabla<T>(
  supabase: SupabaseClient,
  tabla: TablaPedidos,
  columnasIniciales: string,
  uuid?: string
): Promise<T[]> {
  const pageSize = 1000;
  let columnas = columnasIniciales;
  const all: T[] = [];
  let from = 0;

  while (true) {
    const base = supabase
      .from(tabla)
      .select(columnas)
      .order("created_at", { ascending: false });
    const filtrada = uuid ? base.eq("uuid", uuid) : base;
    const { data, error } = await filtrada.range(from, from + pageSize - 1);

    if (error?.code === "42703") {
      const col = columnaInexistente(error.message);
      const partes = columnas.split(", ").filter(Boolean);
      if (col && partes.includes(col) && partes.length > 1) {
        console.warn(`La lista omite la columna inexistente ${tabla}.${col}`);
        columnas = partes.filter((c) => c !== col).join(", ");
        from = 0;
        all.length = 0;
        continue;
      }
    }

    if (error) throw error;

    const batch = (data ?? []) as T[];
    all.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return all;
}

export function cargarListaPic<T>(supabase: SupabaseClient, uuid?: string): Promise<T[]> {
  return fetchListaTabla<T>(supabase, "pic", COLUMNAS_LISTA_PIC, uuid);
}

export function cargarListaProductivos<T>(
  supabase: SupabaseClient,
  uuid?: string
): Promise<T[]> {
  return fetchListaTabla<T>(supabase, "pedidos_productivos", COLUMNAS_LISTA_PRODUCTIVOS, uuid);
}

/** Trae `comparativa_prov` de un pedido si la lista no lo cargó. */
export async function conComparativaProv<T extends { id: string }>(
  supabase: SupabaseClient,
  tabla: TablaPedidos,
  pedido: T
): Promise<T> {
  if ("comparativa_prov" in pedido) return pedido;

  const { data, error } = await supabase
    .from(tabla)
    .select("comparativa_prov")
    .eq("id", pedido.id)
    .maybeSingle();

  if (error) {
    console.error("No se pudo cargar la comparativa del pedido:", error);
    return pedido;
  }

  return { ...pedido, comparativa_prov: data?.comparativa_prov ?? null };
}
