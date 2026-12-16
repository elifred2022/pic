import {
  formatFacturasRecepcion,
  formatFechaExcel,
  formatRemitosRecepcion,
  getCantidadesEntregaArticulo,
  listarRecepcionesArticulo,
} from "@/lib/ordenes-compra-entregas";
import { sectorPedidoDesdeArticuloId } from "@/lib/consultas-sector-pedido";
import {
  convertirImporteAArs,
  ordenEnRangoFechas,
  type DivisaIndicador,
  type FiltroDivisaIndicador,
  type TiposCambioIndicador,
} from "@/lib/indicadores-compras";
import {
  preciosLineaArticulo,
  resolveDivisa,
  type ArticuloOrdenConsulta,
  type OrdenCompraConsulta,
} from "@/lib/consultas-articulos-comprados";
import {
  extractPicDisplayNumber,
  parsePicFromArticuloId,
} from "@/lib/pic-links";

export type IngresoRecepcionResumen = {
  key: string;
  /** Identifica la línea de compra para no sumar comprado/pendiente más de una vez. */
  lineaKey: string;
  articulo: string;
  codint: string;
  cantidadComprada: number;
  /** Cantidad de esta recepción. */
  cantidadEntregada: number;
  /** Pendiente actual de la línea de compra. */
  cantidadPendiente: number;
  costoUnitario: number;
  descuento: number;
  precioConDescuento: number;
  /** Importe de esta recepción: cantidad ingresada × costo unitario con descuento. */
  total: number;
  divisa: DivisaIndicador;
  fechaRecepcion: string;
  fechaRecepcionRaw: string;
  remitos: number[];
  facturas: number[];
  sector: string;
  proveedor: string;
  ordenId: string;
  noc: string;
  articuloId: string;
  /** Número de PIC asociado al ítem, si existe. */
  pic: string;
};

function fechaRecepcionKey(fecha?: string | null): string {
  const raw = String(fecha ?? "").trim();
  if (!raw) return "sin-fecha";
  return raw.slice(0, 10);
}

