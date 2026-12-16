import type { SupabaseClient } from "@supabase/supabase-js";

export const PEDIDOS_VISIBLES_INICIAL = 40;

/**
 * Columnas de la grilla. `comparativa_prov` se pide al abrir el pedido.
 * Cantidad, centro de costo y proveedores viven dentro de `articulos`:
 * pedirlas como columnas dispara un error por cada una y la lista no arranca.
 */
const COLUMNAS_LISTA_PIC = [
  "id",
  "uuid",
  "created_at",
  "necesidad",
  "categoria",
  "solicita",
  "nota_solicitante",
  "sector",
  "articulos",
  "notas",
  "controlado",
  "superviso",
  "estado",
  "historico_estado",
  "aprueba",
  "notas_aprobador",
  "oc",
  "proveedor_selec",
  "usd",
  "eur",
  "ars",
  "fecha_conf",
  "fecha_prom",
  "fecha_ent",
  "rto",
  "fac",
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

const LOTE_INICIAL = 150;
const LOTE_SIGUIENTE = 1000;
const columnasResueltas = new Map<TablaPedidos, string>();

function columnaInexistente(message: string | undefined): string | null {
  const match = message?.match(/column (?:[\w"]+\.)?"?([a-zA-Z_][\w]*)"? does not exist/i);
  return match?.[1] ?? null;
}

async function fetchListaTabla<T>(
  supabase: SupabaseClient,
  tabla: TablaPedidos,
  columnasIniciales: string,
  uuid?: string,
  onLote?: (rows: T[]) => void,
): Promise<T[]> {
  let columnas = columnasResueltas.get(tabla) ?? columnasIniciales;
  const all: T[] = [];
  let from = 0;
  let pageSize = LOTE_INICIAL;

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
        columnasResueltas.set(tabla, columnas);
        from = 0;
        pageSize = LOTE_INICIAL;
        all.length = 0;
        continue;
      }
    }

    if (error) throw error;

    columnasResueltas.set(tabla, columnas);
    const batch = (data ?? []) as T[];
    all.push(...batch);
    onLote?.(all.slice());
    if (batch.length < pageSize) break;
    from += pageSize;
    pageSize = LOTE_SIGUIENTE;
  }

  return all;
}

export function cargarListaPic<T>(
  supabase: SupabaseClient,
  uuid?: string,
  onLote?: (rows: T[]) => void,
): Promise<T[]> {
  return fetchListaTabla<T>(supabase, "pic", COLUMNAS_LISTA_PIC, uuid, onLote);
}

export function cargarListaProductivos<T>(
  supabase: SupabaseClient,
  uuid?: string,
  onLote?: (rows: T[]) => void,
): Promise<T[]> {
  return fetchListaTabla<T>(
    supabase,
    "pedidos_productivos",
    COLUMNAS_LISTA_PRODUCTIVOS,
    uuid,
    onLote,
  );
}

/** Datos de artículos en tandas, para no armar una URL enorme con todos los códigos. */
export async function traerArticulosPorCodint(
  supabase: SupabaseClient,
  codints: Array<string | null | undefined>,
): Promise<Map<string, { codprovsug?: string | null; presentacion?: string | null }>> {
  const unicos = [
    ...new Set(
      codints.filter((codigo): codigo is string => typeof codigo === "string" && codigo.trim() !== ""),
    ),
  ];
  const mapa = new Map<string, { codprovsug?: string | null; presentacion?: string | null }>();
  const tamano = 120;

  for (let i = 0; i < unicos.length; i += tamano) {
    const slice = unicos.slice(i, i + tamano);
    const { data, error } = await supabase
      .from("articulos")
      .select("codint, codprovsug, presentacion")
      .in("codint", slice);
    if (error) {
      console.error("Error cargando datos de artículos:", error);
      continue;
    }
    for (const row of data ?? []) {
      if (!row.codint) continue;
      mapa.set(row.codint, {
        codprovsug: row.codprovsug,
        presentacion: row.presentacion,
      });
    }
  }

  return mapa;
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
