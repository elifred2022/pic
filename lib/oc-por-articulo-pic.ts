import type { SupabaseClient } from "@supabase/supabase-js";

export type OrigenPicOrden = "productivo" | "general";

export type OcArticuloPic = {
  ordenId: string;
  noc: string;
  proveedor: string;
};

type OrdenPicRow = {
  id: string | number;
  noc: string | number | null;
  proveedor: string | null;
  articulos: { articulo_id?: string | null }[] | null;
};

const LINEA_PIC = /^(productivo|general)-([^-]+)-(\d+)-/;

function indiceEnPedido(
  articuloId: string,
  origen: OrigenPicOrden,
  pedidoId: string
): number | null {
  const match = articuloId.trim().match(LINEA_PIC);
  if (!match) return null;
  if (match[1] !== origen || match[2] !== pedidoId) return null;
  const indice = Number(match[3]);
  return Number.isInteger(indice) ? indice : null;
}

async function cargarOrdenesDelPic(
  supabase: SupabaseClient,
  origen: OrigenPicOrden,
  pedidoId: string
): Promise<OrdenPicRow[]> {
  const prefijo = `${origen}-${pedidoId}-`;
  const filtrado = await supabase
    .from("ordenes_compra")
    .select("id, noc, proveedor, articulos")
    .filter("articulos::text", "ilike", `%${prefijo}%`);

  if (!filtrado.error) {
    return (filtrado.data as OrdenPicRow[] | null) ?? [];
  }

  const pageSize = 1000;
  const todas: OrdenPicRow[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("ordenes_compra")
      .select("id, noc, proveedor, articulos")
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    const batch = (data as OrdenPicRow[] | null) ?? [];
    todas.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return todas.filter((orden) =>
    (orden.articulos ?? []).some((item) =>
      String(item.articulo_id ?? "").includes(prefijo)
    )
  );
}

function filaOc(orden: OrdenPicRow): OcArticuloPic {
  return {
    ordenId: String(orden.id),
    noc:
      orden.noc == null || String(orden.noc).trim() === ""
        ? String(orden.id)
        : String(orden.noc),
    proveedor: orden.proveedor?.trim() || "-",
  };
}

function agregarOc(
  destino: Map<number, OcArticuloPic[]>,
  indice: number,
  orden: OrdenPicRow
) {
  const lista = destino.get(indice) ?? [];
  lista.push(filaOc(orden));
  destino.set(indice, lista);
}

/** Órdenes de compra que tomaron cada línea del PIC, según el índice del artículo. */
export async function fetchOcsPorIndicePic(
  supabase: SupabaseClient,
  origen: OrigenPicOrden,
  pedidoId: string
): Promise<Map<number, OcArticuloPic[]>> {
  const ordenes = await cargarOrdenesDelPic(supabase, origen, pedidoId);
  const porIndice = new Map<number, OcArticuloPic[]>();

  for (const orden of ordenes) {
    const vistos = new Set<number>();
    for (const item of orden.articulos ?? []) {
      const indice = indiceEnPedido(String(item.articulo_id ?? ""), origen, pedidoId);
      if (indice == null || vistos.has(indice)) continue;
      vistos.add(indice);
      agregarOc(porIndice, indice, orden);
    }
  }

  return porIndice;
}

/** Todas las órdenes de un origen, agrupadas por id de PIC y por índice de artículo. */
async function cargarOcsListaPic(
  supabase: SupabaseClient,
  origen: OrigenPicOrden
): Promise<Map<string, Map<number, OcArticuloPic[]>>> {
  const pageSize = 1000;
  const resultado = new Map<string, Map<number, OcArticuloPic[]>>();
  let from = 0;
  let filtrarEnCliente = false;

  while (true) {
    const consulta = supabase
      .from("ordenes_compra")
      .select("id, noc, proveedor, articulos")
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);

    const { data, error } = filtrarEnCliente
      ? await consulta
      : await consulta.filter("articulos::text", "ilike", `%${origen}-%`);

    if (error && !filtrarEnCliente && from === 0) {
      filtrarEnCliente = true;
      continue;
    }
    if (error) throw error;

    const batch = (data as OrdenPicRow[] | null) ?? [];
    for (const orden of batch) {
      const vistos = new Set<string>();
      for (const item of orden.articulos ?? []) {
        const id = String(item.articulo_id ?? "").trim();
        const match = id.match(LINEA_PIC);
        if (!match || match[1] !== origen) continue;
        const pedidoId = match[2];
        const indice = Number(match[3]);
        if (!Number.isInteger(indice)) continue;
        const clave = `${pedidoId}:${indice}`;
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        let porPedido = resultado.get(pedidoId);
        if (!porPedido) {
          porPedido = new Map();
          resultado.set(pedidoId, porPedido);
        }
        agregarOc(porPedido, indice, orden);
      }
    }

    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return resultado;
}

const listaPicCache = new Map<
  OrigenPicOrden,
  {
    at: number;
    promise: Promise<Map<string, Map<number, OcArticuloPic[]>>>;
  }
>();
const LISTA_PIC_TTL_MS = 45_000;

export function fetchOcsListaPic(
  supabase: SupabaseClient,
  origen: OrigenPicOrden
): Promise<Map<string, Map<number, OcArticuloPic[]>>> {
  const ahora = Date.now();
  const guardada = listaPicCache.get(origen);
  if (guardada && ahora - guardada.at < LISTA_PIC_TTL_MS) {
    return guardada.promise;
  }

  const promise = cargarOcsListaPic(supabase, origen).catch((err) => {
    listaPicCache.delete(origen);
    throw err;
  });
  listaPicCache.set(origen, { at: ahora, promise });
  return promise;
}
