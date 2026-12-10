import {
  getCantidadesEntregaArticulo,
  getRemitosRecepcionArticulo,
  getFacturasRecepcionArticulo,
  mergeRemitosRecepcion,
  mergeFacturasRecepcion,
  formatFechaExcel,
} from "@/lib/ordenes-compra-entregas";
import {
  extractPicDisplayNumber,
  parsePicFromArticuloId,
} from "@/lib/pic-links";
import { sectorPedidoDesdeArticuloId } from "@/lib/consultas-sector-pedido";
import {
  convertirImporteAArs,
  inferirDivisaOrden,
  normalizarDivisaExplicita,
  ordenEnRangoFechas,
  type DivisaIndicador,
  type FiltroDivisaIndicador,
  type TiposCambioIndicador,
} from "@/lib/indicadores-compras";

export type ArticuloOrdenConsulta = {
  articulo_id?: string | null;
  articulo_nombre?: string | null;
  articulo_db_id?: string | null;
  codint?: string | null;
  cantidad?: number | null;
  precio_unitario?: number | null;
  descuento?: number | null;
  costunitcdesc?: number | null;
  total?: number | null;
  divisa?: string | null;
};

export type OrdenCompraConsulta = {
  id?: number | string | null;
  noc?: string | number | null;
  fecha?: string | null;
  estado?: string | null;
  total?: number | null;
  importe_competencia?: number | null;
  divisa?: string | null;
  sector?: string | null;
  cod_cta?: string | null;
  proveedor?: string | null;
  articulos?: ArticuloOrdenConsulta[] | null;
  entregas?: unknown;
  /** Fecha de entrega de la orden, usada si la recepción no trae la suya. */
  fecha_entrega?: string | null;
  /** JSONB array de remitos de recepción, ej. [1001, 1002] */
  rt?: unknown;
  fc?: unknown;
  fact_path?: unknown;
};

export const SECTORES_CONSULTA = [
  "Compra directa",
  "Panol Cardales",
  "Panol Gascon",
  "Mantenimiento",
  "RRHH",
  "Seguridad e Higiene",
  "Vidrio",
  "Pvc",
  "Perf. Aluminio",
  "Administracion",
  "Colocaciones",
  "Reparaciones",
  "Mediciones",
  "Maestranza",
  "Compras",
  "Calidad",
  "Flota",
] as const;

export const COD_CTAS_CONSULTA = [
  "1111 MAQ VIDRIERIA",
  "1115 MAQ HERR GENERAL",
  "1401 MATERIA PRIMA PVC",
  "1402 MATERIA PRIMA ALUMINIO",
  "1403 MATERIA PRIMA VIDRIO",
  "1404 HERRAJES PANOL CARDALES",
  "1408 SILICONA SELLADORES ESPUMA CARDALES",
  "1412 TORNILLERIA CARDALES",
  "1413 TELA MOSQUITERO",
  "1414 BURLETE",
  "1415 FELPAS Y CORDON",
  "1416 INSUMOS DVH",
  "1509 ALMUERZOS VIANDAS",
  "1511 CAPACITACION DE PERSONAL",
  "1512 INDUMENTARIA OPERARIOS",
  "1514 EPP",
  "1527 ALCOHOL ISOP",
  "1528 FERRET INSUMOS CARDALES",
  "1529 EMBALAJE",
  "1530 LUBRICANTE MAQUINAS",
  "1540 MANTENIMIENTO PVC",
  "1541 MANT MAQ VIDRIO",
  "1545 MANTENIM MAQ GENERAL",
  "1548 MANT RODADOS Y FLOTA",
  "1549 MANTENIMIENTO INMUEBLE",
  "1604 BOTIQUIN PRIM AUX",
  "1604 FARMACIA CARDALES",
  "1606 LIBRERÍA CARDALES",
  "1625 HONO SEG E HIG",
  "1705 INV ESCOBAR",
  "1706 INV EQUIP DE PRODUCCION",
  "1708 INV MOBILIARIO CARDALES",
  "1709 INV EQUI COMPUT",
  "2114 MAQ EQUIP Y HERRAM REPAR COLOC",
  "2404 HERRAJES GASCON",
  "2408 SILICONA SELLADORES ESPUMA GASCON",
  "2412 TORNILLERIA GASCON",
  "2414 BURLETE GASCON",
  "2415 FELPA Y CORDON GASCON",
  "2528 FERRET INSUMOS GASCON",
] as const;