/** Milisegundos de la recepción. `null` si no hay fecha interpretable. */
function tiempoRecepcion(fecha: string): number | null {
  if (!fecha || fecha === "sin-fecha") return null;

  const iso = fecha.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (iso) {
    return new Date(
      Number(iso[1]),
      Number(iso[2]) - 1,
      Number(iso[3]),
      Number(iso[4] ?? 0),
      Number(iso[5] ?? 0),
      Number(iso[6] ?? 0),
    ).getTime();
  }

  const diaMesAnio = fecha.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (diaMesAnio) {
    return new Date(
      Number(diaMesAnio[3]),
      Number(diaMesAnio[2]) - 1,
      Number(diaMesAnio[1]),
    ).getTime();
  }

  const parsed = new Date(fecha);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

/** Más reciente primero. Sin fecha de recepción quedan al final. */
export function ordenarIngresosPorFechaRecepcion<T extends IngresoRecepcionResumen>(
  rows: T[],
): T[] {
  return [...rows].sort((a, b) => {
    const tiempoA = tiempoRecepcion(a.fechaRecepcionRaw);
    const tiempoB = tiempoRecepcion(b.fechaRecepcionRaw);
    if (tiempoA === null && tiempoB === null) {
      return a.articulo.localeCompare(b.articulo, "es", { sensitivity: "base" });
    }
    if (tiempoA === null) return 1;
    if (tiempoB === null) return -1;
    if (tiempoB !== tiempoA) return tiempoB - tiempoA;
    return a.articulo.localeCompare(b.articulo, "es", { sensitivity: "base" });
  });
}

/** Una fila por recepción de cada artículo de la orden. */
export function resumirIngresosRecepciones(
  ordenes: OrdenCompraConsulta[],
  sectorPorPedido: Record<string, string> = {}
): IngresoRecepcionResumen[] {
  const rows: IngresoRecepcionResumen[] = [];

  for (const orden of ordenes) {
    const ordenId = String(orden.id ?? "").trim();
    const noc = String(orden.noc ?? "").trim();
    const articulos = Array.isArray(orden.articulos) ? orden.articulos : [];

    articulos.forEach((item, index) => {
      const recepciones = listarRecepcionesArticulo(
        orden.entregas,
        String(item.articulo_id ?? ""),
        index,
        orden.rt,
        orden.fc,
        orden.fact_path
      );
      if (recepciones.length === 0) return;

      const fila = armarFilaLinea(item, orden, index, sectorPorPedido);
      const lineaKey = `${ordenId || noc || "sin-oc"}|${index}|${fila.articuloId || fila.codint || fila.articulo}`;

      recepciones.forEach((recepcion, recepcionIndex) => {
        const fecha =
          recepcion.fecha || String(orden.fecha_entrega ?? "").trim() || null;
        const fechaRaw = fechaRecepcionKey(fecha);
        const total = fila.precioConDescuento * recepcion.cantidad;
        const remito = formatRemitosRecepcion(recepcion.remitos);
        const factura = formatFacturasRecepcion(recepcion.facturas);

        rows.push({
          key: `${lineaKey}|${recepcionIndex}|${fechaRaw}|${remito}|${factura}|${fila.divisa}`,
          lineaKey,
          articulo: fila.articulo,
          codint: fila.codint,
          cantidadComprada: fila.cantidadComprada,
          cantidadEntregada: recepcion.cantidad,
          cantidadPendiente: fila.cantidadPendiente,
          costoUnitario: fila.costoUnitario,
          descuento: fila.descuento,
          precioConDescuento: fila.precioConDescuento,
          total,
          divisa: fila.divisa,
          fechaRecepcion: formatFechaExcel(fecha) || "—",
          fechaRecepcionRaw: fechaRaw,
          remitos: recepcion.remitos,
          facturas: recepcion.facturas,
          sector: fila.sector,
          proveedor: String(orden.proveedor ?? "").trim(),
          ordenId,
          noc,
          articuloId: fila.articuloId,
          pic: fila.pic,
        });
      });
    });
  }

  return ordenarIngresosPorFechaRecepcion(rows);
}

function armarFilaLinea(
  item: ArticuloOrdenConsulta,
  orden: OrdenCompraConsulta,
  index: number,
  sectorPorPedido: Record<string, string>
) {
  const articuloId = String(item.articulo_id ?? "").trim();
  const cantidadComprada = Number(item.cantidad) || 0;
  const { pendientes } = getCantidadesEntregaArticulo(
    orden.entregas,
    articuloId,
    index,
    cantidadComprada
  );
  const precios = preciosLineaArticulo(item);

  return {
    articulo: String(item.articulo_nombre ?? "").trim() || "Sin nombre",
    articuloId,
    codint: String(item.codint ?? "").trim(),
    cantidadComprada,
    cantidadPendiente: pendientes,
    costoUnitario: precios.costoUnitario,
    descuento: precios.descuento,
    precioConDescuento: precios.precioConDescuento,
    divisa: resolveDivisa(item, orden),
    sector: sectorPedidoDesdeArticuloId(articuloId, sectorPorPedido),
    pic: picDesdeArticuloId(articuloId),
  };
}

function picDesdeArticuloId(articuloId: string): string {
  const parsed = parsePicFromArticuloId(articuloId);
  if (parsed.tipo === "sin-pic") return "Sin PIC";
  if (parsed.tipo === "otro" || !parsed.pedidoId) return "—";
  return extractPicDisplayNumber(articuloId);
}

export function filtrarIngresosPorFechaRecepcion(
  rows: IngresoRecepcionResumen[],
  fechaDesde: string,
  fechaHasta: string
): IngresoRecepcionResumen[] {
  if (!fechaDesde && !fechaHasta) return rows;
  return rows.filter((row) =>
    ordenEnRangoFechas(
      row.fechaRecepcionRaw === "sin-fecha" ? null : row.fechaRecepcionRaw,
      fechaDesde,
      fechaHasta
    )
  );
}

export function filtrarIngresosPorSector(
  rows: IngresoRecepcionResumen[],
  sector: string
): IngresoRecepcionResumen[] {
  if (!sector || sector === "todos") return rows;
  return rows.filter((row) => String(row.sector ?? "").trim() === sector);
}

export function filtrarIngresosPorProveedor(
  rows: IngresoRecepcionResumen[],
  proveedor: string
): IngresoRecepcionResumen[] {
  if (!proveedor || proveedor === "todos") return rows;
  if (proveedor === "__sin__") {
    return rows.filter((row) => !row.proveedor);
  }
  return rows.filter((row) => row.proveedor === proveedor);
}

export function filtrarIngresosPorDivisa(
  rows: IngresoRecepcionResumen[],
  filtroDivisa: FiltroDivisaIndicador
): IngresoRecepcionResumen[] {
  if (filtroDivisa === "todas") return rows;
  return rows.filter((row) => row.divisa === filtroDivisa);
}

/** Convierte importes de la recepción a ARS; el descuento % se conserva. */
export function convertirIngresosRecepcionesAArs(
  rows: IngresoRecepcionResumen[],
  tiposCambio: TiposCambioIndicador
): IngresoRecepcionResumen[] {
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
