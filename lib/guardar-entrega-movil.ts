import type { SupabaseClient } from "@supabase/supabase-js";
import {
  appendRtToArray,
  buildFacturasUpdatePayload,
  getFacturaStoragePathUnique,
  getSupabaseErrorMessage,
  parseFacturasFromOrden,
  uploadFacturaRaw,
} from "@/lib/fact-compras-storage";
import { appendHistoricoEstado } from "@/lib/historico-estado-pedidos-productivos";
import { getCantidadesEntregaArticulo } from "@/lib/ordenes-compra-entregas";
import { parsePicFromArticuloId } from "@/lib/pic-links";
import { fetchCurrentUserNombre } from "@/lib/user-rol";

export type ArticuloEntregaMovil = {
  articulo_id: string;
  articulo_nombre: string;
  codint: string;
  cantidad: number;
};

export type OrdenEntregaMovil = {
  id: number;
  noc: string;
  proveedor: string;
  estado: string;
  articulos: ArticuloEntregaMovil[];
  entregas: unknown;
  devoluciones: unknown;
};

type RegistroEntrega = {
  fc: number | null;
  rt: number | null;
  fecha_entrega: string | null;
  fact_path: string;
  items: { articulo_id: string; cantidad_entregada: number }[];
  anulado?: boolean;
  fecha_anulacion?: string | null;
  observacion_anulacion?: string | null;
};

export function devueltasDeArticulo(devoluciones: unknown, articuloId: string): number {
  if (!Array.isArray(devoluciones)) return 0;
  const id = articuloId.trim();
  if (!id) return 0;
  let sum = 0;
  for (const raw of devoluciones) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const record = raw as Record<string, unknown>;
    if (record.anulado === true) continue;
    const items = Array.isArray(record.items) ? record.items : [];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      if (String(row.articulo_id ?? "").trim() !== id) continue;
      const cant = Number(row.cantidad_devuelta ?? row.devueltas ?? 0);
      if (Number.isFinite(cant) && cant > 0) sum += cant;
    }
  }
  return sum;
}

export function pendienteArticulo(
  orden: Pick<OrdenEntregaMovil, "articulos" | "entregas" | "devoluciones">,
  articulo: ArticuloEntregaMovil,
  index: number
): { entregadas: number; pendiente: number } {
  const { entregadas } = getCantidadesEntregaArticulo(
    orden.entregas,
    articulo.articulo_id,
    index,
    articulo.cantidad
  );
  const netas = Math.max(0, entregadas - devueltasDeArticulo(orden.devoluciones, articulo.articulo_id));
  return {
    entregadas: netas,
    pendiente: Math.max(0, articulo.cantidad - netas),
  };
}

export function normalizarOrdenEntrega(row: Record<string, unknown>): OrdenEntregaMovil | null {
  const id = Number(row.id);
  if (!Number.isFinite(id)) return null;
  const articulosRaw = Array.isArray(row.articulos) ? row.articulos : [];
  const articulos: ArticuloEntregaMovil[] = articulosRaw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const art = item as Record<string, unknown>;
      const articuloId = String(art.articulo_id ?? "").trim();
      const nombre = String(art.articulo_nombre ?? "").trim();
      if (!articuloId && !nombre) return null;
      return {
        articulo_id: articuloId,
        articulo_nombre: nombre || "Sin nombre",
        codint: String(art.codint ?? "").trim(),
        cantidad: Number(art.cantidad) || 0,
      };
    })
    .filter((item): item is ArticuloEntregaMovil => item !== null);

  return {
    id,
    noc: String(row.noc ?? "").trim(),
    proveedor: String(row.proveedor ?? "").trim(),
    estado: String(row.estado ?? "").trim(),
    articulos,
    entregas: row.entregas,
    devoluciones: row.devoluciones,
  };
}

function esRegistroEntrega(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return Array.isArray(record.items) || ("fact_path" in record && !("entregadas" in record));
}