/** Acorta el código de cuenta para filtros y celdas; el valor completo va en title. */
export function acortarCodCta(codCta: string, maxChars = 16): string {
  const t = String(codCta ?? "").trim();
  if (!t) return "";
  if (t.length <= maxChars) return t;
  return `${t.slice(0, Math.max(1, maxChars - 3))}...`;
}

export function filtrarOrdenesConsultaPorFecha(
  ordenes: OrdenCompraConsulta[],
  fechaDesde: string,
  fechaHasta: string
): OrdenCompraConsulta[] {
  if (!fechaDesde && !fechaHasta) return ordenes;
  return ordenes.filter((orden) =>
    ordenEnRangoFechas(orden.fecha, fechaDesde, fechaHasta)
  );
}

export function filtrarArticulosCompradosPorSector(
  rows: ArticuloCompradoResumen[],
  sector: string
): ArticuloCompradoResumen[] {
  if (!sector || sector === "todos") return rows;
  return rows.filter((row) => String(row.sector ?? "").trim() === sector);
}

export function filtrarArticulosCompradosPorProveedor(
  rows: ArticuloCompradoResumen[],
  proveedor: string
): ArticuloCompradoResumen[] {
  if (!proveedor || proveedor === "todos") return rows;
  if (proveedor === "__sin__") {
    return rows.filter((row) => !row.proveedor);
  }
  return rows.filter((row) => row.proveedor === proveedor);
}

export function filtrarOrdenesConsultaPorCodCta(
  ordenes: OrdenCompraConsulta[],
  codCta: string
): OrdenCompraConsulta[] {
  if (!codCta || codCta === "todos") return ordenes;
  return ordenes.filter(
    (orden) => String(orden.cod_cta ?? "").trim() === codCta
  );
}

export type ArticuloCompradoResumen = {
  key: string;
  articulo: string;
  fechaOrden: string;
  fechaOrdenRaw: string;
  ordenId: string;
  noc: string;
  /** Número de PIC (pedido) asociado al ítem, si existe. */
  pic: string;
  proveedor: string;
  articuloId: string;
  codint: string;
  codCta: string;
  /** Sector del pedido PIC (no de la orden de compra). */
  sector: string;
  cantidadComprada: number;
  cantidadEntregada: number;
  cantidadPendiente: number;
  /** Precio unitario de lista (sin descuento). */
  costoUnitario: number;
  /** Descuento % aplicado en la línea. */
  descuento: number;
  /** Precio unitario luego del descuento. */
  precioConDescuento: number;
  total: number;
  divisa: DivisaIndicador;
  /** Números de remito de recepción asociados al artículo. */
  remitosRecepcion: number[];
  /** Números de factura (FC) asociados al artículo / orden. */
  facturas: number[];
};

function articuloKey(item: ArticuloOrdenConsulta): string {
  const dbId = String(item.articulo_db_id ?? "").trim();
  if (dbId) return `db:${dbId}`;

  const codint = String(item.codint ?? "").trim();
  if (codint) return `cod:${codint.toLowerCase()}`;

  const nombre = String(item.articulo_nombre ?? "").trim().toLowerCase();
  return `nombre:${nombre || "sin-nombre"}`;
}

function fechaOrdenKey(fecha?: string | null): string {
  const raw = String(fecha ?? "").trim();
  if (!raw) return "sin-fecha";
  return raw.slice(0, 10);
}

/** Misma lógica de divisa que indicadores: ítem → orden → inferencia. */
export function resolveDivisa(
  item: ArticuloOrdenConsulta,
  orden: OrdenCompraConsulta
): DivisaIndicador {
  const fromItem = normalizarDivisaExplicita(item.divisa);
  if (fromItem) return fromItem;

  return inferirDivisaOrden({
    id: Number(orden.id) || 0,
    noc: Number(orden.noc) || 0,
    fecha: String(orden.fecha ?? ""),
    estado: String(orden.estado ?? ""),
    total: orden.total ?? null,
    importe_competencia: orden.importe_competencia ?? null,
    divisa: orden.divisa,
    articulos: orden.articulos,
  });
}

export function filtrarArticulosPorDivisa(
  rows: ArticuloCompradoResumen[],
  filtroDivisa: FiltroDivisaIndicador
): ArticuloCompradoResumen[] {
  if (filtroDivisa === "todas") return rows;
  return rows.filter((row) => row.divisa === filtroDivisa);
}

function costoUnitarioLinea(item: ArticuloOrdenConsulta): number {
  const conDesc = Number(item.costunitcdesc);
  if (Number.isFinite(conDesc) && conDesc > 0) return conDesc;

  const precio = Number(item.precio_unitario) || 0;
  const descuento = Math.min(Math.max(Number(item.descuento) || 0, 0), 100);
  return precio * (1 - descuento / 100);
}

function precioUnitarioLinea(item: ArticuloOrdenConsulta): number {
  const precio = Number(item.precio_unitario);
  if (Number.isFinite(precio) && precio >= 0) return precio;
  return 0;
}

function descuentoLinea(item: ArticuloOrdenConsulta): number {
  return Math.min(Math.max(Number(item.descuento) || 0, 0), 100);
}

function totalLinea(item: ArticuloOrdenConsulta, cantidad: number): number {
  const total = Number(item.total);
  if (Number.isFinite(total) && total !== 0) return total;
  return costoUnitarioLinea(item) * cantidad;
}

/** Precios de la línea de compra: lista, descuento % y unitario ya descontado. */
export function preciosLineaArticulo(item: ArticuloOrdenConsulta): {
  costoUnitario: number;
  descuento: number;
  precioConDescuento: number;
} {
  const cantidad = Number(item.cantidad) || 0;
  const costoUnitario = precioUnitarioLinea(item);
  const descuento = descuentoLinea(item);
  const total = totalLinea(item, cantidad);
  return {
    costoUnitario,
    descuento,
    precioConDescuento:
      cantidad > 0 ? total / cantidad : costoUnitarioLinea(item),
  };
}

function resolvePicDisplay(articuloId: string): string {
  const parsed = parsePicFromArticuloId(articuloId);
  if (parsed.tipo === "sin-pic") return "Sin PIC";
  if (parsed.tipo === "otro" || !parsed.pedidoId) return "—";
  return extractPicDisplayNumber(articuloId);
}