function entregasPrevias(
  entregas: unknown,
  articulos: ArticuloEntregaMovil[]
): RegistroEntrega[] {
  if (!Array.isArray(entregas) || entregas.length === 0) return [];
  if (esRegistroEntrega(entregas[0])) {
    return entregas.filter(
      (item): item is RegistroEntrega => !!item && typeof item === "object"
    );
  }

  const items = articulos
    .map((art, index) => {
      const { entregadas } = getCantidadesEntregaArticulo(
        entregas,
        art.articulo_id,
        index,
        art.cantidad
      );
      if (entregadas <= 0 || !art.articulo_id) return null;
      return { articulo_id: art.articulo_id, cantidad_entregada: entregadas };
    })
    .filter((item): item is { articulo_id: string; cantidad_entregada: number } => item !== null);

  if (items.length === 0) return [];
  return [
    {
      fc: null,
      rt: null,
      fecha_entrega: null,
      fact_path: "",
      items,
      anulado: false,
    },
  ];
}

function extensionArchivo(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase() || "";
  if (fromName === "jpeg" || fromName === "jpg") return "jpg";
  if (fromName === "png") return "png";
  if (file.type === "image/png") return "png";
  return "jpg";
}

function estadoOrden(
  articulos: ArticuloEntregaMovil[],
  entregas: unknown,
  devoluciones: unknown
): "pendiente" | "entrego_parcial" | "cumplida" {
  if (articulos.length === 0) return "pendiente";
  let entregadas = 0;
  let pendientes = 0;
  articulos.forEach((art, index) => {
    const linea = pendienteArticulo({ articulos, entregas, devoluciones }, art, index);
    entregadas += linea.entregadas;
    pendientes += linea.pendiente;
  });
  if (entregadas <= 0) return "pendiente";
  if (pendientes <= 0) return "cumplida";
  return "entrego_parcial";
}

function normalizarEstadoPic(estado: string): string {
  const valor = estado.trim().toLowerCase();
  if (
    valor === "entrego_parcial" ||
    valor === "entregó_parcial" ||
    valor === "entregó parcial" ||
    valor === "entrego parcial"
  ) {
    return "entrego parcial";
  }
  if (valor === "cumplida" || valor === "cumplido") return "cumplido";
  return estado.trim();
}

async function sincronizarPics(
  supabase: SupabaseClient,
  ordenId: number,
  articulos: ArticuloEntregaMovil[],
  entregas: unknown,
  devoluciones: unknown,
  nombreUsuario: string | null
) {
  const pics = new Map<string, { tipo: "productivo" | "general"; pedidoId: string }>();
  for (const art of articulos) {
    const parsed = parsePicFromArticuloId(art.articulo_id);
    if ((parsed.tipo !== "productivo" && parsed.tipo !== "general") || !parsed.pedidoId) {
      continue;
    }
    pics.set(`${parsed.tipo}:${parsed.pedidoId}`, {
      tipo: parsed.tipo,
      pedidoId: parsed.pedidoId,
    });
  }
  if (pics.size === 0) return;

  const acumulado = new Map<string, { cantidad: number; entregadas: number }>();
  const sumar = (
    arts: ArticuloEntregaMovil[],
    entregasOrden: unknown,
    devolucionesOrden: unknown
  ) => {
    arts.forEach((art, index) => {
      const parsed = parsePicFromArticuloId(art.articulo_id);
      if ((parsed.tipo !== "productivo" && parsed.tipo !== "general") || !parsed.pedidoId) {
        return;
      }
      const picKey = `${parsed.tipo}:${parsed.pedidoId}`;
      if (!pics.has(picKey)) return;
      const linea = pendienteArticulo(
        { articulos: arts, entregas: entregasOrden, devoluciones: devolucionesOrden },
        art,
        index
      );
      const key = `${picKey}:${index}:${art.articulo_id}`;
      const prev = acumulado.get(key);
      if (!prev) {
        acumulado.set(key, { cantidad: art.cantidad, entregadas: linea.entregadas });
        return;
      }
      prev.cantidad += art.cantidad;
      prev.entregadas += linea.entregadas;
    });
  };

  sumar(articulos, entregas, devoluciones);

  const pageSize = 200;
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("ordenes_compra")
      .select("id, articulos, entregas, devoluciones")
      .neq("id", ordenId)
      .neq("estado", "anulado")
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    const batch = data ?? [];
    for (const row of batch) {
      const otra = normalizarOrdenEntrega(row as Record<string, unknown>);
      if (!otra) continue;
      sumar(otra.articulos, otra.entregas, otra.devoluciones);
    }
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  const productivos = [...pics.values()]
    .filter((pic) => pic.tipo === "productivo")
    .map((pic) => pic.pedidoId);
  const generales = [...pics.values()]
    .filter((pic) => pic.tipo === "general")
    .map((pic) => pic.pedidoId);

  const vacio = Promise.resolve({
    data: [] as { id: string | number; estado?: string | null; historico_estado?: unknown }[],
    error: null,
  });
  const [prodRes, genRes] = await Promise.all([
    productivos.length
      ? supabase
          .from("pedidos_productivos")
          .select("id, estado, historico_estado")
          .in("id", productivos)
      : vacio,
    generales.length
      ? supabase.from("pic").select("id, estado, historico_estado").in("id", generales)
      : vacio,
  ]);
  if (prodRes.error) throw prodRes.error;
  if (genRes.error) throw genRes.error;

  const actual = new Map<string, { estado: string; historico_estado: unknown }>();
  for (const row of prodRes.data ?? []) {
    actual.set(`productivo:${String(row.id)}`, {
      estado: String(row.estado ?? ""),
      historico_estado: row.historico_estado,
    });
  }
  for (const row of genRes.data ?? []) {
    actual.set(`general:${String(row.id)}`, {
      estado: String(row.estado ?? ""),
      historico_estado: row.historico_estado,
    });
  }

  await Promise.all(
    [...pics.entries()].map(async ([picKey, pic]) => {
      const row = actual.get(picKey);
      if (!row) return;
      let totalEntregadas = 0;
      let totalPendientes = 0;
      for (const [lineaKey, val] of acumulado) {
        if (!lineaKey.startsWith(`${picKey}:`)) continue;
        totalEntregadas += val.entregadas;
        totalPendientes += Math.max(0, val.cantidad - val.entregadas);
      }
      const calculado =
        totalEntregadas <= 0
          ? null
          : totalPendientes <= 0
            ? "cumplido"
            : "entrego parcial";
      const estadoActualNorm = normalizarEstadoPic(row.estado);
      if (!calculado || estadoActualNorm === calculado) return;
      const historicoNuevo = appendHistoricoEstado(
        row.historico_estado,
        row.estado,
        calculado,
        nombreUsuario
      );
      const payload: Record<string, unknown> = { estado: calculado };
      if (historicoNuevo) payload.historico_estado = historicoNuevo;
      const tabla = pic.tipo === "productivo" ? "pedidos_productivos" : "pic";
      const { error } = await supabase.from(tabla).update(payload).eq("id", pic.pedidoId);
      if (error) throw error;
    })
  );
}

export type GuardarEntregaMovilInput = {
  ordenId: number;
  factura: string;
  remito: string;
  fecha: string;
  archivos: File[];
  cantidades: { articulo_id: string; cantidad: number }[];
};