/** Agrupa ítems por artículo + fecha de orden y suma cantidades / importes. */
export function resumirArticulosComprados(
  ordenes: OrdenCompraConsulta[],
  sectorPorPedido: Record<string, string> = {}
): ArticuloCompradoResumen[] {
  const map = new Map<string, ArticuloCompradoResumen>();

  for (const orden of ordenes) {
    const fechaRaw = fechaOrdenKey(orden.fecha);
    const fechaOrden = formatFechaExcel(orden.fecha) || "—";
    const noc = String(orden.noc ?? "").trim();
    const ordenId = String(orden.id ?? "").trim();
    const codCta = String(orden.cod_cta ?? "").trim();
    const proveedor = String(orden.proveedor ?? "").trim();
    const articulos = Array.isArray(orden.articulos) ? orden.articulos : [];
    articulos.forEach((item, index) => {
      const divisa = resolveDivisa(item, orden);
      const articuloId = String(item.articulo_id ?? "").trim();
      const pic = resolvePicDisplay(articuloId);
      const sector = sectorPedidoDesdeArticuloId(articuloId, sectorPorPedido);
      const key = `${articuloKey(item)}|${fechaRaw}|${ordenId || noc || "sin-oc"}|${divisa}`;
      const cantidad = Number(item.cantidad) || 0;
      const { entregadas, pendientes } = getCantidadesEntregaArticulo(
        orden.entregas,
        articuloId,
        index,
        cantidad
      );
      const remitosRecepcion = getRemitosRecepcionArticulo(
        orden.entregas,
        articuloId,
        index,
        entregadas > 0 ? orden.rt : undefined
      );
      const facturas = getFacturasRecepcionArticulo(
        orden.entregas,
        articuloId,
        index,
        orden.fc,
        orden.fact_path
      );
      const total = totalLinea(item, cantidad);
      const precioUnitario = precioUnitarioLinea(item);
      const descuento = descuentoLinea(item);
      const precioConDescuento = costoUnitarioLinea(item);

      const existing = map.get(key);
      if (existing) {
        const cantPrev = existing.cantidadComprada;
        const cantNueva = cantPrev + cantidad;
        existing.cantidadComprada = cantNueva;
        existing.cantidadEntregada += entregadas;
        existing.cantidadPendiente += pendientes;
        existing.total += total;
        if (cantNueva > 0) {
          existing.costoUnitario =
            (existing.costoUnitario * cantPrev + precioUnitario * cantidad) /
            cantNueva;
          existing.descuento =
            (existing.descuento * cantPrev + descuento * cantidad) / cantNueva;
          existing.precioConDescuento = existing.total / cantNueva;
        }
        if (!existing.codint && item.codint) {
          existing.codint = String(item.codint).trim();
        }
        if (!existing.codCta && codCta) {
          existing.codCta = codCta;
        }
        if (!existing.proveedor && proveedor) {
          existing.proveedor = proveedor;
        }
        if (!existing.articuloId && articuloId) {
          existing.articuloId = articuloId;
        }
        if ((!existing.pic || existing.pic === "—") && pic !== "—") {
          existing.pic = pic;
        }
        if (!existing.sector && sector) {
          existing.sector = sector;
        }
        if (
          (!existing.articulo || existing.articulo === "Sin nombre") &&
          item.articulo_nombre
        ) {
          existing.articulo = String(item.articulo_nombre).trim();
        }
        existing.remitosRecepcion = mergeRemitosRecepcion(
          existing.remitosRecepcion,
          remitosRecepcion
        );
        existing.facturas = mergeFacturasRecepcion(existing.facturas, facturas);
        return;
      }

      map.set(key, {
        key,
        articulo: String(item.articulo_nombre ?? "").trim() || "Sin nombre",
        fechaOrden,
        fechaOrdenRaw: fechaRaw,
        ordenId,
        noc,
        pic,
        proveedor,
        articuloId,
        codint: String(item.codint ?? "").trim(),
        codCta,
        sector,
        cantidadComprada: cantidad,
        cantidadEntregada: entregadas,
        cantidadPendiente: pendientes,
        costoUnitario: precioUnitario,
        descuento,
        precioConDescuento:
          cantidad > 0 ? total / cantidad : precioConDescuento,
        total,
        divisa,
        remitosRecepcion,
        facturas,
      });
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    const byFecha = b.fechaOrdenRaw.localeCompare(a.fechaOrdenRaw);
    if (byFecha !== 0) return byFecha;
    const byNoc = b.noc.localeCompare(a.noc, undefined, { numeric: true });
    if (byNoc !== 0) return byNoc;
    return a.articulo.localeCompare(b.articulo, "es", { sensitivity: "base" });
  });
}

/** Convierte importes de moneda a ARS; el descuento % se conserva. */
export function convertirArticulosCompradosAArs(
  rows: ArticuloCompradoResumen[],
  tiposCambio: TiposCambioIndicador
): ArticuloCompradoResumen[] {
  return rows.map((row) => {
    const total = convertirImporteAArs(row.total, row.divisa, tiposCambio);
    const costoUnitario = convertirImporteAArs(
      row.costoUnitario,
      row.divisa,
      tiposCambio
    );
    const precioConDescuento = convertirImporteAArs(
      row.precioConDescuento,
      row.divisa,
      tiposCambio
    );

    return {
      ...row,
      key: `${row.key}|ARS`,
      costoUnitario,
      precioConDescuento,
      total,
      divisa: "ARS",
    };
  });
}