export async function guardarEntregaMovil(
  supabase: SupabaseClient,
  input: GuardarEntregaMovilInput
): Promise<{ ok: true; aviso?: string } | { ok: false; error: string }> {
  const fcTrim = input.factura.trim();
  const rtTrim = input.remito.trim();
  const fecha = input.fecha.trim();

  let fcNumero: number | null = null;
  if (fcTrim) {
    fcNumero = parseInt(fcTrim, 10);
    if (!Number.isFinite(fcNumero)) {
      return { ok: false, error: "La factura debe ser un número." };
    }
  }
  let rtNumero: number | null = null;
  if (rtTrim) {
    rtNumero = parseInt(rtTrim, 10);
    if (!Number.isFinite(rtNumero)) {
      return { ok: false, error: "El remito debe ser un número." };
    }
  }
  if (fcNumero === null && rtNumero === null) {
    return { ok: false, error: "Cargá el número de factura o el de remito." };
  }
  if (!fecha) return { ok: false, error: "Elegí la fecha de entrega." };
  if (input.archivos.length === 0) {
    return { ok: false, error: "Tomá al menos una foto del documento." };
  }
  if (input.archivos.length > 3) {
    return { ok: false, error: "Podés adjuntar hasta 3 fotos." };
  }

  for (const archivo of input.archivos) {
    const ext = extensionArchivo(archivo);
    if (!/^(jpg|png)$/.test(ext)) {
      return { ok: false, error: "Cada foto tiene que ser JPG o PNG." };
    }
  }

  const items = input.cantidades.filter((item) => item.cantidad > 0 && item.articulo_id);
  if (items.length === 0) {
    return { ok: false, error: "Indicá al menos una cantidad entregada." };
  }

  const { data: ordenDb, error: fetchError } = await supabase
    .from("ordenes_compra")
    .select("id, noc, proveedor, estado, fc, fact_path, rt, articulos, entregas, devoluciones")
    .eq("id", input.ordenId)
    .single();

  if (fetchError || !ordenDb) {
    return {
      ok: false,
      error: `No se pudo leer la orden: ${getSupabaseErrorMessage(fetchError)}`,
    };
  }

  const orden = normalizarOrdenEntrega(ordenDb as Record<string, unknown>);
  if (!orden) return { ok: false, error: "La orden no tiene un formato válido." };

  for (const item of items) {
    const index = orden.articulos.findIndex((art) => art.articulo_id === item.articulo_id);
    const art = orden.articulos[index];
    if (!art || index < 0) {
      return { ok: false, error: "Un artículo de la entrega ya no está en la orden." };
    }
    const { pendiente } = pendienteArticulo(orden, art, index);
    if (item.cantidad > pendiente) {
      return {
        ok: false,
        error: `${art.articulo_nombre}: no podés entregar ${item.cantidad}. Pendiente: ${pendiente}.`,
      };
    }
  }

  const paths: string[] = [];
  try {
    for (const [index, archivo] of input.archivos.entries()) {
      const ext = extensionArchivo(archivo);
      const storagePath = getFacturaStoragePathUnique(orden.id, ext).replace(
        /(\.[^.]+)$/,
        `-${index + 1}$1`
      );
      const contentType = ext === "png" ? "image/png" : "image/jpeg";
      await uploadFacturaRaw(supabase, storagePath, archivo, contentType);
      paths.push(storagePath);
    }
  } catch (err) {
    return { ok: false, error: `No se pudo subir la foto: ${getSupabaseErrorMessage(err)}` };
  }

  const storagePath = paths[0] ?? "";
  const facturasExistentes = parseFacturasFromOrden({
    fc: ordenDb.fc,
    fact_path: ordenDb.fact_path,
  }).filter((factura) => factura.fc !== null && factura.path);
  const facturasMerged =
    fcNumero !== null
      ? [
          ...facturasExistentes,
          ...paths.map((path) => ({ fc: fcNumero, path })),
        ]
      : facturasExistentes;
  const facturasPayload = buildFacturasUpdatePayload(
    { fc: ordenDb.fc, fact_path: ordenDb.fact_path },
    facturasMerged
  );

  const entregasFinal = [
    ...entregasPrevias(orden.entregas, orden.articulos),
    {
      fc: fcNumero,
      rt: rtNumero,
      fecha_entrega: fecha,
      fact_path: storagePath,
      adjuntos: paths,
      items: items.map((item) => ({
        articulo_id: item.articulo_id,
        cantidad_entregada: item.cantidad,
      })),
      anulado: false,
      fecha_anulacion: null,
      observacion_anulacion: null,
    },
  ];
  const estado = estadoOrden(orden.articulos, entregasFinal, orden.devoluciones);

  const { error: updateError } = await supabase
    .from("ordenes_compra")
    .update({
      fc: facturasPayload.fc,
      fact_path: facturasPayload.fact_path,
      rt: appendRtToArray(ordenDb.rt, rtNumero),
      fecha_entrega: fecha,
      entregas: entregasFinal,
      estado,
    })
    .eq("id", orden.id);

  if (updateError) {
    return {
      ok: false,
      error: `La foto se subió, pero no se guardó la entrega: ${getSupabaseErrorMessage(updateError)}`,
    };
  }

  let aviso: string | undefined;
  try {
    const nombre = await fetchCurrentUserNombre(supabase);
    await sincronizarPics(
      supabase,
      orden.id,
      orden.articulos,
      entregasFinal,
      orden.devoluciones,
      nombre
    );
  } catch (err) {
    console.error("Entrega guardada; no se pudo actualizar el PIC:", err);
    aviso = "La entrega se guardó, pero no se pudo actualizar el estado del pedido.";
  }

  return aviso ? { ok: true, aviso } : { ok: true };
}
