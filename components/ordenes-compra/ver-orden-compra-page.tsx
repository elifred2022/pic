"use client";

import { useState, useEffect, useCallback } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  extractPicDisplayNumber,
  getComparativaPedidoUrl,
  getListaPedidosProductivosUrl,
  parsePicFromArticuloId,
} from "@/lib/pic-links";
import { descargarLegajoOrden } from "@/lib/legajo-orden-pdf";
import {
  getFacturaStoragePathUnique,
  getFacturaViewUrl,
  getSupabaseErrorMessage,
  uploadFacturaRaw,
  buildFacturasUpdatePayload,
  findFacturasIncompletas,
  getFacturaPathKey,
  getFacturaPublicUrl,
  loadFacturaViewUrls,
  parseFacturasFromOrden,
  type FacturaOrdenItem,
} from "@/lib/fact-compras-storage";
import {
  getPresupuestoViewUrl,
  parseDocumentacionOrden,
  uploadDocumentacionOrden,
  type DocumentoOrdenItem,
} from "@/lib/presupuestos-storage";
import { canCargarEntregaOrdenes, canEditAsAdmin, canViewImportesOrdenesCompra, isAprobEmail, isPanolEmail } from "@/lib/panol-access";
import { fetchCurrentUserNombre, fetchUserRolByUuid } from "@/lib/user-rol";
import { confirmarPicsAfectados } from "@/lib/confirmar-pics-orden";
import {
  appendHistoricoEstado,
  formatHistoricoFecha,
  parseHistoricoEstado,
  type HistoricoEstadoEntry,
} from "@/lib/historico-estado-pedidos-productivos";
import {
  LEYENDA_AUTORIZACION_FINANZAS,
  necesitaAutorizacionFinanzas,
} from "@/lib/oc-autorizacion-finanzas";
import { SECTORES_CONSULTA } from "@/lib/consultas-articulos-comprados";
import { CONDICION_PROCESO_LABELS, etiquetaSector } from "@/lib/indicadores-compras";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown } from "lucide-react";

// Estilos para impresión A4 — layout compacto para aprovechar toda la hoja
const printStyles = `
  @media print {
    @page {
      size: A4 portrait;
      margin: 6mm 8mm;
    }

    html, body {
      width: 100% !important;
      height: auto !important;
      margin: 0 !important;
      padding: 0 !important;
      font-size: 9px !important;
      line-height: 1.2 !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .print-container {
      max-width: none !important;
      width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      position: relative !important;
      overflow: visible !important;
    }

    .oc-autorizacion-watermark {
      display: flex !important;
      position: fixed !important;
      inset: 0 !important;
      z-index: 9999 !important;
      align-items: center !important;
      justify-content: center !important;
      pointer-events: none !important;
      overflow: hidden !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    .oc-autorizacion-watermark span {
      color: rgba(220, 38, 38, 0.32) !important;
      font-size: 26px !important;
      font-weight: 900 !important;
      letter-spacing: 0.04em !important;
      text-transform: uppercase !important;
      white-space: nowrap !important;
      line-height: 1 !important;
      transform: rotate(-32deg) !important;
    }

    .print-header {
      margin-bottom: 4px !important;
      padding-bottom: 4px !important;
      border-bottom: 1.5px solid #000 !important;
      page-break-inside: avoid;
      page-break-after: avoid;
    }

    .print-header h1,
    .print-header h2 {
      margin: 0 !important;
      line-height: 1.15 !important;
    }

    .print-header-company {
      text-align: center !important;
      font-size: 9px !important;
      font-weight: 600 !important;
      color: #333 !important;
      margin-bottom: 2px !important;
    }

    .print-header-cuit {
      text-align: center !important;
      font-size: 8px !important;
      color: #333 !important;
      margin: 0 0 2px !important;
    }

    .print-header-title {
      text-align: center !important;
      font-size: 20px !important;
      font-weight: 800 !important;
      letter-spacing: 0.02em !important;
      margin: 2px 0 4px !important;
      line-height: 1.1 !important;
    }

    .print-header-total {
      text-align: center !important;
      font-size: 12px !important;
      font-weight: 700 !important;
      margin-bottom: 4px !important;
    }

    .print-header-meta {
      display: flex !important;
      flex-wrap: wrap !important;
      justify-content: center !important;
      gap: 2px 14px !important;
      margin-top: 3px !important;
      font-size: 9.5px !important;
    }

    .print-header-meta span {
      white-space: nowrap;
    }

    .print-info-top {
      display: grid !important;
      grid-template-columns: 1fr 1fr !important;
      gap: 4px !important;
      margin-bottom: 4px !important;
      page-break-inside: avoid;
      page-break-after: avoid;
    }

    .print-section {
      margin-bottom: 0 !important;
      box-shadow: none !important;
      border: 1px solid #999 !important;
      border-radius: 0 !important;
      page-break-inside: avoid;
    }

    .print-section-items {
      page-break-inside: auto !important;
      margin-top: 4px !important;
    }

    .print-section-header {
      padding: 2px 6px !important;
      border-bottom: 1px solid #ccc !important;
      background: #f0f0f0 !important;
    }

    .print-section-header [class*="CardTitle"],
    .print-section-title {
      font-size: 9px !important;
      font-weight: 700 !important;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }

    .print-section-body {
      padding: 3px 6px !important;
    }

    .print-info-grid {
      display: flex !important;
      flex-wrap: wrap !important;
      gap: 1px 10px !important;
      align-items: baseline !important;
    }

    .print-field {
      display: block;
    }

    .print-field-label {
      display: block;
    }

    .print-field-value {
      display: block;
    }

    .print-field {
      display: inline !important;
      line-height: 1.25 !important;
    }

    .print-field-label {
      display: inline !important;
      font-weight: 600 !important;
      color: #333 !important;
      font-size: 8px !important;
    }

    .print-field-label::after {
      content: ": ";
    }

    .print-field-value {
      display: inline !important;
      font-size: 8.5px !important;
    }

    .print-field-block {
      display: block !important;
      width: 100% !important;
      margin-top: 2px !important;
    }

    .print-field-block .print-field-value {
      display: inline !important;
    }

    .print-info-top .print-section-header [class*="CardTitle"],
    .print-info-top .print-section-title {
      font-size: 10.5px !important;
    }

    .print-info-top .print-field-label {
      font-size: 9.5px !important;
    }

    .print-info-top .print-field-value {
      font-size: 10.5px !important;
    }

    .print-info-top .print-field-value.text-3xl {
      font-size: 14px !important;
    }

    .print-section-items .print-section-header [class*="CardTitle"],
    .print-section-items .print-section-title {
      font-size: 10.5px !important;
    }

    .print-estado-badge {
      display: none !important;
    }

    .print-estado-text {
      display: inline !important;
      font-weight: 600 !important;
    }

    .print-table {
      border-collapse: collapse !important;
      width: 100% !important;
      font-size: 10.5px !important;
      table-layout: fixed !important;
    }

    .print-table thead {
      display: table-header-group;
    }

    .print-table tfoot {
      display: table-footer-group;
    }

    .print-table th,
    .print-table td {
      border: 0.5px solid #666 !important;
      padding: 1px 3px !important;
      vertical-align: top !important;
      word-wrap: break-word !important;
      overflow-wrap: anywhere !important;
    }

    .print-table th {
      background-color: #e8e8e8 !important;
      font-weight: 700 !important;
      font-size: 9.5px !important;
      padding: 2px 3px !important;
    }

    .print-table tbody tr {
      page-break-inside: avoid;
    }

    .print-table tfoot td {
      background-color: #e0e0e0 !important;
      font-weight: 700 !important;
      font-size: 10.5px !important;
      padding: 2px 4px !important;
    }

    .print-table tfoot td:last-child {
      font-size: 12px !important;
    }

    .print-articulo-cell .print-articulo-extra {
      font-size: 9.5px !important;
      line-height: 1.15 !important;
      color: #444 !important;
    }

    .print-articulo-cell .print-articulo-nombre {
      font-size: 10.5px !important;
      font-weight: 600 !important;
      line-height: 1.15 !important;
    }

    .print-hidden {
      display: none !important;
    }

    .print-title-or {
      display: none !important;
    }

    .print-sin-importes .print-header-total,
    .print-sin-importes .print-col-importe,
    .print-sin-importes .print-field-importe,
    .print-sin-importes .print-table tfoot {
      display: none !important;
    }

    .print-sin-importes .print-title-oc {
      display: none !important;
    }

    .print-sin-importes .print-title-or {
      display: block !important;
    }

    .print-sin-importes .print-col-articulo {
      width: 72% !important;
    }

    .print-sin-importes .print-col-pic {
      width: 10% !important;
    }

    .print-sin-importes .print-col-cant {
      width: 18% !important;
    }

    .print-or-codint {
      display: none !important;
    }

    .print-sin-importes .print-or-codint {
      display: block !important;
    }

    /* Ocultar widget de chat flotante al imprimir */
    body > div.fixed {
      display: none !important;
    }
  }

  /* Pantalla: ocultar importes (perfil pañol / recepción) */
  .vista-sin-importes .print-header-total,
  .vista-sin-importes .print-col-importe,
  .vista-sin-importes .print-field-importe,
  .vista-sin-importes .print-table tfoot {
    display: none !important;
  }
`;

type ArticuloOrdenItem = {
  articulo_id: string;
  articulo_nombre: string;
  cantidad: number;
  precio_unitario: number;
  descuento?: number;
  divisa?: "USD" | "EUR" | "ARS";
  costunitcdesc?: number;
  total: number;
  codint?: string | null;
  descripcion?: string | null;
  presentacion?: string | null;
  codprovsug?: string | null;
  observacion?: string | null;
};

type ArticuloCatalogoOrden = {
  id: string;
  codint: string | null;
  articulo: string;
  descripcion: string | null;
  presentacion: string | null;
  codprovsug: string | null;
  costunit: number | string | null;
  descuento: number | string | null;
};

const catalogoArticuloVacio = {
  codint: "",
  cantidad: "1",
  precio_unitario: "0",
  descuento: "0",
};

type ArticuloPicTomable = {
  id: string;
  pedidoId: string;
  nombre: string;
  descripcion: string;
  cantidad: number;
  sector: string;
  solicita: string;
  estado: string;
  origen: "productivo" | "general";
  codint: string | null;
  codprovsug: string | null;
  presentacion: string | null;
  costunit: number;
  descuento: number;
  tomadoEnNoc: number | null;
};

type PedidoPicRow = {
  id: string | number;
  articulos?: Array<{
    articulo?: string;
    descripcion?: string;
    cant?: number | string;
    observacion?: string;
    codint?: string;
    codprovsug?: string;
  }> | null;
  sector?: string | null;
  solicita?: string | null;
  estado?: string | null;
};

function esEntradaDecimalValida(valor: string) {
  return valor === "" || /^\d*[.,]?\d*$/.test(valor);
}

function parseCantidadDecimal(valor: string) {
  const texto = valor.trim();
  if (texto === "" || texto === "." || texto === ",") return 0;
  const numero = parseFloat(texto.replace(",", "."));
  return Number.isFinite(numero) ? numero : 0;
}

function parseDescuentoPorcentaje(valor: string) {
  return Math.min(100, Math.max(0, parseCantidadDecimal(valor)));
}

/** Entrada legacy de la columna JSON `entregas` (array paralelo a `articulos`). */
type EntregaOrdenItem = {
  entregadas: number | null;
  pendientes: number | null;
};

/** Ítem de cantidad dentro de un registro de entrega (factura/remito). */
type EntregaItemCantidad = {
  articulo_id: string;
  cantidad_entregada: number;
};

/** Registro de entrega del proveedor, vinculado a un documento en fact_path. */
type EntregaRegistro = {
  fc: number | null;
  rt: number | null;
  fecha_entrega: string | null;
  fact_path: string;
  /** Fotos de la misma entrega. La primera coincide con fact_path. */
  adjuntos?: string[];
  items: EntregaItemCantidad[];
  /** Si true, no cuenta para entregadas/pendientes (cantidad revertida a la orden). */
  anulado?: boolean;
  fecha_anulacion?: string | null;
  observacion_anulacion?: string | null;
};

/** Ítem de cantidad dentro de un registro de devolución. */
type DevolucionItemCantidad = {
  articulo_id: string;
  cantidad_devuelta: number;
};

/** Registro de devolución al proveedor, vinculado a un documento en fact_path. */
type DevolucionRegistro = {
  fc: number | null;
  rt: number | null;
  fecha_devolucion: string | null;
  fact_path: string;
  items: DevolucionItemCantidad[];
  /** Si true, no resta de entregadas (cantidad vuelve a entregada neta). */
  anulado?: boolean;
  fecha_anulacion?: string | null;
  observacion_anulacion?: string | null;
};

function parseEntregaItem(value: unknown): EntregaOrdenItem {
  if (value === null || value === undefined) {
    return { entregadas: null, pendientes: null };
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return { entregadas: value, pendientes: null };
  }

  if (typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const entregadasRaw =
      record.entregadas ??
      record.cantidad_entregada ??
      record.cantidad_entregadas ??
      record.entregado;
    const pendientesRaw =
      record.pendientes ??
      record.cantidad_pendiente ??
      record.cantidad_pendientes ??
      record.pendiente;

    const toNum = (v: unknown): number | null => {
      if (v === null || v === undefined || v === "") return null;
      const n = typeof v === "number" ? v : Number(v);
      return Number.isFinite(n) ? n : null;
    };

    return {
      entregadas: toNum(entregadasRaw),
      pendientes: toNum(pendientesRaw),
    };
  }

  return { entregadas: null, pendientes: null };
}

function isEntregaRegistro(value: unknown): value is EntregaRegistro {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return Array.isArray(record.items) || ("fact_path" in record && !("entregadas" in record));
}

function parseEntregaRegistro(value: unknown): EntregaRegistro | null {
  if (!isEntregaRegistro(value)) return null;
  const record = value as Record<string, unknown>;
  const itemsRaw = Array.isArray(record.items) ? record.items : [];
  const items: EntregaItemCantidad[] = itemsRaw
    .map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const row = item as Record<string, unknown>;
      const articuloId = String(row.articulo_id ?? "").trim();
      const cant = Number(row.cantidad_entregada ?? row.entregadas ?? 0);
      if (!articuloId || !Number.isFinite(cant) || cant <= 0) return null;
      return { articulo_id: articuloId, cantidad_entregada: cant };
    })
    .filter((item): item is EntregaItemCantidad => item !== null);

  const fcRaw = record.fc;
  const rtRaw = record.rt;
  const fc =
    fcRaw === null || fcRaw === undefined || fcRaw === ""
      ? null
      : Number.isFinite(Number(fcRaw))
        ? Number(fcRaw)
        : null;
  const rt =
    rtRaw === null || rtRaw === undefined || rtRaw === ""
      ? null
      : Number.isFinite(Number(rtRaw))
        ? Number(rtRaw)
        : null;

  const adjuntos = Array.isArray(record.adjuntos)
    ? record.adjuntos
        .map((path) => (typeof path === "string" ? path.trim() : ""))
        .filter(Boolean)
    : [];

  return {
    fc,
    rt,
    fecha_entrega:
      typeof record.fecha_entrega === "string" && record.fecha_entrega.trim()
        ? record.fecha_entrega.trim()
        : null,
    fact_path: typeof record.fact_path === "string" ? record.fact_path : "",
    ...(adjuntos.length > 0 ? { adjuntos } : {}),
    items,
    anulado: record.anulado === true,
    fecha_anulacion:
      typeof record.fecha_anulacion === "string" && record.fecha_anulacion.trim()
        ? record.fecha_anulacion.trim()
        : null,
    observacion_anulacion:
      typeof record.observacion_anulacion === "string" &&
      record.observacion_anulacion.trim()
        ? record.observacion_anulacion.trim()
        : null,
  };
}

function normalizeEntregasToRegistros(entregas: unknown): EntregaRegistro[] {
  if (!Array.isArray(entregas) || entregas.length === 0) return [];
  if (isEntregaRegistro(entregas[0])) {
    return entregas
      .map(parseEntregaRegistro)
      .filter((reg): reg is EntregaRegistro => reg !== null);
  }
  return [];
}

/** Convierte entregas (eventos o legacy) a registros, sin perder cantidades ya cargadas. */
function toEntregaRegistrosPreserving(
  entregas: unknown,
  articulos: ArticuloOrdenItem[]
): EntregaRegistro[] {
  if (!Array.isArray(entregas) || entregas.length === 0) return [];

  if (isEntregaRegistro(entregas[0])) {
    return normalizeEntregasToRegistros(entregas);
  }

  const legacyItems: EntregaItemCantidad[] = articulos
    .map((art, idx) => {
      const ent = parseEntregaItem(entregas[idx]);
      const cant = ent.entregadas ?? 0;
      if (cant <= 0 || !art.articulo_id) return null;
      return {
        articulo_id: art.articulo_id,
        cantidad_entregada: cant,
      };
    })
    .filter((item): item is EntregaItemCantidad => item !== null);

  if (legacyItems.length === 0) return [];

  return [
    {
      fc: null,
      rt: null,
      fecha_entrega: null,
      fact_path: "",
      items: legacyItems,
      anulado: false,
      fecha_anulacion: null,
      observacion_anulacion: null,
    },
  ];
}

/** Archivo ya guardado para ese FC: en la factura o en una entrega no anulada. */
function pathArchivoFacturaPrevio(
  fcNumero: number,
  facturas: FacturaOrdenItem[],
  entregas: unknown,
  articulos: ArticuloOrdenItem[]
): string | null {
  const mismaFactura = facturas.find(
    (item) => item.fc === fcNumero && item.path?.trim()
  );
  if (mismaFactura?.path?.trim()) return mismaFactura.path.trim();

  const registros = toEntregaRegistrosPreserving(entregas, articulos).filter(
    (reg) => !reg.anulado && reg.fact_path?.trim()
  );
  const porFc = registros.find((reg) => reg.fc === fcNumero);
  if (porFc?.fact_path.trim()) return porFc.fact_path.trim();

  const usados = new Set(
    facturas
      .map((item) => item.path?.trim())
      .filter((path): path is string => Boolean(path))
  );
  const libres = registros.filter((reg) => !usados.has(reg.fact_path.trim()));
  if (libres.length === 1) return libres[0].fact_path.trim();

  return null;
}

/** Normaliza articulo_id para comparar (espacios en nombres embebidos, ej. "TAMIZ 0.5MM "). */
function normalizeArticuloId(value: unknown): string {
  return String(value ?? "").trim();
}

function getEntregadasAgregadas(
  entregas: unknown,
  articuloId: string,
  index: number
): number {
  if (!Array.isArray(entregas) || entregas.length === 0) return 0;

  if (isEntregaRegistro(entregas[0])) {
    const idNorm = normalizeArticuloId(articuloId);
    let sum = 0;
    for (const raw of entregas) {
      const reg = parseEntregaRegistro(raw);
      if (!reg || reg.anulado) continue;
      let matched = false;
      for (const item of reg.items) {
        if (normalizeArticuloId(item.articulo_id) === idNorm) {
          sum += item.cantidad_entregada;
          matched = true;
        }
      }
      if (!matched && !idNorm && reg.items[index]) {
        sum += reg.items[index].cantidad_entregada;
      }
    }
    return sum;
  }

  return parseEntregaItem(entregas[index]).entregadas ?? 0;
}

function parseDevolucionRegistro(value: unknown): DevolucionRegistro | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const itemsRaw = Array.isArray(record.items) ? record.items : [];
  const items: DevolucionItemCantidad[] = itemsRaw
    .map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const row = item as Record<string, unknown>;
      const articuloId = String(row.articulo_id ?? "").trim();
      const cant = Number(row.cantidad_devuelta ?? row.devueltas ?? 0);
      if (!articuloId || !Number.isFinite(cant) || cant <= 0) return null;
      return { articulo_id: articuloId, cantidad_devuelta: cant };
    })
    .filter((item): item is DevolucionItemCantidad => item !== null);

  const fcRaw = record.fc;
  const rtRaw = record.rt;
  const fc =
    fcRaw === null || fcRaw === undefined || fcRaw === ""
      ? null
      : Number.isFinite(Number(fcRaw))
        ? Number(fcRaw)
        : null;
  const rt =
    rtRaw === null || rtRaw === undefined || rtRaw === ""
      ? null
      : Number.isFinite(Number(rtRaw))
        ? Number(rtRaw)
        : null;

  return {
    fc,
    rt,
    fecha_devolucion:
      typeof record.fecha_devolucion === "string" && record.fecha_devolucion.trim()
        ? record.fecha_devolucion.trim()
        : null,
    fact_path: typeof record.fact_path === "string" ? record.fact_path : "",
    items,
    anulado: record.anulado === true,
    fecha_anulacion:
      typeof record.fecha_anulacion === "string" && record.fecha_anulacion.trim()
        ? record.fecha_anulacion.trim()
        : null,
    observacion_anulacion:
      typeof record.observacion_anulacion === "string" &&
      record.observacion_anulacion.trim()
        ? record.observacion_anulacion.trim()
        : null,
  };
}

function normalizeDevolucionesToRegistros(devoluciones: unknown): DevolucionRegistro[] {
  if (!Array.isArray(devoluciones) || devoluciones.length === 0) return [];
  return devoluciones
    .map(parseDevolucionRegistro)
    .filter((reg): reg is DevolucionRegistro => reg !== null);
}

function getDevueltasAgregadas(
  devoluciones: unknown,
  articuloId: string
): number {
  if (!Array.isArray(devoluciones) || devoluciones.length === 0) return 0;
  const idNorm = normalizeArticuloId(articuloId);
  if (!idNorm) return 0;
  let sum = 0;
  for (const raw of devoluciones) {
    const reg = parseDevolucionRegistro(raw);
    if (!reg || reg.anulado) continue;
    for (const item of reg.items) {
      if (normalizeArticuloId(item.articulo_id) === idNorm) {
        sum += item.cantidad_devuelta;
      }
    }
  }
  return sum;
}

function getEntregaForArticulo(
  entregas: unknown,
  index: number,
  articulo?: ArticuloOrdenItem,
  devoluciones?: unknown
): EntregaOrdenItem {
  const cantidad = Number(articulo?.cantidad) || 0;
  const articuloId = articulo?.articulo_id ?? "";
  const esFormatoEventos =
    Array.isArray(entregas) && entregas.length > 0 && isEntregaRegistro(entregas[0]);

  const devueltas = getDevueltasAgregadas(devoluciones, articuloId);

  if (esFormatoEventos || !Array.isArray(entregas) || entregas.length === 0) {
    const entregadasBrutas = getEntregadasAgregadas(entregas, articuloId, index);
    const entregadas = Math.max(0, entregadasBrutas - devueltas);
    return {
      entregadas,
      pendientes: Math.max(0, cantidad - entregadas),
    };
  }

  const legacy = parseEntregaItem(entregas[index]);
  const entregadasBrutas = legacy.entregadas ?? 0;
  const entregadas = Math.max(0, entregadasBrutas - devueltas);
  return {
    entregadas,
    pendientes:
      legacy.pendientes !== null && devueltas === 0
        ? legacy.pendientes
        : Math.max(0, cantidad - entregadas),
  };
}

function formatCantidadEntrega(value: number | null): string {
  if (value === null) return "—";
  return value.toLocaleString("es-AR");
}

/** `rt` en ordenes_compra es JSONB array numérico (constraint ordenes_compra_rt_numeric_array_chk). */
function coerceRtArray(value: unknown): number[] {
  if (value === null || value === undefined || value === "") return [];

  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "number" && Number.isFinite(item)) return item;
        const n = Number(item);
        return Number.isFinite(n) ? n : null;
      })
      .filter((n): n is number => n !== null);
  }

  if (typeof value === "number" && Number.isFinite(value)) return [value];

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        return coerceRtArray(JSON.parse(trimmed));
      } catch {
        /* seguir */
      }
    }
    const n = Number(trimmed);
    return Number.isFinite(n) ? [n] : [];
  }

  return [];
}

function appendRtToArray(existing: unknown, rt: number | null): number[] {
  const arr = coerceRtArray(existing);
  if (rt === null) return arr;
  return [...arr, rt];
}

function formatRtDisplay(rt: unknown): string | null {
  const arr = coerceRtArray(rt);
  if (arr.length === 0) return null;
  return arr.join(", ");
}

type AbonadoOrden = {
  abonado: boolean;
  fecha: string | null;
};

function parseAbonadoOrden(value: unknown): AbonadoOrden {
  if (value === null || value === undefined || value === "") {
    return { abonado: false, fecha: null };
  }

  // Legacy: solo fecha como string/date
  if (typeof value === "string") {
    const fecha = value.trim().split("T")[0] || null;
    return { abonado: Boolean(fecha), fecha };
  }

  if (typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const fechaRaw = record.fecha ?? record.fecha_abonado;
    const fecha =
      typeof fechaRaw === "string" && fechaRaw.trim()
        ? fechaRaw.trim().split("T")[0]
        : null;
    const checked =
      typeof record.abonado === "boolean"
        ? record.abonado
        : Boolean(fecha);
    return { abonado: checked, fecha: checked ? fecha : null };
  }

  return { abonado: false, fecha: null };
}

function serializeAbonadoOrden(checked: boolean, fecha: string | null): AbonadoOrden {
  const fechaNorm = fecha?.trim() ? fecha.trim().split("T")[0] : null;
  if (!checked) {
    return { abonado: false, fecha: null };
  }
  return { abonado: true, fecha: fechaNorm };
}

/** Estado según entregas netas (entregas − devoluciones): pendiente | entrego_parcial | cumplida */
function computeEstadoDesdeEntregas(
  articulos: ArticuloOrdenItem[],
  entregas: unknown,
  devoluciones?: unknown
): "pendiente" | "entrego_parcial" | "cumplida" {
  if (!articulos.length) return "pendiente";

  let totalEntregadas = 0;
  let totalPendientes = 0;

  articulos.forEach((art, index) => {
    const cantidad = Number(art.cantidad) || 0;
    const entregadasBrutas = getEntregadasAgregadas(
      entregas,
      art.articulo_id ?? "",
      index
    );
    const devueltas = getDevueltasAgregadas(devoluciones, art.articulo_id ?? "");
    const entregadas = Math.max(0, entregadasBrutas - devueltas);
    totalEntregadas += entregadas;
    totalPendientes += Math.max(0, cantidad - entregadas);
  });

  if (totalEntregadas <= 0) return "pendiente";
  if (totalPendientes <= 0) return "cumplida";
  return "entrego_parcial";
}

type LineaPicOrden = {
  tipo: "productivo" | "general";
  pedidoId: string;
  indice: number;
};

function parseLineaPicOrden(articuloId: string): LineaPicOrden | null {
  const match = (articuloId || "").match(/^(productivo|general)-([^-]+)-(\d+)-/);
  if (!match) return null;
  return {
    tipo: match[1] as "productivo" | "general",
    pedidoId: match[2],
    indice: Number(match[3]),
  };
}

function clavePic(linea: LineaPicOrden): string {
  return `${linea.tipo}:${linea.pedidoId}`;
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

/** Estado de entrega de un PIC según cantidades netas de sus artículos comprados. */
function estadoPicDesdeAcumulado(
  totalEntregadas: number,
  totalPendientes: number
): "cumplido" | "entrego parcial" | null {
  if (totalEntregadas <= 0) return null;
  if (totalPendientes <= 0) return "cumplido";
  return "entrego parcial";
}

function estadoPicAlRevertirEntrega(historico: unknown, estadoActual: string): string {
  const entradas = parseHistoricoEstado(historico);
  for (let i = entradas.length - 1; i >= 0; i--) {
    const estado = entradas[i].estado;
    const normalizado = normalizarEstadoPic(estado);
    if (normalizado !== "cumplido" && normalizado !== "entrego parcial") {
      return estado;
    }
  }
  const actual = normalizarEstadoPic(estadoActual);
  if (actual !== "cumplido" && actual !== "entrego parcial") return estadoActual;
  return "aprobado";
}

type AcumuladoLineaPic = { cantidad: number; entregadas: number };

function acumularEntregasPic(
  destino: Map<string, AcumuladoLineaPic>,
  articulos: ArticuloOrdenItem[],
  entregas: unknown,
  devoluciones: unknown,
  picsObjetivo: Set<string>
) {
  articulos.forEach((art, index) => {
    const linea = parseLineaPicOrden(art?.articulo_id || "");
    if (!linea) return;
    const picKey = clavePic(linea);
    if (!picsObjetivo.has(picKey)) return;
    const cantidad = Number(art.cantidad) || 0;
    const entregadasBrutas = getEntregadasAgregadas(entregas, art.articulo_id ?? "", index);
    const devueltas = getDevueltasAgregadas(devoluciones, art.articulo_id ?? "");
    const entregadas = Math.max(0, entregadasBrutas - devueltas);
    const lineaKey = `${picKey}:${linea.indice}`;
    const prev = destino.get(lineaKey);
    if (!prev) {
      destino.set(lineaKey, { cantidad, entregadas });
      return;
    }
    prev.cantidad += cantidad;
    prev.entregadas += entregadas;
  });
}

/**
 * Replica en cada PIC de la orden el avance de sus artículos comprados:
 * entrego parcial si falta cantidad, cumplido si todo lo comprado ya ingresó.
 * Si se anula el ingreso y no queda nada recibido, vuelve al estado anterior.
 */
async function sincronizarEstadoPicsDesdeEntregas(
  supabase: SupabaseClient,
  ordenId: number,
  articulos: ArticuloOrdenItem[],
  entregas: unknown,
  devoluciones: unknown,
  nombreUsuario: string | null
): Promise<void> {
  const pics = new Map<string, LineaPicOrden>();
  for (const art of articulos) {
    const linea = parseLineaPicOrden(art?.articulo_id || "");
    if (!linea) continue;
    pics.set(clavePic(linea), linea);
  }
  if (pics.size === 0) return;

  const picsObjetivo = new Set(pics.keys());
  const acumulado = new Map<string, AcumuladoLineaPic>();
  acumularEntregasPic(acumulado, articulos, entregas, devoluciones, picsObjetivo);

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
      const articulosOtra = Array.isArray(row.articulos)
        ? (row.articulos as ArticuloOrdenItem[])
        : [];
      acumularEntregasPic(
        acumulado,
        articulosOtra,
        row.entregas,
        row.devoluciones,
        picsObjetivo
      );
    }
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  const productivos = [...pics.values()]
    .filter((linea) => linea.tipo === "productivo")
    .map((linea) => linea.pedidoId);
  const generales = [...pics.values()]
    .filter((linea) => linea.tipo === "general")
    .map((linea) => linea.pedidoId);

  const [prodRes, genRes] = await Promise.all([
    productivos.length
      ? supabase
          .from("pedidos_productivos")
          .select("id, estado, historico_estado")
          .in("id", productivos)
      : Promise.resolve({ data: [] as PicEstadoRow[], error: null }),
    generales.length
      ? supabase
          .from("pic")
          .select("id, estado, historico_estado")
          .in("id", generales)
      : Promise.resolve({ data: [] as PicEstadoRow[], error: null }),
  ]);
  if (prodRes.error) throw prodRes.error;
  if (genRes.error) throw genRes.error;

  const actual = new Map<string, PicEstadoRow>();
  for (const row of prodRes.data ?? []) {
    actual.set(`productivo:${String(row.id)}`, row);
  }
  for (const row of genRes.data ?? []) {
    actual.set(`general:${String(row.id)}`, row);
  }

  const pendientes: Promise<void>[] = [];
  for (const [picKey, linea] of pics) {
    const row = actual.get(picKey);
    if (!row) continue;

    let totalEntregadas = 0;
    let totalPendientes = 0;
    for (const [lineaKey, val] of acumulado) {
      if (!lineaKey.startsWith(`${picKey}:`)) continue;
      totalEntregadas += val.entregadas;
      totalPendientes += Math.max(0, val.cantidad - val.entregadas);
    }

    const estadoActual = String(row.estado ?? "");
    const estadoActualNorm = normalizarEstadoPic(estadoActual);
    const calculado = estadoPicDesdeAcumulado(totalEntregadas, totalPendientes);
    let estadoNuevo: string | null = null;
    if (calculado) {
      if (estadoActualNorm !== calculado) estadoNuevo = calculado;
    } else if (
      estadoActualNorm === "cumplido" ||
      estadoActualNorm === "entrego parcial"
    ) {
      const revertido = estadoPicAlRevertirEntrega(row.historico_estado, estadoActual);
      if (normalizarEstadoPic(revertido) !== estadoActualNorm) estadoNuevo = revertido;
    }
    if (!estadoNuevo) continue;

    const historicoNuevo = appendHistoricoEstado(
      row.historico_estado,
      estadoActual,
      estadoNuevo,
      nombreUsuario
    );
    const payload: Record<string, unknown> = { estado: estadoNuevo };
    if (historicoNuevo) payload.historico_estado = historicoNuevo;
    const tabla = linea.tipo === "productivo" ? "pedidos_productivos" : "pic";
    pendientes.push(
      (async () => {
        const { error } = await supabase.from(tabla).update(payload).eq("id", linea.pedidoId);
        if (error) throw error;
      })()
    );
  }

  await Promise.all(pendientes);
}

type PicEstadoRow = {
  id: string | number;
  estado?: string | null;
  historico_estado?: unknown;
};

type DivisaOrden = "USD" | "EUR" | "ARS";

function normalizeDivisa(value: unknown): DivisaOrden {
  const v = String(value ?? "").trim().toUpperCase();
  if (v === "EUR" || v.includes("EUR") || v === "€") return "EUR";
  if (v === "ARS" || v.includes("ARS") || v === "PESO" || v === "$AR") return "ARS";
  if (v === "USD" || v.includes("USD") || v === "U$S" || v === "US$") return "USD";
  return "USD";
}

function formatImporte(amount: number | null | undefined, divisa?: unknown): string {
  const n = typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  return `${normalizeDivisa(divisa)} ${n.toLocaleString("es-AR")}`;
}

/**
 * Arma `entregas` al editar artículos.
 * Si ya hay registros de entrega (eventos), los conserva filtrando ítems.
 * Si es formato legacy, recalcula entregadas/pendientes.
 */
function buildEntregasFromArticulos(
  articulos: ArticuloOrdenItem[],
  articulosPrevios: ArticuloOrdenItem[] | undefined,
  entregasPrevias: unknown
): EntregaRegistro[] | { entregadas: number; pendientes: number }[] {
  const prevArray = Array.isArray(entregasPrevias) ? entregasPrevias : [];

  if (prevArray.length > 0 && isEntregaRegistro(prevArray[0])) {
    const ids = new Set(
      articulos.map((art) => normalizeArticuloId(art.articulo_id)).filter(Boolean)
    );
    return normalizeEntregasToRegistros(prevArray).map((reg) => ({
      ...reg,
      items: reg.items.filter((item) =>
        ids.has(normalizeArticuloId(item.articulo_id))
      ),
    }));
  }

  const entregadasPorArticuloId = new Map<string, number>();

  (articulosPrevios ?? []).forEach((art, index) => {
    if (!art.articulo_id) return;
    const prev = parseEntregaItem(prevArray[index]);
    if (prev.entregadas !== null) {
      entregadasPorArticuloId.set(art.articulo_id, prev.entregadas);
    }
  });

  return articulos.map((articulo, index) => {
    const porId = articulo.articulo_id
      ? entregadasPorArticuloId.get(articulo.articulo_id)
      : undefined;
    const porIndice = parseEntregaItem(prevArray[index]).entregadas;
    const entregadasPrev = porId ?? porIndice ?? 0;

    const cantidad = Number(articulo.cantidad) || 0;
    const entregadas = Math.min(Math.max(0, entregadasPrev), cantidad);
    const pendientes = Math.max(0, cantidad - entregadas);

    return { entregadas, pendientes };
  });
}

interface OrdenCompra {
  id: number;
  noc: number;
  fecha: string;
  cuit: string;
  proveedor: string;
  direccion: string;
  telefono: string;
  email: string;
  estado: string;
  /** Historial de cambios de estado: [{ estado, fecha, nombre? }] */
  historico_estado?: HistoricoEstadoEntry[] | null;
  total: number;
  divisa?: string;
  importe_competencia?: number | null;
  ahorro?: number | null;
  observaciones?: string;
  condicion_pago?: string;
  tipo_pago?: string;
  articulos: ArticuloOrdenItem[];
  /** Registros de entrega [{ fc, rt, fecha_entrega, fact_path, items }] o legacy paralelo. */
  entregas?: unknown;
  /** Registros de devolución [{ fc, rt, fecha_devolucion, fact_path, items }]. */
  devoluciones?: unknown;
  lugar_entrega: string;
  cod_cta?: string;
  sector?: string;
  clasificacion_compra?: string;
  condi_proceso?: string | null;
  fc?: unknown;
  /** JSONB array de remitos, ej. [1001, 1002] */
  rt?: unknown;
  fecha_entrega?: string | null;
  /** Fecha acordada / prometida de entrega */
  fecha_prometida?: string | null;
  /** JSON: { abonado: boolean, fecha: string | null } */
  abonado?: unknown;
  fact_path?: unknown;
  /** JSON: [{ fecha, tipo, numero, path, nombre }] en bucket presupuestos. */
  documentacion?: unknown;
}

interface Proveedor {
  id: number;
  cuitprov: number;
  nombreprov: string;
  direccionprov: string;
  telefonoprov: number;
  emailprov: string;
}

export default function VerOrdenCompraPage() {
  const [orden, setOrden] = useState<OrdenCompra | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showCargarFactura, setShowCargarFactura] = useState(false);
  const [showCargarDocumentacion, setShowCargarDocumentacion] = useState(false);
  const [legajoDescargando, setLegajoDescargando] = useState(false);
  const [legajoError, setLegajoError] = useState<string | null>(null);
  const [editData, setEditData] = useState({
    noc: '',
    proveedor: '',
    cuit: '',
    direccion: '',
    telefono: '',
    email: '',
    estado: '',
    observaciones: '',
    condicion_pago: '',
    tipo_pago: '',
    lugar_entrega: '',
    cod_cta: '',
    sector: '',
    clasificacion_compra: '',
    fecha_entrega: '',
    fecha_prometida: '',
    divisa: 'USD',
    articulos: [] as ArticuloOrdenItem[]
  });
  const [editFacturas, setEditFacturas] = useState<FacturaOrdenItem[]>([]);
  const [nuevaFacturaFc, setNuevaFacturaFc] = useState('');
  const [nuevaFacturaFecha, setNuevaFacturaFecha] = useState('');
  const [nuevaFacturaMonto, setNuevaFacturaMonto] = useState('');
  const [nuevaFacturaFile, setNuevaFacturaFile] = useState<File | null>(null);
  const [nuevaFacturaFileInputKey, setNuevaFacturaFileInputKey] = useState(0);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [proveedoresFiltrados, setProveedoresFiltrados] = useState<Proveedor[]>([]);
  const [busquedaProveedor, setBusquedaProveedor] = useState('');
  const [saving, setSaving] = useState(false);
  const [facturaUploading, setFacturaUploading] = useState(false);
  const [facturaEliminando, setFacturaEliminando] = useState<number | null>(null);
  const [facturaUploadError, setFacturaUploadError] = useState<string | null>(null);
  const [facturaViewUrls, setFacturaViewUrls] = useState<Record<string, string>>({});
  const [docFecha, setDocFecha] = useState("");
  const [docTipo, setDocTipo] = useState("");
  const [docNumero, setDocNumero] = useState("");
  const [docUploading, setDocUploading] = useState(false);
  const [docEliminando, setDocEliminando] = useState<number | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [docViewUrls, setDocViewUrls] = useState<Record<string, string>>({});
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userRol, setUserRol] = useState<string | null>(null);
  const [accessLoaded, setAccessLoaded] = useState(false);
  const [printSinImportes, setPrintSinImportes] = useState(false);
  const [showArticuloModal, setShowArticuloModal] = useState(false);
  const [nuevoArticulo, setNuevoArticulo] = useState({
    articulo_nombre: '',
    cantidad: 1,
    precio_unitario: '0',
    descuento: '0'
  });
  const [showCatalogoModal, setShowCatalogoModal] = useState(false);
  const [catalogoForm, setCatalogoForm] = useState(catalogoArticuloVacio);
  const [catalogoEncontrado, setCatalogoEncontrado] = useState<ArticuloCatalogoOrden | null>(null);
  const [catalogoResultados, setCatalogoResultados] = useState<ArticuloCatalogoOrden[]>([]);
  const [catalogoBuscando, setCatalogoBuscando] = useState(false);
  const [catalogoError, setCatalogoError] = useState<string | null>(null);
  const [showPicModal, setShowPicModal] = useState(false);
  const [picArticulos, setPicArticulos] = useState<ArticuloPicTomable[]>([]);
  const [picBusqueda, setPicBusqueda] = useState("");
  const [picLoading, setPicLoading] = useState(false);
  const [picError, setPicError] = useState<string | null>(null);
  const [actualizandoPrecios, setActualizandoPrecios] = useState(false);
  const [precioEdicion, setPrecioEdicion] = useState<Record<string, string>>({});
  const [cantidadEdicion, setCantidadEdicion] = useState<Record<string, string>>({});
  const [descuentoEdicion, setDescuentoEdicion] = useState<Record<string, string>>({});
  const [showEntregaModal, setShowEntregaModal] = useState(false);
  const [entregaForm, setEntregaForm] = useState({
    fc: "",
    rt: "",
    fecha_entrega: "",
  });
  const [entregaCantidades, setEntregaCantidades] = useState<Record<string, string>>({});
  const [entregaFile, setEntregaFile] = useState<File | null>(null);
  const [entregaSaving, setEntregaSaving] = useState(false);
  const [entregaError, setEntregaError] = useState<string | null>(null);
  const [showVerEntregasModal, setShowVerEntregasModal] = useState(false);
  const [verEntregasLoading, setVerEntregasLoading] = useState(false);
  const [anularEntregaIndex, setAnularEntregaIndex] = useState<number | null>(null);
  const [anularEntregaObservacion, setAnularEntregaObservacion] = useState("");
  const [anularEntregaSaving, setAnularEntregaSaving] = useState(false);
  const [anularEntregaError, setAnularEntregaError] = useState<string | null>(null);
  const [showDevolucionModal, setShowDevolucionModal] = useState(false);
  const [devolucionForm, setDevolucionForm] = useState({
    fc: "",
    rt: "",
    fecha_devolucion: "",
  });
  const [devolucionCantidades, setDevolucionCantidades] = useState<Record<string, string>>({});
  const [devolucionFile, setDevolucionFile] = useState<File | null>(null);
  const [devolucionSaving, setDevolucionSaving] = useState(false);
  const [devolucionError, setDevolucionError] = useState<string | null>(null);
  const [showVerDevolucionesModal, setShowVerDevolucionesModal] = useState(false);
  const [verDevolucionesLoading, setVerDevolucionesLoading] = useState(false);
  const [anularDevolucionIndex, setAnularDevolucionIndex] = useState<number | null>(null);
  const [anularDevolucionObservacion, setAnularDevolucionObservacion] = useState("");
  const [anularDevolucionSaving, setAnularDevolucionSaving] = useState(false);
  const [anularDevolucionError, setAnularDevolucionError] = useState<string | null>(null);
  const [abonadoChecked, setAbonadoChecked] = useState(false);
  const [fechaAbonadoInput, setFechaAbonadoInput] = useState("");
  const [abonadoSaving, setAbonadoSaving] = useState(false);
  const [abonadoError, setAbonadoError] = useState<string | null>(null);
  const [estadoSaving, setEstadoSaving] = useState(false);
  const [estadoError, setEstadoError] = useState<string | null>(null);
  const params = useParams();
  const router = useRouter();
  const supabase = createClient();
  const canEdit = canEditAsAdmin(userEmail, userRol);
  const canCambiarEstado =
    canEdit || isAprobEmail(userEmail, userRol);
  const canCargarEntrega = canCargarEntregaOrdenes(userEmail, userRol);
  const canViewImportes =
    accessLoaded && canViewImportesOrdenesCompra(userEmail, userRol);

  const enriquecerArticulosOrden = useCallback(
    async (articulos: ArticuloOrdenItem[]): Promise<ArticuloOrdenItem[]> => {
      if (articulos.length === 0) return articulos;

      const codints = [
        ...new Set(articulos.map((a) => a.codint).filter(Boolean)),
      ] as string[];
      const nombres = [
        ...new Set(
          articulos.map((a) => a.articulo_nombre?.trim()).filter(Boolean)
        ),
      ] as string[];

      const codProvPorCodint = new Map<string, string>();
      const codProvPorNombre = new Map<string, string>();
      const codintPorNombre = new Map<string, string>();
      const descPorCodint = new Map<string, string>();
      const descPorNombre = new Map<string, string>();
      const presPorCodint = new Map<string, string>();
      const presPorNombre = new Map<string, string>();

      if (codints.length > 0) {
        const { data } = await supabase
          .from("articulos")
          .select("codint, articulo, codprovsug, descripcion, presentacion")
          .in("codint", codints);
        (data ?? []).forEach((row) => {
          codProvPorCodint.set(row.codint, row.codprovsug ?? "");
          if (row.descripcion) descPorCodint.set(row.codint, row.descripcion);
          if (row.presentacion) presPorCodint.set(row.codint, row.presentacion);
        });
      }

      if (nombres.length > 0) {
        const { data } = await supabase
          .from("articulos")
          .select("codint, articulo, codprovsug, descripcion, presentacion")
          .in("articulo", nombres);
        (data ?? []).forEach((row) => {
          codProvPorNombre.set(row.articulo, row.codprovsug ?? "");
          if (row.codint) codintPorNombre.set(row.articulo, row.codint);
          if (row.descripcion) descPorNombre.set(row.articulo, row.descripcion);
          if (row.presentacion) presPorNombre.set(row.articulo, row.presentacion);
        });
      }

      return articulos.map((art) => {
        const codint =
          art.codint?.trim() ||
          codintPorNombre.get(art.articulo_nombre) ||
          null;
        const descripcion =
          art.descripcion?.trim() ||
          (codint ? descPorCodint.get(codint) : undefined) ||
          descPorNombre.get(art.articulo_nombre) ||
          null;
        const presentacion =
          art.presentacion?.trim() ||
          (codint ? presPorCodint.get(codint) : undefined) ||
          presPorNombre.get(art.articulo_nombre) ||
          null;
        const codprovsug =
          art.codprovsug?.trim() ||
          (codint ? codProvPorCodint.get(codint) : undefined) ||
          codProvPorNombre.get(art.articulo_nombre) ||
          null;

        return { ...art, codint, descripcion, presentacion, codprovsug };
      });
    },
    [supabase]
  );

  const fetchOrden = useCallback(async (id: number) => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from("ordenes_compra")
        .select("*")
        .eq("id", id)
        .single();

      if (error) throw error;

      const articulosEnriquecidos = await enriquecerArticulosOrden(
        (data.articulos as ArticuloOrdenItem[]) || []
      );
      setOrden({
        ...data,
        divisa: normalizeDivisa(data.divisa),
        articulos: articulosEnriquecidos,
      });
      const abonadoParsed = parseAbonadoOrden(data.abonado);
      setAbonadoChecked(abonadoParsed.abonado);
      setFechaAbonadoInput(abonadoParsed.fecha ?? "");
      setAbonadoError(null);
    } catch (err) {
      console.error("Error fetching orden:", err);
      setError("Error al cargar la orden de compra");
    } finally {
      setLoading(false);
    }
  }, [supabase, enriquecerArticulosOrden]);

  const fetchProveedores = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("proveedor")
        .select("*");

      if (error) throw error;
      setProveedores(data || []);
    } catch (err) {
      console.error("Error fetching proveedores:", err);
    }
  }, [supabase]);

  const filtrarProveedores = useCallback(() => {
    if (!busquedaProveedor.trim()) {
      setProveedoresFiltrados(proveedores);
      return;
    }

    const terminoBusqueda = busquedaProveedor.toLowerCase().trim();
    
    const proveedoresFiltrados = proveedores.filter(proveedor => 
      proveedor.cuitprov.toString().includes(terminoBusqueda) ||
      proveedor.nombreprov.toLowerCase().includes(terminoBusqueda)
    );
    
    setProveedoresFiltrados(proveedoresFiltrados);
  }, [busquedaProveedor, proveedores]);

  useEffect(() => {
    if (params.id) {
      fetchOrden(Number(params.id));
    }
    fetchProveedores();
    void supabase.auth.getUser().then(async ({ data }) => {
      const user = data.user;
      setUserEmail(user?.email ?? null);
      if (user) {
        const rol = await fetchUserRolByUuid(supabase, user.id);
        setUserRol(rol);
      }
      setAccessLoaded(true);
    });
  }, [params.id, fetchOrden, fetchProveedores, supabase]);

  // Efecto para filtrar proveedores cuando cambia la búsqueda
  useEffect(() => {
    filtrarProveedores();
  }, [filtrarProveedores]);

  useEffect(() => {
    const resetPrintMode = () => setPrintSinImportes(false);
    window.addEventListener("afterprint", resetPrintMode);
    return () => window.removeEventListener("afterprint", resetPrintMode);
  }, []);

  useEffect(() => {
    if (!showCatalogoModal) return;
    const term = catalogoForm.codint.trim();
    if (term.length < 1) {
      setCatalogoResultados([]);
      setCatalogoBuscando(false);
      return;
    }

    if (
      catalogoEncontrado &&
      (catalogoEncontrado.codint ?? "").trim().toLowerCase() === term.toLowerCase()
    ) {
      setCatalogoResultados([]);
      setCatalogoBuscando(false);
      return;
    }

    let cancelled = false;
    setCatalogoBuscando(true);
    const timer = setTimeout(async () => {
      const codigo = term.replace(/%/g, "");
      const { data, error: searchError } = await supabase
        .from("articulos")
        .select("id, codint, articulo, descripcion, presentacion, codprovsug, costunit, descuento")
        .ilike("codint", `%${codigo}%`)
        .limit(12);

      if (cancelled) return;
      setCatalogoBuscando(false);
      if (searchError) {
        console.error("Error buscando artículo por codint:", searchError);
        setCatalogoResultados([]);
        setCatalogoError("No se pudo buscar en la tabla de artículos.");
        return;
      }

      const rows = (data as ArticuloCatalogoOrden[]) || [];
      const exacto =
        rows.length === 1 &&
        (rows[0].codint ?? "").trim().toLowerCase() === term.toLowerCase()
          ? rows[0]
          : null;

      if (exacto) {
        if (catalogoEncontrado?.id !== exacto.id) {
          setCatalogoEncontrado(exacto);
          setCatalogoForm((form) => ({
            ...form,
            precio_unitario: exacto.costunit != null ? String(exacto.costunit) : "0",
            descuento: exacto.descuento != null ? String(exacto.descuento) : "0",
          }));
        }
        setCatalogoResultados([]);
        setCatalogoError(null);
        return;
      }

      setCatalogoResultados(rows);
      if (
        catalogoEncontrado &&
        (catalogoEncontrado.codint ?? "").trim().toLowerCase() !== term.toLowerCase()
      ) {
        setCatalogoEncontrado(null);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [catalogoForm.codint, catalogoEncontrado?.id, showCatalogoModal, supabase]);

  useEffect(() => {
    if (!orden) {
      setFacturaViewUrls({});
      return;
    }
    const facturas = parseFacturasFromOrden(orden);
    const paths = facturas
      .map((item) => item.path)
      .filter((path): path is string => Boolean(path));
    if (paths.length === 0) {
      setFacturaViewUrls({});
      return;
    }
    let cancelled = false;
    void loadFacturaViewUrls(supabase, paths).then((urls) => {
      if (!cancelled) setFacturaViewUrls(urls);
    });
    return () => {
      cancelled = true;
    };
  }, [orden, supabase]);

  useEffect(() => {
    if (!orden) {
      setDocViewUrls({});
      return;
    }
    const paths = parseDocumentacionOrden(orden.documentacion).map((item) => item.path);
    if (paths.length === 0) {
      setDocViewUrls({});
      return;
    }
    let cancelled = false;
    void Promise.all(
      paths.map(async (path) => [path, await getPresupuestoViewUrl(supabase, path)] as const)
    ).then((pairs) => {
      if (cancelled) return;
      const urls: Record<string, string> = {};
      pairs.forEach(([path, url]) => {
        if (url) urls[path] = url;
      });
      setDocViewUrls(urls);
    });
    return () => {
      cancelled = true;
    };
  }, [orden, supabase]);

  // Sincronizar divisa de la orden con todos los artículos cuando cambia
  useEffect(() => {
    if (showEditModal && editData.articulos.length > 0) {
      const divisaOrden = normalizeDivisa(editData.divisa);
      const tieneOtroDivisa = editData.articulos.some(a => normalizeDivisa(a.divisa) !== divisaOrden);
      if (tieneOtroDivisa) {
        setEditData(prev => ({
          ...prev,
          divisa: divisaOrden,
          articulos: prev.articulos.map(a => ({
            ...a,
            divisa: divisaOrden
          }))
        }));
      }
    }
  }, [editData.divisa, showEditModal]);

  const ESTADOS_ORDEN = {
    pendiente: { color: "bg-yellow-100 text-yellow-800", text: "Pendiente" },
    necesita_autorizacion_de_finanzas: {
      color: "bg-red-100 text-red-800",
      text: "Necesita autorizacion de finanzas",
    },
    aprobada: { color: "bg-green-100 text-green-800", text: "Aprobada" },
    autorizada_por_finanzas: {
      color: "bg-emerald-100 text-emerald-800",
      text: "Autorizada por finanzas",
    },
    rechazada: { color: "bg-red-100 text-red-800", text: "Rechazada" },
    cumplida: { color: "bg-blue-100 text-blue-800", text: "Cumplida" },
    entrego_parcial: { color: "bg-orange-100 text-orange-800", text: "Entregó Parcial" },
    anulado: { color: "bg-red-100 text-red-800", text: "Anulado" },
  } as const;

  const ESTADOS_CAMBIO_RAPIDO = [
    {
      value: "autorizada_por_finanzas",
      label: "Autorizada por finanzas",
    },
    { value: "rechazada", label: "Rechazada" },
  ] as const;

  const handleCambiarEstado = async (nuevoEstado: string) => {
    if (!orden || estadoSaving || orden.estado === nuevoEstado) return;
    setEstadoSaving(true);
    setEstadoError(null);
    try {
      let nombreUsuario: string | null = null;
      try {
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (!userError && userData.user) {
          const { data: perfil, error: perfilError } = await supabase
            .from("usuarios")
            .select("nombre")
            .eq("uuid", userData.user.id)
            .single();
          if (!perfilError && perfil?.nombre) {
            nombreUsuario = perfil.nombre;
          } else {
            nombreUsuario = userData.user.email || null;
          }
        }
      } catch (err) {
        console.error("Error obteniendo usuario para historico_estado:", err);
        nombreUsuario = userEmail;
      }

      const historicoNuevo = appendHistoricoEstado(
        orden.historico_estado,
        orden.estado,
        nuevoEstado,
        nombreUsuario
      );

      const updatePayload: Record<string, unknown> = { estado: nuevoEstado };
      if (historicoNuevo) {
        updatePayload.historico_estado = historicoNuevo;
      }

      const { error: updateError } = await supabase
        .from("ordenes_compra")
        .update(updatePayload)
        .eq("id", orden.id);

      if (updateError) {
        console.error("Error actualizando estado:", updateError);
        setEstadoError(
          getSupabaseErrorMessage(updateError) ||
            "No se pudo actualizar el estado"
        );
        return;
      }

      setOrden((prev) =>
        prev
          ? {
              ...prev,
              estado: nuevoEstado,
              ...(historicoNuevo
                ? { historico_estado: historicoNuevo }
                : {}),
            }
          : prev
      );

      if (nuevoEstado === "pendiente") {
        try {
          await confirmarPicsAfectados(
            supabase,
            (orden.articulos || []).map((art) => art.articulo_id),
            nombreUsuario
          );
        } catch (picErr) {
          console.error("No se pudo confirmar el PIC:", picErr);
          setEstadoError(
            "La orden pasó a pendiente, pero no se pudo pasar a confirmado el PIC relacionado"
          );
        }
      }
    } catch (err) {
      console.error("Error cambiando estado:", err);
      setEstadoError("No se pudo actualizar el estado");
    } finally {
      setEstadoSaving(false);
    }
  };

  const getEstadoText = (estado: string) =>
    ESTADOS_ORDEN[estado as keyof typeof ESTADOS_ORDEN]?.text ?? ESTADOS_ORDEN.pendiente.text;

  const getEstadoBadge = (estado: string) => {
    const estadoInfo = ESTADOS_ORDEN[estado as keyof typeof ESTADOS_ORDEN] || ESTADOS_ORDEN.pendiente;
    return (
      <>
        <Badge className={`${estadoInfo.color} print-estado-badge`}>{estadoInfo.text}</Badge>
        <span className="hidden print-estado-text">{estadoInfo.text}</span>
      </>
    );
  };

  const formatFechaOrden = (fecha: string, compact = false) => {
    const d = new Date(fecha);
    if (compact) {
      return d.toLocaleDateString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    }
    return d.toLocaleDateString("es-AR", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const formatDateLocal = (dateStr: string | null | undefined) => {
    if (!dateStr) return '';
    const parts = dateStr.split('T')[0].split('-');
    if (parts.length !== 3) return '';
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) return '';
    return new Date(year, month, day).toLocaleDateString('es-AR');
  };

  const descargarDatosFactura = () => {
    if (!orden) return;

    const facturas = parseFacturasFromOrden(orden).filter((item) => item.fc !== null);
    const remitosEntrega = normalizeEntregasToRegistros(orden.entregas)
      .filter((reg) => !reg.anulado && reg.rt != null)
      .map((reg) => reg.rt as number);
    const remitos = [...new Set([...coerceRtArray(orden.rt), ...remitosEntrega])];
    const pics = [
      ...new Set(
        (orden.articulos || [])
          .map((art) => parsePicFromArticuloId(art.articulo_id || "").pedidoId)
          .filter((id): id is string => Boolean(id))
      ),
    ];
    const condicionProceso = orden.condi_proceso
      ? CONDICION_PROCESO_LABELS[
          orden.condi_proceso as keyof typeof CONDICION_PROCESO_LABELS
        ] ?? orden.condi_proceso
      : "";

    const filasOrigen = facturas.length > 0 ? facturas : [null];
    const filas = filasOrigen.map((factura) => ({
      Proveedor: orden.proveedor ?? "",
      Factura: factura?.fc ?? "",
      Remito: remitos.join(", "),
      Monto:
        canViewImportes && factura?.monto != null && Number.isFinite(factura.monto)
          ? factura.monto
          : "",
      "Condición de pago": orden.condicion_pago ?? "",
      "Fecha de factura": formatDateLocal(factura?.fecha),
      "Código de cuenta": orden.cod_cta ?? "",
      "Número OC": orden.noc,
      PIC: pics.join(", "),
      "Condición de proceso": condicionProceso,
      Sector: orden.sector ? etiquetaSector(orden.sector) : "",
    }));

    const ws = XLSX.utils.json_to_sheet(filas);
    ws["!cols"] = [
      { wch: 36 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 28 },
      { wch: 22 },
      { wch: 32 },
      { wch: 12 },
      { wch: 16 },
      { wch: 22 },
      { wch: 22 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Datos de factura");
    XLSX.writeFile(wb, `datos-factura-oc-${orden.noc}.xlsx`);
  };

  const descargarArticulosOrden = () => {
    if (!orden) return;

    const filas = (orden.articulos || []).map((item) => {
      const parsed = parsePicFromArticuloId(item.articulo_id || "");
      const pic =
        parsed.tipo === "sin-pic"
          ? "Sin PIC"
          : extractPicDisplayNumber(item.articulo_id || "");
      const precioConDescuento = calcularPrecioConDescuento(
        item.precio_unitario,
        item.descuento
      );
      const numero = (valor: number) => (Number.isFinite(valor) ? valor : 0);

      return {
        PIC: pic,
        OC: orden.noc,
        Artículo: item.articulo_nombre ?? "",
        Descripción: item.descripcion?.trim() ?? "",
        Presentación: item.presentacion?.trim() ?? "",
        "Código del proveedor": item.codprovsug?.trim() ?? "",
        "Código interno": item.codint?.trim() ?? "",
        Cantidad: numero(item.cantidad),
        "Precio unitario": canViewImportes ? numero(item.precio_unitario) : "",
        Descuento: canViewImportes ? numero(item.descuento ?? 0) : "",
        "Precio con descuento": canViewImportes ? numero(precioConDescuento) : "",
        Subtotal: canViewImportes ? numero(getRowTotal(item)) : "",
        Moneda: canViewImportes ? normalizeDivisa(orden.divisa) : "",
      };
    });

    const encabezados = [
      "PIC",
      "OC",
      "Artículo",
      "Descripción",
      "Presentación",
      "Código del proveedor",
      "Código interno",
      "Cantidad",
      "Precio unitario",
      "Descuento",
      "Precio con descuento",
      "Subtotal",
      "Moneda",
    ];
    const ws =
      filas.length > 0
        ? XLSX.utils.json_to_sheet(filas)
        : XLSX.utils.aoa_to_sheet([encabezados]);
    ws["!cols"] = [
      { wch: 10 },
      { wch: 12 },
      { wch: 36 },
      { wch: 40 },
      { wch: 22 },
      { wch: 24 },
      { wch: 16 },
      { wch: 12 },
      { wch: 18 },
      { wch: 12 },
      { wch: 22 },
      { wch: 18 },
      { wch: 12 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Artículos");
    XLSX.writeFile(wb, `articulos-oc-${orden.noc}.xlsx`);
  };

  const formatDateForInput = (dateStr: string | null | undefined) => {
    if (!dateStr) return '';
    return dateStr.split('T')[0];
  };

  const persistFechaAbonado = async (checked: boolean, fecha: string | null) => {
    if (!orden) return;
    setAbonadoSaving(true);
    setAbonadoError(null);
    try {
      const payload = serializeAbonadoOrden(checked, fecha);
      const { error: updateError } = await supabase
        .from("ordenes_compra")
        .update({ abonado: payload })
        .eq("id", orden.id);

      if (updateError) {
        setAbonadoError(getSupabaseErrorMessage(updateError));
        return;
      }

      setOrden((prev) =>
        prev ? { ...prev, abonado: payload } : prev
      );
    } catch (err) {
      console.error("Error guardando abonado:", err);
      setAbonadoError(getSupabaseErrorMessage(err));
    } finally {
      setAbonadoSaving(false);
    }
  };

  const handleToggleAbonado = async (checked: boolean) => {
    setAbonadoChecked(checked);
    setAbonadoError(null);
    if (!checked) {
      setFechaAbonadoInput("");
      await persistFechaAbonado(false, null);
      return;
    }
    // Al activar, si ya hay fecha la guarda; si no, espera a que elijan una
    if (fechaAbonadoInput) {
      await persistFechaAbonado(true, fechaAbonadoInput);
    }
  };

  const handleFechaAbonadoChange = async (value: string) => {
    setFechaAbonadoInput(value);
    setAbonadoError(null);
    if (!value) return;
    setAbonadoChecked(true);
    await persistFechaAbonado(true, value);
  };

  const calcularPrecioConDescuento = (precio: number, descuento?: number) => {
    const descuentoNormalizado = Math.min(Math.max(descuento ?? 0, 0), 100);
    return precio - (precio * descuentoNormalizado) / 100;
  };

  const getRowTotal = (item: ArticuloOrdenItem) => {
    const precioConDescuento = calcularPrecioConDescuento(
      item.precio_unitario,
      item.descuento
    );
    return typeof item.total === "number" && !Number.isNaN(item.total)
      ? item.total
      : item.cantidad * precioConDescuento;
  };

  const handleActualizarPrecios = async () => {
    if (!orden || actualizandoPrecios) return;
    if (!window.confirm("Seguro actualizar precios si/no")) return;

    const articulos = orden.articulos || [];
    if (articulos.length === 0) {
      window.alert("La orden no tiene artículos.");
      return;
    }

    const parseNumeroArticulo = (value: unknown): number | null => {
      if (value === null || value === undefined || value === "") return null;
      const n =
        typeof value === "number"
          ? value
          : Number(String(value).trim().replace(",", "."));
      return Number.isFinite(n) ? n : null;
    };

    setActualizandoPrecios(true);
    try {
      const codints = [
        ...new Set(articulos.map((item) => item.codint?.trim()).filter(Boolean)),
      ] as string[];
      const nombres = [
        ...new Set(
          articulos.map((item) => item.articulo_nombre?.trim()).filter(Boolean)
        ),
      ] as string[];

      const porCodint = new Map<string, { costunit: number; descuento: number }>();
      const porNombre = new Map<string, { costunit: number; descuento: number }>();

      const guardarPrecio = (row: {
        codint?: string | null;
        articulo?: string | null;
        costunit?: unknown;
        descuento?: unknown;
      }) => {
        const costunit = parseNumeroArticulo(row.costunit);
        if (costunit === null) return;
        const precio = {
          costunit,
          descuento: parseNumeroArticulo(row.descuento) ?? 0,
        };
        if (row.codint?.trim()) porCodint.set(row.codint.trim(), precio);
        if (row.articulo?.trim()) porNombre.set(row.articulo.trim(), precio);
      };

      if (codints.length > 0) {
        const { data, error: fetchError } = await supabase
          .from("articulos")
          .select("codint, articulo, costunit, descuento")
          .in("codint", codints);
        if (fetchError) throw fetchError;
        (data ?? []).forEach(guardarPrecio);
      }

      const nombresFaltantes = nombres.filter((nombre) => !porNombre.has(nombre));
      if (nombresFaltantes.length > 0) {
        const { data, error: fetchError } = await supabase
          .from("articulos")
          .select("codint, articulo, costunit, descuento")
          .in("articulo", nombresFaltantes);
        if (fetchError) throw fetchError;
        (data ?? []).forEach(guardarPrecio);
      }

      const sinPrecio: string[] = [];
      let actualizados = 0;
      const articulosNuevos = articulos.map((item) => {
        const precio =
          (item.codint?.trim() ? porCodint.get(item.codint.trim()) : undefined) ||
          porNombre.get(item.articulo_nombre?.trim() || "");
        if (!precio) {
          sinPrecio.push(item.articulo_nombre || item.codint || "artículo");
          return item;
        }
        actualizados += 1;
        const costunitcdesc = calcularPrecioConDescuento(
          precio.costunit,
          precio.descuento
        );
        return {
          ...item,
          precio_unitario: precio.costunit,
          descuento: precio.descuento,
          costunitcdesc,
          total: item.cantidad * costunitcdesc,
        };
      });

      if (actualizados === 0) {
        window.alert(
          "No se encontró precio en la tabla de artículos para los ítems de esta orden."
        );
        return;
      }

      const total = articulosNuevos.reduce(
        (sum, item) => sum + (Number(item.total) || 0),
        0
      );
      const payload: Record<string, unknown> = {
        articulos: articulosNuevos,
        total,
      };
      if (typeof orden.importe_competencia === "number") {
        payload.ahorro = orden.importe_competencia - total;
      }

      const { error: updateError } = await supabase
        .from("ordenes_compra")
        .update(payload)
        .eq("id", orden.id);
      if (updateError) throw updateError;

      setOrden((prev) =>
        prev
          ? {
              ...prev,
              articulos: articulosNuevos,
              total,
              ...(typeof payload.ahorro === "number" ? { ahorro: payload.ahorro } : {}),
            }
          : prev
      );
      setEditData((prev) => ({ ...prev, articulos: articulosNuevos }));

      if (sinPrecio.length > 0) {
        window.alert(
          `Se actualizaron ${actualizados} precios. Sin precio en artículos: ${sinPrecio.join(", ")}`
        );
      }
    } catch (err) {
      console.error("Error actualizando precios:", err);
      window.alert(
        `No se pudieron actualizar los precios: ${getSupabaseErrorMessage(err)}`
      );
    } finally {
      setActualizandoPrecios(false);
    }
  };

  const handleOpenEntregaModal = () => {
    if (!orden) return;
    const cantidades: Record<string, string> = {};
    (orden.articulos || []).forEach((art) => {
      cantidades[art.articulo_id] = "";
    });
    setEntregaForm({ fc: "", rt: "", fecha_entrega: "" });
    setEntregaCantidades(cantidades);
    setEntregaFile(null);
    setEntregaError(null);
    setShowEntregaModal(true);
  };

  const handleCloseEntregaModal = () => {
    setShowEntregaModal(false);
    setEntregaForm({ fc: "", rt: "", fecha_entrega: "" });
    setEntregaCantidades({});
    setEntregaFile(null);
    setEntregaError(null);
  };

  const handleOpenVerEntregasModal = async () => {
    if (!orden) return;
    setShowVerEntregasModal(true);
    setVerEntregasLoading(true);
    setAnularEntregaError(null);
    setAnularEntregaIndex(null);
    setAnularEntregaObservacion("");
    try {
      const registros = toEntregaRegistrosPreserving(
        orden.entregas,
        orden.articulos || []
      );
      const paths = registros
        .map((reg) => reg.fact_path)
        .filter((path): path is string => Boolean(path?.trim()));
      if (paths.length > 0) {
        const urls = await loadFacturaViewUrls(supabase, paths);
        setFacturaViewUrls((prev) => ({ ...prev, ...urls }));
      }
    } catch (err) {
      console.error("Error cargando URLs de entregas:", err);
    } finally {
      setVerEntregasLoading(false);
    }
  };

  const replicarEstadoPics = async (
    articulos: ArticuloOrdenItem[],
    entregas: unknown,
    devoluciones: unknown
  ) => {
    if (!orden) return;
    try {
      const nombreUsuario = await fetchCurrentUserNombre(supabase);
      await sincronizarEstadoPicsDesdeEntregas(
        supabase,
        orden.id,
        articulos,
        entregas,
        devoluciones,
        nombreUsuario
      );
    } catch (err) {
      console.error("No se pudo replicar el estado en el PIC:", err);
      setEstadoError(
        `La orden se actualizó, pero no se pudo cambiar el estado del PIC: ${getSupabaseErrorMessage(err)}`
      );
    }
  };

  const confirmarPicsDeLaOrden = async (articulos: ArticuloOrdenItem[]) => {
    if (!orden) return;
    try {
      const nombreUsuario = await fetchCurrentUserNombre(supabase);
      await confirmarPicsAfectados(
        supabase,
        articulos.map((art) => art.articulo_id),
        nombreUsuario
      );
    } catch (err) {
      console.error("No se pudo confirmar el PIC:", err);
      setEstadoError(
        `La orden pasó a pendiente, pero no se pudo pasar a confirmado el PIC: ${getSupabaseErrorMessage(err)}`
      );
    }
  };

  const aplicarEstadoPics = async (
    estadoOc: string,
    articulos: ArticuloOrdenItem[],
    entregas: unknown,
    devoluciones: unknown
  ) => {
    if (estadoOc === "pendiente") {
      await confirmarPicsDeLaOrden(articulos);
      return;
    }
    await replicarEstadoPics(articulos, entregas, devoluciones);
  };

  const handleAnularEntrega = async (index: number) => {
    if (!orden) return;

    setAnularEntregaError(null);

    const observacion = anularEntregaObservacion.trim();
    if (!observacion) {
      setAnularEntregaError(
        "Debe escribir una observación para anular la entrega."
      );
      return;
    }

    setAnularEntregaSaving(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) {
        setAnularEntregaError("Debe iniciar sesión para anular la entrega.");
        return;
      }

      const { data: ordenDb, error: fetchError } = await supabase
        .from("ordenes_compra")
        .select("entregas, articulos, devoluciones")
        .eq("id", orden.id)
        .single();

      if (fetchError) {
        setAnularEntregaError(
          `No se pudo leer la orden: ${getSupabaseErrorMessage(fetchError)}`
        );
        return;
      }

      const articulosBase =
        (orden.articulos?.length ? orden.articulos : (ordenDb.articulos as ArticuloOrdenItem[])) ||
        [];
      const entregasPrevias = toEntregaRegistrosPreserving(
        ordenDb.entregas ?? orden.entregas,
        articulosBase
      );

      if (index < 0 || index >= entregasPrevias.length) {
        setAnularEntregaError("No se encontró el registro de entrega.");
        return;
      }

      const objetivo = entregasPrevias[index];
      if (objetivo.anulado) {
        setAnularEntregaError("Esta entrega ya está anulada.");
        return;
      }

      // Simular anulación y validar que no queden menos entregadas que devoluciones
      const entregasSimuladas = entregasPrevias.map((reg, i) =>
        i === index
          ? {
              ...reg,
              anulado: true,
              fecha_anulacion: new Date().toISOString().slice(0, 10),
              observacion_anulacion: observacion,
            }
          : reg
      );
      const devolucionesActuales = ordenDb.devoluciones ?? orden.devoluciones;

      for (const art of articulosBase) {
        const artIndex = articulosBase.findIndex((a) => a.articulo_id === art.articulo_id);
        const entregadasTrasAnular = getEntregadasAgregadas(
          entregasSimuladas,
          art.articulo_id,
          artIndex
        );
        const devueltas = getDevueltasAgregadas(devolucionesActuales, art.articulo_id);
        if (devueltas > entregadasTrasAnular) {
          setAnularEntregaError(
            `No se puede anular: "${art.articulo_nombre}" quedaría con ${entregadasTrasAnular} entregadas y ${devueltas} ya devueltas. Anule primero las devoluciones correspondientes.`
          );
          return;
        }
      }

      const estadoEntrega = computeEstadoDesdeEntregas(
        articulosBase,
        entregasSimuladas,
        devolucionesActuales
      );

      const { error: updateError } = await supabase
        .from("ordenes_compra")
        .update({
          entregas: entregasSimuladas,
          estado: estadoEntrega,
        })
        .eq("id", orden.id);

      if (updateError) {
        setAnularEntregaError(
          `No se pudo anular la entrega: ${getSupabaseErrorMessage(updateError)}`
        );
        return;
      }

      setOrden((prev) =>
        prev
          ? {
              ...prev,
              entregas: entregasSimuladas,
              estado: estadoEntrega,
            }
          : prev
      );
      await aplicarEstadoPics(
        estadoEntrega,
        articulosBase,
        entregasSimuladas,
        devolucionesActuales
      );
      setAnularEntregaIndex(null);
      setAnularEntregaObservacion("");
    } catch (err) {
      console.error("Error anulando entrega:", err);
      setAnularEntregaError(getSupabaseErrorMessage(err));
    } finally {
      setAnularEntregaSaving(false);
    }
  };

  const handleOpenDevolucionModal = () => {
    if (!orden) return;
    const cantidades: Record<string, string> = {};
    (orden.articulos || []).forEach((art) => {
      cantidades[art.articulo_id] = "";
    });
    setDevolucionForm({ fc: "", rt: "", fecha_devolucion: "" });
    setDevolucionCantidades(cantidades);
    setDevolucionFile(null);
    setDevolucionError(null);
    setShowDevolucionModal(true);
  };

  const handleCloseDevolucionModal = () => {
    setShowDevolucionModal(false);
    setDevolucionForm({ fc: "", rt: "", fecha_devolucion: "" });
    setDevolucionCantidades({});
    setDevolucionFile(null);
    setDevolucionError(null);
  };

  const handleOpenVerDevolucionesModal = async () => {
    if (!orden) return;
    setShowVerDevolucionesModal(true);
    setVerDevolucionesLoading(true);
    setAnularDevolucionError(null);
    setAnularDevolucionIndex(null);
    setAnularDevolucionObservacion("");
    try {
      const registros = normalizeDevolucionesToRegistros(orden.devoluciones);
      const paths = registros
        .map((reg) => reg.fact_path)
        .filter((path): path is string => Boolean(path?.trim()));
      if (paths.length > 0) {
        const urls = await loadFacturaViewUrls(supabase, paths);
        setFacturaViewUrls((prev) => ({ ...prev, ...urls }));
      }
    } catch (err) {
      console.error("Error cargando URLs de devoluciones:", err);
    } finally {
      setVerDevolucionesLoading(false);
    }
  };

  const handleAnularDevolucion = async (index: number) => {
    if (!orden) return;

    setAnularDevolucionError(null);

    const observacion = anularDevolucionObservacion.trim();
    if (!observacion) {
      setAnularDevolucionError(
        "Debe escribir una observación para anular la devolución."
      );
      return;
    }

    setAnularDevolucionSaving(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) {
        setAnularDevolucionError("Debe iniciar sesión para anular la devolución.");
        return;
      }

      const { data: ordenDb, error: fetchError } = await supabase
        .from("ordenes_compra")
        .select("entregas, articulos, devoluciones")
        .eq("id", orden.id)
        .single();

      if (fetchError) {
        setAnularDevolucionError(
          `No se pudo leer la orden: ${getSupabaseErrorMessage(fetchError)}`
        );
        return;
      }

      const articulosBase =
        (orden.articulos?.length ? orden.articulos : (ordenDb.articulos as ArticuloOrdenItem[])) ||
        [];
      const devolucionesPrevias = normalizeDevolucionesToRegistros(
        ordenDb.devoluciones ?? orden.devoluciones
      );

      if (index < 0 || index >= devolucionesPrevias.length) {
        setAnularDevolucionError("No se encontró el registro de devolución.");
        return;
      }

      const objetivo = devolucionesPrevias[index];
      if (objetivo.anulado) {
        setAnularDevolucionError("Esta devolución ya está anulada.");
        return;
      }

      const devolucionesFinal = devolucionesPrevias.map((reg, i) =>
        i === index
          ? {
              ...reg,
              anulado: true,
              fecha_anulacion: new Date().toISOString().slice(0, 10),
              observacion_anulacion: observacion,
            }
          : reg
      );

      const estadoEntrega = computeEstadoDesdeEntregas(
        articulosBase,
        ordenDb.entregas ?? orden.entregas,
        devolucionesFinal
      );

      const { error: updateError } = await supabase
        .from("ordenes_compra")
        .update({
          devoluciones: devolucionesFinal,
          estado: estadoEntrega,
        })
        .eq("id", orden.id);

      if (updateError) {
        setAnularDevolucionError(
          `No se pudo anular la devolución: ${getSupabaseErrorMessage(updateError)}`
        );
        return;
      }

      setOrden((prev) =>
        prev
          ? {
              ...prev,
              devoluciones: devolucionesFinal,
              estado: estadoEntrega,
            }
          : prev
      );
      await aplicarEstadoPics(
        estadoEntrega,
        articulosBase,
        ordenDb.entregas ?? orden.entregas,
        devolucionesFinal
      );
      setAnularDevolucionIndex(null);
      setAnularDevolucionObservacion("");
    } catch (err) {
      console.error("Error anulando devolución:", err);
      setAnularDevolucionError(getSupabaseErrorMessage(err));
    } finally {
      setAnularDevolucionSaving(false);
    }
  };

  const handleGuardarDevolucion = async () => {
    if (!orden) return;

    setDevolucionError(null);

    const fcTrim = devolucionForm.fc.trim();
    const rtTrim = devolucionForm.rt.trim();
    const fecha = devolucionForm.fecha_devolucion.trim();

    let fcNumero: number | null = null;
    if (fcTrim) {
      fcNumero = parseInt(fcTrim, 10);
      if (!Number.isFinite(fcNumero)) {
        setDevolucionError("La factura debe ser un número válido.");
        return;
      }
    }

    let rtNumero: number | null = null;
    if (rtTrim) {
      rtNumero = parseInt(rtTrim, 10);
      if (!Number.isFinite(rtNumero)) {
        setDevolucionError("El remito debe ser un número válido.");
        return;
      }
    }

    if (fcNumero === null && rtNumero === null) {
      setDevolucionError(
        "Debe cargar al menos un documento: número de factura o número de remito."
      );
      return;
    }

    if (!fecha) {
      setDevolucionError("Ingrese la fecha de devolución.");
      return;
    }

    if (!devolucionFile) {
      setDevolucionError("Adjunte el documento escaneado (PDF, JPG o PNG).");
      return;
    }

    const fileExt = devolucionFile.name.split(".").pop()?.toLowerCase() || "";
    if (!/^(pdf|jpg|jpeg|png)$/i.test(fileExt)) {
      setDevolucionError("Formato no permitido. Use PDF, JPG o PNG.");
      return;
    }

    const items: DevolucionItemCantidad[] = [];
    for (const art of orden.articulos || []) {
      const raw = (devolucionCantidades[art.articulo_id] ?? "").trim();
      if (!raw) continue;
      const cant = Number(raw);
      if (!Number.isFinite(cant) || cant < 0) {
        setDevolucionError(`Cantidad inválida para "${art.articulo_nombre}".`);
        return;
      }
      if (cant === 0) continue;

      const artIndex = (orden.articulos || []).findIndex(
        (a) => a.articulo_id === art.articulo_id
      );
      const entregaNeta = getEntregaForArticulo(
        orden.entregas,
        artIndex,
        art,
        orden.devoluciones
      );
      const maxDevolver = entregaNeta.entregadas ?? 0;
      if (cant > maxDevolver) {
        setDevolucionError(
          `"${art.articulo_nombre}": no puede devolver ${cant}. Entregadas netas: ${maxDevolver}.`
        );
        return;
      }

      items.push({
        articulo_id: normalizeArticuloId(art.articulo_id),
        cantidad_devuelta: cant,
      });
    }

    if (items.length === 0) {
      setDevolucionError("Indique al menos una cantidad a devolver mayor a 0.");
      return;
    }

    setDevolucionSaving(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) {
        setDevolucionError("Debe iniciar sesión para cargar la devolución.");
        return;
      }

      const { data: ordenDb, error: fetchError } = await supabase
        .from("ordenes_compra")
        .select("fc, fact_path, rt, entregas, articulos, devoluciones")
        .eq("id", orden.id)
        .single();

      if (fetchError) {
        setDevolucionError(
          `No se pudo leer la orden actual: ${getSupabaseErrorMessage(fetchError)}`
        );
        return;
      }

      const articulosBase =
        (orden.articulos?.length ? orden.articulos : (ordenDb.articulos as ArticuloOrdenItem[])) ||
        [];
      const devolucionesPrevias = normalizeDevolucionesToRegistros(
        ordenDb.devoluciones ?? orden.devoluciones
      );

      const storagePath = getFacturaStoragePathUnique(orden.id, fileExt);
      const contentType =
        fileExt === "pdf"
          ? "application/pdf"
          : devolucionFile.type || `image/${fileExt === "jpg" ? "jpeg" : fileExt}`;

      try {
        await uploadFacturaRaw(supabase, storagePath, devolucionFile, contentType);
      } catch (uploadErr) {
        setDevolucionError(
          `No se pudo subir el documento: ${getSupabaseErrorMessage(uploadErr)}`
        );
        return;
      }

      // Siempre persistir el adjunto en fact_path (FC o, si no hay, RT como nro. de documento)
      const docNumero = fcNumero ?? rtNumero;
      const facturasExistentes = parseFacturasFromOrden({
        fc: ordenDb.fc ?? orden.fc,
        fact_path: ordenDb.fact_path ?? orden.fact_path,
      }).filter((f) => f.fc !== null && f.path);

      const facturasMerged =
        docNumero !== null
          ? [...facturasExistentes, { fc: docNumero, path: storagePath }]
          : facturasExistentes;
      const facturasPayload = buildFacturasUpdatePayload(orden, facturasMerged);

      const nuevoRegistro: DevolucionRegistro = {
        fc: fcNumero,
        rt: rtNumero,
        fecha_devolucion: fecha,
        fact_path: storagePath,
        items,
        anulado: false,
        fecha_anulacion: null,
        observacion_anulacion: null,
      };

      const devolucionesFinal: DevolucionRegistro[] = [
        ...devolucionesPrevias,
        nuevoRegistro,
      ];
      const rtArray = appendRtToArray(ordenDb.rt ?? orden.rt, rtNumero);
      const estadoEntrega = computeEstadoDesdeEntregas(
        articulosBase,
        ordenDb.entregas ?? orden.entregas,
        devolucionesFinal
      );

      const updatePayload = {
        fc: facturasPayload.fc,
        fact_path: facturasPayload.fact_path,
        rt: rtArray,
        devoluciones: devolucionesFinal,
        estado: estadoEntrega,
      };

      const { error: updateError } = await supabase
        .from("ordenes_compra")
        .update(updatePayload)
        .eq("id", orden.id);

      if (updateError) {
        setDevolucionError(
          `El documento se subió, pero no se guardó la devolución: ${getSupabaseErrorMessage(updateError)}`
        );
        return;
      }

      const pathKey = getFacturaPathKey(storagePath) ?? storagePath;
      const viewUrl =
        (await getFacturaViewUrl(supabase, storagePath)) ??
        getFacturaPublicUrl(storagePath);
      if (viewUrl) {
        setFacturaViewUrls((prev) => ({ ...prev, [pathKey]: viewUrl }));
      }

      setOrden((prev) =>
        prev
          ? {
              ...prev,
              fc: facturasPayload.fc,
              fact_path: facturasPayload.fact_path,
              rt: rtArray,
              devoluciones: devolucionesFinal,
              estado: estadoEntrega,
            }
          : prev
      );
      await aplicarEstadoPics(
        estadoEntrega,
        articulosBase,
        ordenDb.entregas ?? orden.entregas,
        devolucionesFinal
      );

      handleCloseDevolucionModal();
    } catch (err) {
      console.error("Error guardando devolución:", err);
      setDevolucionError(getSupabaseErrorMessage(err));
    } finally {
      setDevolucionSaving(false);
    }
  };

  const handleGuardarEntrega = async () => {
    if (!orden) return;

    setEntregaError(null);

    const fcTrim = entregaForm.fc.trim();
    const rtTrim = entregaForm.rt.trim();
    const fecha = entregaForm.fecha_entrega.trim();

    let fcNumero: number | null = null;
    if (fcTrim) {
      fcNumero = parseInt(fcTrim, 10);
      if (!Number.isFinite(fcNumero)) {
        setEntregaError("La factura debe ser un número válido.");
        return;
      }
    }

    let rtNumero: number | null = null;
    if (rtTrim) {
      rtNumero = parseInt(rtTrim, 10);
      if (!Number.isFinite(rtNumero)) {
        setEntregaError("El remito debe ser un número válido.");
        return;
      }
    }

    if (fcNumero === null && rtNumero === null) {
      setEntregaError(
        "Debe cargar al menos un documento de recepción: número de factura o número de remito."
      );
      return;
    }

    if (!fecha) {
      setEntregaError("Ingrese la fecha de entrega.");
      return;
    }

    // Admin puede registrar recepción sin adjunto; el resto debe cargar documento.
    if (!entregaFile && !canEdit) {
      setEntregaError("Adjunte el documento escaneado (PDF, JPG o PNG).");
      return;
    }

    let fileExt = "";
    if (entregaFile) {
      fileExt = entregaFile.name.split(".").pop()?.toLowerCase() || "";
      if (!/^(pdf|jpg|jpeg|png)$/i.test(fileExt)) {
        setEntregaError("Formato no permitido. Use PDF, JPG o PNG.");
        return;
      }
    }

    const items: EntregaItemCantidad[] = [];
    for (const art of orden.articulos || []) {
      const raw = (entregaCantidades[art.articulo_id] ?? "").trim();
      if (!raw) continue;
      const cant = Number(raw);
      if (!Number.isFinite(cant) || cant < 0) {
        setEntregaError(`Cantidad inválida para "${art.articulo_nombre}".`);
        return;
      }
      if (cant === 0) continue;

      const yaEntregadas = getEntregadasAgregadas(
        orden.entregas,
        art.articulo_id,
        (orden.articulos || []).findIndex((a) => a.articulo_id === art.articulo_id)
      );
      const yaDevueltas = getDevueltasAgregadas(orden.devoluciones, art.articulo_id);
      const entregadasNetas = Math.max(0, yaEntregadas - yaDevueltas);
      const pendiente = Math.max(0, (Number(art.cantidad) || 0) - entregadasNetas);
      if (cant > pendiente) {
        setEntregaError(
          `"${art.articulo_nombre}": no puede entregar ${cant}. Pendiente: ${pendiente}.`
        );
        return;
      }

      items.push({
        articulo_id: normalizeArticuloId(art.articulo_id),
        cantidad_entregada: cant,
      });
    }

    if (items.length === 0) {
      setEntregaError("Indique al menos una cantidad entregada mayor a 0.");
      return;
    }

    setEntregaSaving(true);
    let paso = "inicio";
    try {
      paso = "sesión";
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        setEntregaError("Debe iniciar sesión para cargar la entrega.");
        return;
      }

      // Leer data actual de la DB para no pisar entregas/facturas/remitos previos
      paso = "lectura de orden";
      const { data: ordenDb, error: fetchError } = await supabase
        .from("ordenes_compra")
        .select("fc, fact_path, rt, fecha_entrega, entregas, articulos, devoluciones")
        .eq("id", orden.id)
        .single();

      if (fetchError) {
        setEntregaError(
          `No se pudo leer la orden actual: ${getSupabaseErrorMessage(fetchError)}`
        );
        return;
      }

      const articulosBase =
        (orden.articulos?.length ? orden.articulos : (ordenDb.articulos as ArticuloOrdenItem[])) ||
        [];
      const entregasPrevias = toEntregaRegistrosPreserving(
        ordenDb.entregas ?? orden.entregas,
        articulosBase
      );

      let storagePath = "";
      if (entregaFile) {
        paso = "subida de documento";
        storagePath = getFacturaStoragePathUnique(orden.id, fileExt);
        const contentType =
          fileExt === "pdf"
            ? "application/pdf"
            : entregaFile.type || `image/${fileExt === "jpg" ? "jpeg" : fileExt}`;

        await uploadFacturaRaw(supabase, storagePath, entregaFile, contentType);
      }

      const facturasExistentes = parseFacturasFromOrden({
        fc: ordenDb.fc ?? orden.fc,
        fact_path: ordenDb.fact_path ?? orden.fact_path,
      }).filter((f) => f.fc !== null && f.path);

      // Acumular facturas solo si hay FC y documento adjunto
      const facturasMerged =
        fcNumero !== null && storagePath
          ? [...facturasExistentes, { fc: fcNumero, path: storagePath }]
          : facturasExistentes;
      const facturasPayload = buildFacturasUpdatePayload(orden, facturasMerged);

      const nuevoRegistro: EntregaRegistro = {
        fc: fcNumero,
        rt: rtNumero,
        fecha_entrega: fecha,
        fact_path: storagePath,
        items,
        anulado: false,
        fecha_anulacion: null,
        observacion_anulacion: null,
      };

      const entregasFinal: EntregaRegistro[] = [...entregasPrevias, nuevoRegistro];
      const rtArray = appendRtToArray(ordenDb.rt ?? orden.rt, rtNumero);
      const estadoEntrega = computeEstadoDesdeEntregas(
        articulosBase,
        entregasFinal,
        ordenDb.devoluciones ?? orden.devoluciones
      );

      const updatePayload = {
        fc: facturasPayload.fc,
        fact_path: facturasPayload.fact_path,
        rt: rtArray,
        fecha_entrega: fecha,
        entregas: entregasFinal,
        estado: estadoEntrega,
      };

      paso = "guardado de entrega";
      const { error: updateError } = await supabase
        .from("ordenes_compra")
        .update(updatePayload)
        .eq("id", orden.id)
        .select("id")
        .maybeSingle();

      if (updateError) {
        setEntregaError(
          storagePath
            ? `El documento se subió, pero no se guardó la entrega: ${getSupabaseErrorMessage(updateError)}`
            : `No se pudo guardar la entrega: ${getSupabaseErrorMessage(updateError)}`
        );
        return;
      }

      if (storagePath) {
        paso = "url del documento";
        try {
          const pathKey = getFacturaPathKey(storagePath) ?? storagePath;
          const viewUrl =
            (await getFacturaViewUrl(supabase, storagePath)) ??
            getFacturaPublicUrl(storagePath);
          if (viewUrl) {
            setFacturaViewUrls((prev) => ({ ...prev, [pathKey]: viewUrl }));
          }
        } catch (urlErr) {
          // La entrega ya quedó guardada; no abortar por fallar la URL firmada.
          console.warn("Entrega guardada; no se pudo generar URL del documento:", urlErr);
        }
      }

      setOrden((prev) =>
        prev
          ? {
              ...prev,
              fc: facturasPayload.fc,
              fact_path: facturasPayload.fact_path,
              rt: rtArray,
              fecha_entrega: fecha,
              entregas: entregasFinal,
              estado: estadoEntrega,
            }
          : prev
      );
      await aplicarEstadoPics(
        estadoEntrega,
        articulosBase,
        entregasFinal,
        ordenDb.devoluciones ?? orden.devoluciones
      );

      handleCloseEntregaModal();
    } catch (err) {
      console.error(`Error guardando entrega (paso: ${paso}):`, err);
      setEntregaError(`Error en ${paso}: ${getSupabaseErrorMessage(err)}`);
    } finally {
      setEntregaSaving(false);
    }
  };

  const handleOpenEditModal = () => {
    if (orden) {
      setEditData({
        noc: orden.noc.toString(),
        proveedor: orden.proveedor,
        cuit: orden.cuit,
        direccion: orden.direccion,
        telefono: orden.telefono,
        email: orden.email || '',
        estado: orden.estado,
        observaciones: orden.observaciones || '',
        condicion_pago: orden.condicion_pago || '',
        tipo_pago: orden.tipo_pago || '',
        lugar_entrega:
          orden.lugar_entrega === "Parque industrial ruta 6, lote 26, Los Cardales"
            ? "Parque industrial ruta 6, lote 26, Los Cardales horario lun a vie de 8 a 16 hrs"
            : orden.lugar_entrega === "Gascon 74 Boulogne horario 8 a 16 hrs"
              ? "Gascon 74 Boulogne horario lun a vie de 8 a 16 hrs"
              : orden.lugar_entrega,
        cod_cta: orden.cod_cta || '',
        sector: orden.sector || '',
        clasificacion_compra: orden.clasificacion_compra || '',
        fecha_entrega: formatDateForInput(orden.fecha_entrega),
        fecha_prometida: formatDateForInput(orden.fecha_prometida),
        divisa: normalizeDivisa(orden.divisa),
        articulos: (orden.articulos || []).map((item) => ({
          ...item,
          divisa: normalizeDivisa(orden.divisa),
          costunitcdesc:
            item.costunitcdesc ??
            calcularPrecioConDescuento(item.precio_unitario, item.descuento),
        }))
      });
      setEditFacturas(parseFacturasFromOrden(orden));
      setNuevaFacturaFc('');
      setBusquedaProveedor('');
      setPrecioEdicion({});
      setCantidadEdicion({});
      setDescuentoEdicion({});
      setShowEditModal(true);
    }
  };

  const handleCloseEditModal = () => {
    setShowEditModal(false);
    setEditData({ 
      noc: '', 
      proveedor: '', 
      cuit: '', 
      direccion: '', 
      telefono: '', 
      email: '',
      estado: '',
      observaciones: '',
      condicion_pago: '',
      tipo_pago: '',
      lugar_entrega: '',
      cod_cta: '',
      sector: '',
      clasificacion_compra: '',
      fecha_entrega: '',
      fecha_prometida: '',
      divisa: 'USD',
      articulos: []
    });
    setEditFacturas([]);
    setNuevaFacturaFc('');
    setNuevaFacturaFecha('');
    setNuevaFacturaMonto('');
    setNuevaFacturaFile(null);
    setNuevaFacturaFileInputKey((key) => key + 1);
    setBusquedaProveedor('');
    setFacturaUploadError(null);
    setPrecioEdicion({});
    setCantidadEdicion({});
    setDescuentoEdicion({});
  };

  const persistirFacturas = async (facturas: FacturaOrdenItem[]) => {
    if (!orden) return { error: new Error("Orden no disponible") };

    const incompletas = findFacturasIncompletas(facturas);
    if (incompletas.length > 0) {
      return {
        error: new Error(
          "Cada factura debe tener número FC e imagen. Complete o quite las facturas incompletas."
        ),
      };
    }

    const updatePayload = buildFacturasUpdatePayload(orden, facturas);
    const { error: updateError } = await supabase
      .from("ordenes_compra")
      .update(updatePayload)
      .eq("id", orden.id);

    if (updateError) {
      console.error("DB update facturas error:", updateError, "payload:", updatePayload);
      return { error: updateError };
    }

    const savedPayload = updatePayload;

    const facturasGuardadas = parseFacturasFromOrden({
      fc: savedPayload.fc,
      fact_path: savedPayload.fact_path,
    });
    setEditFacturas(facturasGuardadas);
    setOrden((prev) =>
      prev
        ? {
            ...prev,
            fc: savedPayload.fc,
            fact_path: savedPayload.fact_path,
          }
        : prev
    );
    return { error: null };
  };

  const limpiarFormFactura = () => {
    setNuevaFacturaFc("");
    setNuevaFacturaFecha("");
    setNuevaFacturaMonto("");
    setNuevaFacturaFile(null);
    setNuevaFacturaFileInputKey((key) => key + 1);
  };

  const handleGuardarFactura = async () => {
    if (!orden) return;

    if (!nuevaFacturaFc.trim()) {
      setFacturaUploadError("Debe ingresar el número de factura (FC).");
      return;
    }

    const fcNumero = parseInt(nuevaFacturaFc.trim(), 10);
    if (!Number.isFinite(fcNumero)) {
      setFacturaUploadError("Ingrese un número de factura válido.");
      return;
    }

    if (!nuevaFacturaFecha.trim()) {
      setFacturaUploadError("Debe ingresar la fecha de factura.");
      return;
    }

    const montoFactura = Number(nuevaFacturaMonto.trim().replace(",", "."));
    if (!nuevaFacturaMonto.trim() || !Number.isFinite(montoFactura) || montoFactura < 0) {
      setFacturaUploadError("Debe ingresar el monto total de la factura.");
      return;
    }

    const facturasBase = showEditModal ? editFacturas : parseFacturasFromOrden(orden);
    const archivo = nuevaFacturaFile;
    let fileExt = "";
    if (archivo) {
      fileExt = archivo.name.split(".").pop()?.toLowerCase() || "jpg";
      if (!/^(jpg|jpeg|png|gif|webp|bmp|pdf)$/i.test(fileExt)) {
        setFacturaUploadError("Formato no permitido. Use JPG, PNG, WEBP, GIF, BMP o PDF.");
        return;
      }
    }

    const pathPrevio = pathArchivoFacturaPrevio(
      fcNumero,
      facturasBase,
      orden.entregas,
      orden.articulos || []
    );
    if (!archivo && !pathPrevio) {
      setFacturaUploadError(
        "No hay un archivo previo de esta factura en la entrega. Adjunte el PDF o la imagen."
      );
      return;
    }

    setFacturaUploading(true);
    setFacturaUploadError(null);

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) {
        setFacturaUploadError("Debe iniciar sesión para guardar la factura.");
        return;
      }

      let storagePath = pathPrevio;
      if (archivo) {
        storagePath = getFacturaStoragePathUnique(orden.id, fileExt);
        const contentType =
          fileExt === "pdf"
            ? "application/pdf"
            : archivo.type || `image/${fileExt === "jpg" ? "jpeg" : fileExt}`;
        await uploadFacturaRaw(supabase, storagePath, archivo, contentType);
      }

      if (!storagePath?.trim()) {
        setFacturaUploadError(
          "No hay un archivo previo de esta factura en la entrega. Adjunte el PDF o la imagen."
        );
        return;
      }

      const existenteIndex = facturasBase.findIndex((item) => item.fc === fcNumero);
      const facturaGuardada: FacturaOrdenItem = {
        fc: fcNumero,
        path: storagePath,
        fecha: nuevaFacturaFecha,
        monto: montoFactura,
      };
      const facturasActualizadas: FacturaOrdenItem[] =
        existenteIndex >= 0
          ? facturasBase.map((item, index) =>
              index === existenteIndex ? { ...item, ...facturaGuardada } : item
            )
          : [...facturasBase, facturaGuardada];

      const { error: persistError } = await persistirFacturas(facturasActualizadas);
      if (persistError) {
        console.error("DB update facturas error:", persistError);
        setFacturaUploadError(
          archivo
            ? `La imagen se subió, pero no se guardó en la orden: ${getSupabaseErrorMessage(persistError)}.`
            : `No se pudo guardar la factura: ${getSupabaseErrorMessage(persistError)}.`
        );
        return;
      }

      const pathKey = getFacturaPathKey(storagePath) ?? storagePath;
      const viewUrl =
        (await getFacturaViewUrl(supabase, storagePath)) ??
        getFacturaPublicUrl(storagePath);
      if (viewUrl) {
        setFacturaViewUrls((prev) => ({ ...prev, [pathKey]: viewUrl }));
      }
      limpiarFormFactura();
    } catch (err) {
      console.error("Error guardando factura:", err);
      setFacturaUploadError(getSupabaseErrorMessage(err));
    } finally {
      setFacturaUploading(false);
    }
  };

  const handleQuitarFactura = async (index: number) => {
    const facturasActualizadas = editFacturas.filter((_, i) => i !== index);
    setFacturaUploadError(null);
    const { error } = await persistirFacturas(facturasActualizadas);
    if (error) {
      setFacturaUploadError(
        `No se pudo quitar la factura: ${getSupabaseErrorMessage(error)}`
      );
    }
  };

  const handleEliminarFactura = async (index: number) => {
    if (!orden) return;
    const actuales = parseFacturasFromOrden(orden);
    const factura = actuales[index];
    if (!factura) return;

    const label = factura.fc != null ? `la factura FC ${factura.fc}` : `la factura ${index + 1}`;
    if (!window.confirm(`¿Eliminar ${label}?`)) return;

    setFacturaEliminando(index);
    setFacturaUploadError(null);
    const { error } = await persistirFacturas(actuales.filter((_, i) => i !== index));
    if (error) {
      setFacturaUploadError(
        `No se pudo eliminar la factura: ${getSupabaseErrorMessage(error)}`
      );
    }
    setFacturaEliminando(null);
  };

  const handleSubirDocumentacion = async (file: File) => {
    if (!orden) return;
    setDocUploading(true);
    setDocError(null);
    try {
      const { storagePath } = await uploadDocumentacionOrden(supabase, orden.id, file);
      const actuales = parseDocumentacionOrden(orden.documentacion);
      const nuevo: DocumentoOrdenItem = {
        fecha: /^\d{4}-\d{2}-\d{2}/.test(docFecha) ? docFecha.slice(0, 10) : null,
        tipo: docTipo.trim() || null,
        numero: docNumero.trim() || null,
        path: storagePath,
        nombre: file.name.trim() || null,
      };
      const documentacion = [...actuales, nuevo];
      const { error: updateError } = await supabase
        .from("ordenes_compra")
        .update({ documentacion })
        .eq("id", orden.id);
      if (updateError) {
        const msg = getSupabaseErrorMessage(updateError);
        const faltaColumna = /documentacion/i.test(msg) && /column|schema cache/i.test(msg);
        setDocError(
          faltaColumna
            ? "El archivo se subió, pero falta la columna documentacion. Ejecute una vez database/add_documentacion_ordenes_compra.sql en Supabase."
            : `El archivo se subió, pero no se guardó en la orden: ${msg}`
        );
        return;
      }
      setOrden((prev) => (prev ? { ...prev, documentacion } : prev));
      const viewUrl = await getPresupuestoViewUrl(supabase, storagePath);
      if (viewUrl) setDocViewUrls((prev) => ({ ...prev, [storagePath]: viewUrl }));
      setDocFecha("");
      setDocTipo("");
      setDocNumero("");
    } catch (err) {
      console.error("Error subiendo documentación:", err);
      setDocError(getSupabaseErrorMessage(err));
    } finally {
      setDocUploading(false);
    }
  };

  const handleEliminarDocumentacion = async (index: number) => {
    if (!orden) return;
    const actuales = parseDocumentacionOrden(orden.documentacion);
    const doc = actuales[index];
    if (!doc) return;
    const label = doc.tipo || doc.nombre || `el documento ${index + 1}`;
    if (!window.confirm(`¿Eliminar ${label}?`)) return;

    setDocEliminando(index);
    setDocError(null);
    const documentacion = actuales.filter((_, i) => i !== index);
    const { error: updateError } = await supabase
      .from("ordenes_compra")
      .update({ documentacion })
      .eq("id", orden.id);
    if (updateError) {
      setDocError(`No se pudo eliminar el documento: ${getSupabaseErrorMessage(updateError)}`);
    } else {
      setOrden((prev) => (prev ? { ...prev, documentacion } : prev));
    }
    setDocEliminando(null);
  };

  const handleActualizarFcFactura = (index: number, value: string) => {
    setEditFacturas((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        const fc = value.trim() ? parseInt(value.trim(), 10) : null;
        return {
          ...item,
          fc: fc !== null && Number.isFinite(fc) ? fc : null,
        };
      })
    );
  };

  const handleSeleccionarProveedor = (proveedor: Proveedor) => {
    setEditData({
      ...editData,
      proveedor: proveedor.nombreprov,
      cuit: proveedor.cuitprov.toString(),
      direccion: proveedor.direccionprov,
      telefono: proveedor.telefonoprov.toString(),
      email: proveedor.emailprov
    });
    setBusquedaProveedor(proveedor.nombreprov);
  };

  const actualizarArticulosSupabase = async (
    articulos: typeof editData.articulos,
    proveedor: string
  ) => {
    let updateUsuario: string | null = null;
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (!userError && userData.user) {
        const { data: perfil, error: perfilError } = await supabase
          .from("usuarios")
          .select("nombre")
          .eq("uuid", userData.user.id)
          .single();
        if (!perfilError && perfil?.nombre) {
          updateUsuario = perfil.nombre;
        } else {
          updateUsuario = userData.user.email || null;
        }
      }
    } catch (err) {
      console.error("Error obteniendo usuario para update_usuario:", err);
    }

    const resultados = await Promise.all(
      articulos.map(async (item) => {
        const nombreArticulo = item.articulo_nombre?.trim();
        if (!nombreArticulo) {
          return { error: null };
        }
        const payload = {
          costunit: item.precio_unitario,
          descuento: item.descuento ?? 0,
          costunitcdesc: calcularPrecioConDescuento(
            item.precio_unitario,
            item.descuento ?? 0
          ),
          divisa: normalizeDivisa(item.divisa),
          ultimo_prov: proveedor || null,
          update_usuario: updateUsuario,
          updated_at: new Date().toISOString(),
        };
        const codintArticulo = item.codint?.trim();
        if (codintArticulo) {
          const { data: byCodint, error: codintError } = await supabase
            .from("articulos")
            .select("id")
            .eq("codint", codintArticulo)
            .limit(1)
            .maybeSingle();

          if (codintError) {
            return { error: codintError };
          }

          if (byCodint?.id) {
            const { error: updateError } = await supabase
              .from("articulos")
              .update(payload)
              .eq("id", byCodint.id);
            return { error: updateError ?? null };
          }
        }

        const { data: exactMatch, error: exactError } = await supabase
          .from("articulos")
          .select("id")
          .or(`codint.eq.${nombreArticulo},articulo.eq.${nombreArticulo}`)
          .limit(1)
          .maybeSingle();

        if (exactError) {
          return { error: exactError };
        }

        if (exactMatch?.id) {
          const { error: updateError } = await supabase
            .from("articulos")
            .update(payload)
            .eq("id", exactMatch.id);
          if (updateError) {
            return { error: updateError };
          }
          return { error: null };
        }

        const { data: ilikeMatch, error: ilikeError } = await supabase
          .from("articulos")
          .select("id")
          .ilike("articulo", nombreArticulo)
          .limit(1)
          .maybeSingle();

        if (ilikeError) {
          return { error: ilikeError };
        }

        if (ilikeMatch?.id) {
          const { error: updateError } = await supabase
            .from("articulos")
            .update(payload)
            .eq("id", ilikeMatch.id);
          if (updateError) {
            return { error: updateError };
          }
        }

        return { error: null };
      })
    );

    const errorActualizacion = resultados.find((res) => res.error)?.error;
    if (errorActualizacion) {
      throw errorActualizacion;
    }
  };

  const handleSaveEdit = async () => {
    if (!orden) return;

    try {
      setSaving(true);

      const incompletas = findFacturasIncompletas(editFacturas);
      if (incompletas.length > 0) {
        setFacturaUploadError(
          "Cada factura debe tener número FC e imagen. Complete o quite las facturas incompletas."
        );
        return;
      }

      const divisaOrden = normalizeDivisa(editData.divisa);
      const esAnulado = editData.estado === "anulado";

      const articulosActualizados = editData.articulos.map((item) => {
        if (esAnulado) {
          return {
            ...item,
            divisa: divisaOrden,
            // Conservar cantidad de la orden; montos a 0
            precio_unitario: 0,
            descuento: 0,
            costunitcdesc: 0,
            total: 0,
          };
        }
        return {
          ...item,
          divisa: divisaOrden,
          costunitcdesc: calcularPrecioConDescuento(item.precio_unitario, item.descuento),
          total: getRowTotal(item),
        };
      });
      const totalOrden = esAnulado
        ? 0
        : articulosActualizados.reduce((sum, item) => sum + item.total, 0);

      const facturasPayload = buildFacturasUpdatePayload(orden, editFacturas);

      const entregas = esAnulado
        ? articulosActualizados.map(() => ({
            entregadas: 0,
            pendientes: 0,
          }))
        : buildEntregasFromArticulos(
            articulosActualizados,
            orden.articulos,
            orden.entregas
          );

      let nombreUsuarioHistorico: string | null = null;
      try {
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (!userError && userData.user) {
          const { data: perfil, error: perfilError } = await supabase
            .from("usuarios")
            .select("nombre")
            .eq("uuid", userData.user.id)
            .single();
          if (!perfilError && perfil?.nombre) {
            nombreUsuarioHistorico = perfil.nombre;
          } else {
            nombreUsuarioHistorico = userData.user.email || null;
          }
        }
      } catch (err) {
        console.error("Error obteniendo usuario para historico_estado:", err);
        nombreUsuarioHistorico = userEmail;
      }

      const historicoNuevo = appendHistoricoEstado(
        orden.historico_estado,
        orden.estado,
        editData.estado,
        nombreUsuarioHistorico
      );

      const payload: Record<string, unknown> = {
        divisa: divisaOrden,
        noc: parseInt(editData.noc),
        proveedor: editData.proveedor,
        cuit: editData.cuit,
        direccion: editData.direccion,
        telefono: editData.telefono,
        estado: editData.estado,
        observaciones: editData.observaciones,
        condicion_pago: editData.condicion_pago,
        tipo_pago: editData.tipo_pago || null,
        lugar_entrega: editData.lugar_entrega,
        cod_cta: editData.cod_cta || null,
        sector: editData.sector || null,
        clasificacion_compra: editData.clasificacion_compra || null,
        fc: facturasPayload.fc,
        rt: coerceRtArray(orden.rt),
        fecha_entrega: editData.fecha_entrega || null,
        fecha_prometida: editData.fecha_prometida || null,
        fact_path: facturasPayload.fact_path,
        articulos: articulosActualizados,
        entregas,
        total: totalOrden,
      };

      if (historicoNuevo) {
        payload.historico_estado = historicoNuevo;
      }

      if (esAnulado) {
        payload.devoluciones = [];
        payload.importe_competencia = 0;
        payload.ahorro = 0;
      }

      const { data: datosActualizados, error } = await supabase
        .from("ordenes_compra")
        .update(payload)
        .eq("id", orden.id)
        .select("id, divisa, total")
        .single();

      if (error) {
        console.error("Error actualizando ordenes_compra:", error);
        throw error;
      }

      // Update explícito de divisa (asegura que se persista si el payload principal lo ignora)
      await supabase
        .from("ordenes_compra")
        .update({ divisa: divisaOrden })
        .eq("id", orden.id);

      // No pisar costos del catálogo de artículos al anular la OC
      if (!esAnulado) {
        try {
          await actualizarArticulosSupabase(articulosActualizados, editData.proveedor);
        } catch (updateError) {
          console.error("Error actualizando artículos:", updateError);
          setError("Orden actualizada, pero no se pudieron actualizar los artículos");
          return;
        }
      }

      // Actualizar el estado local (usar divisa de la respuesta si vino)
      setOrden({
        ...orden,
        noc: parseInt(editData.noc),
        proveedor: editData.proveedor,
        cuit: editData.cuit,
        direccion: editData.direccion,
        telefono: editData.telefono,
        estado: editData.estado,
        observaciones: editData.observaciones,
        condicion_pago: editData.condicion_pago,
        tipo_pago: editData.tipo_pago || undefined,
        lugar_entrega: editData.lugar_entrega,
        cod_cta: editData.cod_cta || undefined,
        sector: editData.sector || undefined,
        clasificacion_compra: editData.clasificacion_compra || undefined,
        fc: facturasPayload.fc,
        rt: coerceRtArray(orden.rt),
        fecha_entrega: editData.fecha_entrega || null,
        fecha_prometida: editData.fecha_prometida || null,
        fact_path: facturasPayload.fact_path,
        articulos: articulosActualizados,
        entregas,
        total: totalOrden,
        ...(esAnulado
          ? { devoluciones: [], importe_competencia: 0, ahorro: 0 }
          : {}),
        ...(historicoNuevo ? { historico_estado: historicoNuevo } : {}),
        divisa: datosActualizados?.divisa ?? divisaOrden
      });

      if (editData.estado === "pendiente" && orden.estado !== "pendiente") {
        await confirmarPicsDeLaOrden(articulosActualizados);
      } else if (
        editData.estado === "cumplida" ||
        editData.estado === "entrego_parcial" ||
        editData.estado === "anulado" ||
        orden.estado === "cumplida" ||
        orden.estado === "entrego_parcial" ||
        orden.estado === "anulado"
      ) {
        await aplicarEstadoPics(
          editData.estado,
          articulosActualizados,
          entregas,
          esAnulado ? [] : orden.devoluciones
        );
      }

      setShowEditModal(false);
    } catch (err) {
      console.error("Error actualizando orden:", err);
      setError("Error al actualizar la orden");
    } finally {
      setSaving(false);
    }
  };

  // Funciones para manejar artículos
  const handleAgregarArticulo = () => {
    if (!nuevoArticulo.articulo_nombre.trim()) return;
    
    const precioUnitario = parseCantidadDecimal(nuevoArticulo.precio_unitario);
    const descuento = parseDescuentoPorcentaje(nuevoArticulo.descuento);
    const precioConDescuento = calcularPrecioConDescuento(
      precioUnitario,
      descuento
    );
    const divisaArt = normalizeDivisa(editData.divisa);
    const articulo = {
      articulo_id: `temp-${Date.now()}`,
      articulo_nombre: nuevoArticulo.articulo_nombre,
      cantidad: nuevoArticulo.cantidad,
      precio_unitario: precioUnitario,
      descuento,
      divisa: divisaArt,
      costunitcdesc: precioConDescuento,
      total: nuevoArticulo.cantidad * precioConDescuento
    };
    
    setEditData({
      ...editData,
      articulos: [...editData.articulos, articulo]
    });
    
    setNuevoArticulo({
      articulo_nombre: '',
      cantidad: 1,
      precio_unitario: '0',
      descuento: '0'
    });
    setShowArticuloModal(false);
  };

  const cerrarCatalogoModal = () => {
    setShowCatalogoModal(false);
    setCatalogoForm(catalogoArticuloVacio);
    setCatalogoEncontrado(null);
    setCatalogoResultados([]);
    setCatalogoBuscando(false);
    setCatalogoError(null);
  };

  const seleccionarArticuloCatalogo = (art: ArticuloCatalogoOrden) => {
    setCatalogoEncontrado(art);
    setCatalogoForm((prev) => ({
      ...prev,
      codint: art.codint?.trim() || prev.codint,
      precio_unitario: art.costunit != null ? String(art.costunit) : "0",
      descuento: art.descuento != null ? String(art.descuento) : "0",
    }));
    setCatalogoResultados([]);
    setCatalogoError(null);
  };

  const handleAgregarArticuloCatalogo = () => {
    if (!catalogoEncontrado) {
      setCatalogoError("Busque y seleccione un artículo por código interno.");
      return;
    }

    const cantidad = parseCantidadDecimal(catalogoForm.cantidad);
    if (cantidad <= 0) {
      setCatalogoError("La cantidad debe ser mayor a 0.");
      return;
    }

    const codint = catalogoEncontrado.codint?.trim() || "";
    const yaEsta = editData.articulos.some((item) => {
      if (codint && normalizeArticuloId(item.codint ?? "") === normalizeArticuloId(codint)) {
        return true;
      }
      return item.articulo_id === `catalogo-${catalogoEncontrado.id}`;
    });
    if (yaEsta) {
      setCatalogoError("Este artículo ya está en la orden.");
      return;
    }

    const precioUnitario = parseCantidadDecimal(catalogoForm.precio_unitario);
    const descuento = parseDescuentoPorcentaje(catalogoForm.descuento);
    const precioConDescuento = calcularPrecioConDescuento(precioUnitario, descuento);
    const articulo: ArticuloOrdenItem = {
      articulo_id: `catalogo-${catalogoEncontrado.id}`,
      articulo_nombre: String(catalogoEncontrado.articulo ?? "").trim(),
      cantidad,
      precio_unitario: precioUnitario,
      descuento,
      divisa: normalizeDivisa(editData.divisa),
      costunitcdesc: precioConDescuento,
      total: cantidad * precioConDescuento,
      codint: codint || null,
      descripcion: catalogoEncontrado.descripcion?.trim() || null,
      presentacion: catalogoEncontrado.presentacion?.trim() || null,
      codprovsug: catalogoEncontrado.codprovsug?.trim() || null,
    };

    setEditData({
      ...editData,
      articulos: [...editData.articulos, articulo],
    });
    cerrarCatalogoModal();
  };

  const fetchArticulosPicTomables = useCallback(async () => {
    setPicLoading(true);
    setPicError(null);
    try {
      const pageSize = 1000;
      const fetchAll = async (
        table: "pedidos_productivos" | "pic" | "ordenes_compra",
        columns: string,
        estados?: string[]
      ) => {
        const all: Record<string, unknown>[] = [];
        let from = 0;
        while (true) {
          let query = supabase.from(table).select(columns).range(from, from + pageSize - 1);
          if (estados) query = query.in("estado", estados);
          const { data, error } = await query;
          if (error) throw error;
          const batch = (data as unknown as Record<string, unknown>[] | null) ?? [];
          all.push(...batch);
          if (batch.length < pageSize) break;
          from += pageSize;
        }
        return all;
      };

      const [productivos, generales, ordenesRows] = await Promise.all([
        fetchAll(
          "pedidos_productivos",
          "id, articulos, sector, solicita, estado",
          ["aprobado", "confirmado"]
        ),
        fetchAll("pic", "id, articulos, sector, solicita, estado", [
          "aprobado",
          "confirmado",
        ]),
        fetchAll("ordenes_compra", "id, noc, articulos"),
      ]);

      const ordenActualId = orden?.id;
      const tomadoPorId = new Map<string, number>();
      ordenesRows.forEach((row) => {
        if (ordenActualId != null && Number(row.id) === Number(ordenActualId)) return;
        const noc = Number(row.noc);
        const items = Array.isArray(row.articulos) ? row.articulos : [];
        items.forEach((item) => {
          const articulo = item as { articulo_id?: string };
          const id = normalizeArticuloId(articulo?.articulo_id);
          if (!id || tomadoPorId.has(id)) return;
          tomadoPorId.set(id, Number.isFinite(noc) ? noc : 0);
        });
      });

      const mapear = (
        pedidos: PedidoPicRow[] | null,
        origen: "productivo" | "general"
      ): ArticuloPicTomable[] =>
        (pedidos ?? []).flatMap((pedido) => {
          const articulos = Array.isArray(pedido.articulos) ? pedido.articulos : [];
          return articulos.map((articulo, index) => {
            const nombre = String(articulo.articulo ?? "").trim();
            const id = `${origen}-${pedido.id}-${index}-${nombre}`;
            const cantidad = Number(articulo.cant);
            return {
              id,
              pedidoId: String(pedido.id),
              nombre,
              descripcion: String(articulo.descripcion ?? "").trim(),
              cantidad: Number.isFinite(cantidad) && cantidad > 0 ? cantidad : 1,
              sector: String(pedido.sector ?? "").trim(),
              solicita: String(pedido.solicita ?? "").trim(),
              estado: String(pedido.estado ?? "").trim(),
              origen,
              codint: articulo.codint?.trim() || null,
              codprovsug: articulo.codprovsug?.trim() || null,
              presentacion: null,
              costunit: 0,
              descuento: 0,
              tomadoEnNoc: tomadoPorId.get(normalizeArticuloId(id)) ?? null,
            };
          });
        });

      const lista = [
        ...mapear(productivos as unknown as PedidoPicRow[], "productivo"),
        ...mapear(generales as unknown as PedidoPicRow[], "general"),
      ].filter((art) => art.nombre);

      const codints = [
        ...new Set(lista.map((art) => art.codint).filter(Boolean)),
      ] as string[];
      const nombres = [
        ...new Set(lista.filter((art) => !art.codint).map((art) => art.nombre)),
      ];

      type CatalogoPic = {
        codint?: string;
        descripcion?: string;
        presentacion?: string;
        codprovsug?: string;
        costunit?: number;
        descuento?: number;
      };
      const porCodint = new Map<string, CatalogoPic>();
      const porNombre = new Map<string, CatalogoPic>();

      if (codints.length > 0) {
        const { data } = await supabase
          .from("articulos")
          .select("codint, descripcion, presentacion, codprovsug, costunit, descuento")
          .in("codint", codints);
        (data ?? []).forEach((row) => {
          if (!row.codint) return;
          porCodint.set(row.codint, {
            descripcion: row.descripcion ?? undefined,
            presentacion: row.presentacion ?? undefined,
            codprovsug: row.codprovsug ?? undefined,
            costunit: row.costunit != null ? Number(row.costunit) : undefined,
            descuento: row.descuento != null ? Number(row.descuento) : undefined,
          });
        });
      }

      if (nombres.length > 0) {
        const { data } = await supabase
          .from("articulos")
          .select("codint, articulo, descripcion, presentacion, codprovsug, costunit, descuento")
          .in("articulo", nombres);
        (data ?? []).forEach((row) => {
          if (!row.articulo) return;
          porNombre.set(row.articulo, {
            codint: row.codint ?? undefined,
            descripcion: row.descripcion ?? undefined,
            presentacion: row.presentacion ?? undefined,
            codprovsug: row.codprovsug ?? undefined,
            costunit: row.costunit != null ? Number(row.costunit) : undefined,
            descuento: row.descuento != null ? Number(row.descuento) : undefined,
          });
        });
      }

      const enriquecidos = lista.map((art) => {
        const catalogo = (art.codint ? porCodint.get(art.codint) : undefined) ?? porNombre.get(art.nombre);
        if (!catalogo) return art;
        return {
          ...art,
          codint: art.codint || catalogo.codint || null,
          descripcion: art.descripcion || catalogo.descripcion || "",
          presentacion: catalogo.presentacion ?? null,
          codprovsug: art.codprovsug || catalogo.codprovsug || null,
          costunit: Number.isFinite(catalogo.costunit) ? catalogo.costunit! : 0,
          descuento: Number.isFinite(catalogo.descuento) ? catalogo.descuento! : 0,
        };
      });

      enriquecidos.sort((a, b) => {
        const aTomado = a.tomadoEnNoc != null ? 1 : 0;
        const bTomado = b.tomadoEnNoc != null ? 1 : 0;
        if (aTomado !== bTomado) return aTomado - bTomado;
        return a.nombre.localeCompare(b.nombre, "es");
      });

      setPicArticulos(enriquecidos);
    } catch (err) {
      console.error("Error cargando artículos de PIC:", err);
      setPicArticulos([]);
      setPicError("No se pudieron cargar los artículos de PIC aprobados o confirmados.");
    } finally {
      setPicLoading(false);
    }
  }, [orden?.id, supabase]);

  const abrirModalPic = () => {
    setPicError(null);
    setPicBusqueda("");
    setShowPicModal(true);
    void fetchArticulosPicTomables();
  };

  const handleTomarArticuloPic = (articulo: ArticuloPicTomable) => {
    if (articulo.tomadoEnNoc != null) {
      setPicError(
        articulo.tomadoEnNoc > 0
          ? `Este artículo ya está tomado en la orden ${articulo.tomadoEnNoc}.`
          : "Este artículo ya está tomado en otra orden de compra."
      );
      return;
    }

    const yaEnOrden = editData.articulos.some(
      (item) => normalizeArticuloId(item.articulo_id) === normalizeArticuloId(articulo.id)
    );
    if (yaEnOrden) {
      setPicError("Este artículo ya está en esta orden.");
      return;
    }

    const precioConDescuento = calcularPrecioConDescuento(articulo.costunit, articulo.descuento);
    const nuevo: ArticuloOrdenItem = {
      articulo_id: articulo.id,
      articulo_nombre: articulo.nombre,
      cantidad: articulo.cantidad,
      precio_unitario: articulo.costunit,
      descuento: articulo.descuento,
      divisa: normalizeDivisa(editData.divisa),
      costunitcdesc: precioConDescuento,
      total: articulo.cantidad * precioConDescuento,
      codint: articulo.codint,
      descripcion: articulo.descripcion || null,
      presentacion: articulo.presentacion,
      codprovsug: articulo.codprovsug,
    };

    setEditData((prev) => ({
      ...prev,
      articulos: [...prev.articulos, nuevo],
    }));
    setPicError(null);
  };

  const handleEliminarArticulo = (index: number) => {
    const articuloId = editData.articulos[index]?.articulo_id;
    setEditData({
      ...editData,
      articulos: editData.articulos.filter((_, i) => i !== index)
    });
    if (articuloId) {
      setPrecioEdicion((prev) => {
        const next = { ...prev };
        delete next[articuloId];
        return next;
      });
      setCantidadEdicion((prev) => {
        const next = { ...prev };
        delete next[articuloId];
        return next;
      });
      setDescuentoEdicion((prev) => {
        const next = { ...prev };
        delete next[articuloId];
        return next;
      });
    }
  };

  const handleEditarArticulo = (index: number, campo: string, valor: string | number) => {
    const articulosActualizados = [...editData.articulos];
    const valorNumero = typeof valor === "string" ? parseFloat(valor) || 0 : valor;
    articulosActualizados[index] = {
      ...articulosActualizados[index],
      [campo]: valor,
      total: campo === 'cantidad' || campo === 'precio_unitario' || campo === 'descuento'
        ? (() => {
            const cantidad = campo === 'cantidad' ? (valorNumero as number) : articulosActualizados[index].cantidad;
            const precio = campo === 'precio_unitario' ? (valorNumero as number) : articulosActualizados[index].precio_unitario;
            const descuento = campo === 'descuento' ? (valorNumero as number) : (articulosActualizados[index].descuento ?? 0);
            const precioConDescuento = calcularPrecioConDescuento(precio, descuento);
            return cantidad * precioConDescuento;
          })()
        : articulosActualizados[index].total
    };
    if (campo === "cantidad" || campo === "precio_unitario" || campo === "descuento") {
      const precio = articulosActualizados[index].precio_unitario;
      const descuento = articulosActualizados[index].descuento ?? 0;
      articulosActualizados[index].costunitcdesc = calcularPrecioConDescuento(precio, descuento);
    }
    
    setEditData({
      ...editData,
      articulos: articulosActualizados
    });
  };

  const handleDescargarLegajo = async () => {
    if (!orden || legajoDescargando) return;
    setLegajoDescargando(true);
    setLegajoError(null);
    try {
      await descargarLegajoOrden(supabase, {
        id: orden.id,
        noc: orden.noc,
        fecha: orden.fecha,
        cuit: orden.cuit,
        proveedor: orden.proveedor,
        direccion: orden.direccion,
        telefono: orden.telefono,
        email: orden.email,
        estado: orden.estado,
        divisa: orden.divisa,
        observaciones: orden.observaciones,
        condicion_pago: orden.condicion_pago,
        tipo_pago: orden.tipo_pago,
        lugar_entrega: orden.lugar_entrega,
        sector: orden.sector,
        fc: orden.fc,
        fact_path: orden.fact_path,
        entregas: orden.entregas,
        documentacion: orden.documentacion,
        articulos: orden.articulos,
        incluirImportes: canViewImportes,
      });
    } catch (err) {
      console.error("Error armando legajo:", err);
      setLegajoError(getSupabaseErrorMessage(err));
    } finally {
      setLegajoDescargando(false);
    }
  };

  const handleImprimir = (sinImportes = false) => {
    try {
      setPrintSinImportes(sinImportes);
      setTimeout(() => {
        window.print();
      }, 150);
    } catch (error) {
      console.error("Error al imprimir:", error);
      setPrintSinImportes(false);
      const titulo = sinImportes ? "Orden de Recepción" : "Orden de Compra";
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(`
          <html>
            <head><title>${titulo} #${orden?.noc}</title></head>
            <body>
              <h1>${titulo} #${orden?.noc}</h1>
              <p>Use Ctrl+P para imprimir esta página</p>
            </body>
          </html>
        `);
        printWindow.document.close();
        printWindow.print();
      }
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-lg">Cargando orden de compra...</div>
      </div>
    );
  }

  if (error || !orden) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-red-600 text-lg">{error || "Orden no encontrada"}</div>
      </div>
    );
  }

  const totalOrdenCalculado = orden.articulos?.reduce(
    (sum, item) => sum + getRowTotal(item),
    0
  ) || 0;
  const mostrarLeyendaAutorizacion = necesitaAutorizacionFinanzas(
    totalOrdenCalculado,
    orden.divisa,
    orden.estado,
    orden.historico_estado
  );
  const facturasOrden = parseFacturasFromOrden(orden);
  const documentacionOrden = parseDocumentacionOrden(orden.documentacion);
  const fcImpresion = facturasOrden
    .map((item) => item.fc)
    .filter((fc): fc is number => fc !== null)
    .join(", ");

  const resolveFacturaHref = (path: string | null | undefined) => {
    if (!path) return null;
    const key = getFacturaPathKey(path) ?? path.trim();
    return facturaViewUrls[key] ?? getFacturaPublicUrl(path);
  };

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: printStyles }} />
      <div className={`w-full max-w-6xl mx-auto p-6 relative overflow-hidden print-container${printSinImportes ? " print-sin-importes" : ""}${!canViewImportes ? " vista-sin-importes" : ""}`}>
        {mostrarLeyendaAutorizacion && (
          <div
            aria-hidden
            className="oc-autorizacion-watermark pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden"
          >
            <span className="select-none whitespace-nowrap text-center font-black uppercase tracking-wide text-red-600/35 text-[clamp(1.1rem,3.8vw,3.25rem)] leading-none drop-shadow-sm -rotate-[32deg]">
              {LEYENDA_AUTORIZACION_FINANZAS}
            </span>
          </div>
        )}
        {/* Encabezado compacto en impresión */}
        <div className="mb-6 print-header relative z-0">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-800 print-header-company">
              Perfiles y Servicios SRL
            </h1>
            <p className="text-sm text-gray-700 print-header-cuit">
              Cuit 33-70835626-9
            </p>
            <h2 className="hidden print:block print-header-title print-title-oc text-gray-900">
              Orden de Compra #{orden.noc}
            </h2>
            <h2 className="hidden print-header-title print-title-or text-gray-900">
              Orden de Recepción #{orden.noc}
            </h2>
            <p className="hidden print-header-total print:block text-gray-800">
              Total: {formatImporte(totalOrdenCalculado, orden.divisa)}
            </p>
          </div>
          <div className="hidden print-header-meta print:flex print:justify-center">
            <span><strong>Estado:</strong> {getEstadoText(orden.estado)}</span>
            <span><strong>Fecha:</strong> {formatFechaOrden(orden.fecha, true)}</span>
            {orden.condicion_pago && (
              <span><strong>Pago:</strong> {orden.condicion_pago}</span>
            )}
            {orden.fecha_entrega && (
              <span><strong>Entrega:</strong> {formatDateLocal(orden.fecha_entrega)}</span>
            )}
            {orden.cod_cta && <span><strong>Cta:</strong> {orden.cod_cta}</span>}
            {orden.sector && <span><strong>Sector:</strong> {orden.sector}</span>}
            {fcImpresion && <span><strong>FC:</strong> {fcImpresion}</span>}
            {formatRtDisplay(orden.rt) && (
              <span><strong>RT:</strong> {formatRtDisplay(orden.rt)}</span>
            )}
          </div>
        </div>

        <div className="mb-6 print:hidden flex flex-col gap-3">
          <div className="flex flex-row flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900">
              📋 Orden de Compra #{orden.noc}
            </h2>
            <div className="flex flex-row flex-wrap items-center gap-2">
              <Button
                onClick={() => {
                  if (!accessLoaded) return;
                  router.push(getListaPedidosProductivosUrl(userEmail, userRol));
                }}
                disabled={!accessLoaded}
                variant="outline"
                size="sm"
                className="whitespace-nowrap border-orange-500 text-orange-600 hover:bg-orange-50"
              >
                🏭 Pedidos Productivos
              </Button>
              <Button
                onClick={() => router.push("/auth/list-adminpedidosgenerales")}
                variant="outline"
                size="sm"
                className="whitespace-nowrap border-purple-500 text-purple-600 hover:bg-purple-50"
              >
                📋 Pedidos Generales
              </Button>
              <Button
                onClick={() => router.push("/auth/consultas")}
                variant="outline"
                size="sm"
                className="whitespace-nowrap border-slate-500 text-slate-700 hover:bg-slate-50"
              >
                🔍 Consultas
              </Button>
              <Button
                onClick={() => router.push("/auth/ordenes-compra")}
                variant="outline"
                size="sm"
                className="whitespace-nowrap"
              >
                🔙 Volver a la Lista
              </Button>
            </div>
          </div>
          <div className="flex flex-row flex-wrap items-center gap-2">
            {canCargarEntrega && (
              <Button
                onClick={handleOpenEntregaModal}
                variant="outline"
                size="sm"
                className="whitespace-nowrap border-emerald-500 text-emerald-700 hover:bg-emerald-50"
              >
                📦 Cargar entrega
              </Button>
            )}
            <Button
              onClick={handleOpenVerEntregasModal}
              variant="outline"
              size="sm"
              className="whitespace-nowrap border-teal-500 text-teal-700 hover:bg-teal-50"
            >
              👁️ Ver entregas
            </Button>
            {canCargarEntrega && (
              <Button
                onClick={handleOpenDevolucionModal}
                variant="outline"
                size="sm"
                className="whitespace-nowrap border-orange-500 text-orange-700 hover:bg-orange-50"
              >
                ↩️ Cargar devolución
              </Button>
            )}
            <Button
              onClick={handleOpenVerDevolucionesModal}
              variant="outline"
              size="sm"
              className="whitespace-nowrap border-amber-500 text-amber-700 hover:bg-amber-50"
            >
              👁️ Ver devoluciones
            </Button>
            {canEdit && (
              <Button
                type="button"
                onClick={() => {
                  setFacturaUploadError(null);
                  setShowCargarFactura((open) => !open);
                }}
                variant="outline"
                size="sm"
                className="whitespace-nowrap border-sky-600 text-sky-700 hover:bg-sky-50"
              >
                Cargar factura
              </Button>
            )}
            {canEdit && (
              <Button
                type="button"
                onClick={() => {
                  setDocError(null);
                  setShowCargarDocumentacion((open) => !open);
                }}
                variant="outline"
                size="sm"
                className="whitespace-nowrap border-violet-600 text-violet-700 hover:bg-violet-50"
              >
                Cargar documentación
              </Button>
            )}
            {canEdit && (
              <Button
                onClick={handleOpenEditModal}
                variant="outline"
                size="sm"
                className="whitespace-nowrap border-blue-500 text-blue-600 hover:bg-blue-50"
              >
                ✏️ Editar
              </Button>
            )}
            {canEdit && (
              <Button
                type="button"
                onClick={() => void handleActualizarPrecios()}
                disabled={actualizandoPrecios}
                variant="outline"
                size="sm"
                className="whitespace-nowrap border-amber-600 text-amber-700 hover:bg-amber-50"
              >
                {actualizandoPrecios ? "Actualizando..." : "Actualizar precios"}
              </Button>
            )}
            {canCambiarEstado && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={estadoSaving}
                    className="whitespace-nowrap border-indigo-500 text-indigo-700 hover:bg-indigo-50"
                  >
                    {estadoSaving ? "Guardando..." : "Cambiar estado"}
                    <ChevronDown className="ml-1 h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {ESTADOS_CAMBIO_RAPIDO.map((item) => (
                    <DropdownMenuItem
                      key={item.value}
                      disabled={orden.estado === item.value || estadoSaving}
                      onSelect={() => {
                        void handleCambiarEstado(item.value);
                      }}
                    >
                      {item.label}
                      {orden.estado === item.value ? " ✓" : ""}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
          {estadoError && (
            <p className="text-sm text-red-600 print:hidden">{estadoError}</p>
          )}
          {canEdit && showCargarFactura && (
            <div className="rounded-md border border-dashed border-gray-300 bg-white p-3">
              <p className="mb-2 text-sm font-medium text-gray-700">Agregar factura</p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                <div>
                  <Label htmlFor="view-nueva-fc">Nº de factura (FC) *</Label>
                  <Input
                    id="view-nueva-fc"
                    type="number"
                    value={nuevaFacturaFc}
                    onChange={(e) => setNuevaFacturaFc(e.target.value)}
                    placeholder="Ej: 12345"
                    min="0"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="view-nueva-fc-fecha">Fecha de factura *</Label>
                  <Input
                    id="view-nueva-fc-fecha"
                    type="date"
                    value={nuevaFacturaFecha}
                    onChange={(e) => setNuevaFacturaFecha(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="view-nueva-fc-monto">Monto total *</Label>
                  <Input
                    id="view-nueva-fc-monto"
                    type="number"
                    value={nuevaFacturaMonto}
                    onChange={(e) => setNuevaFacturaMonto(e.target.value)}
                    placeholder="0.00"
                    min="0"
                    step="0.01"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="view-factura-imagen">Imagen / PDF (opcional)</Label>
                  <Input
                    key={nuevaFacturaFileInputKey}
                    id="view-factura-imagen"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,application/pdf"
                    disabled={facturaUploading}
                    onChange={(e) => setNuevaFacturaFile(e.target.files?.[0] ?? null)}
                    className="cursor-pointer"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Si el archivo ya está en la entrega, guardá sin adjuntarlo de nuevo.
                  </p>
                  {nuevaFacturaFile && (
                    <p className="mt-1 text-xs text-gray-600">{nuevaFacturaFile.name}</p>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    className="mt-2"
                    disabled={facturaUploading}
                    onClick={() => void handleGuardarFactura()}
                  >
                    {facturaUploading ? "Guardando..." : "Guardar factura"}
                  </Button>
                  {facturaUploadError && (
                    <p className="mt-1 text-sm text-red-600">{facturaUploadError}</p>
                  )}
                </div>
              </div>
            </div>
          )}
          {canEdit && showCargarDocumentacion && (
            <div className="rounded-md border border-dashed border-violet-300 bg-white p-3">
              <p className="mb-2 text-sm font-medium text-gray-700">Agregar documentación</p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                <div>
                  <Label htmlFor="view-doc-fecha">Fecha</Label>
                  <Input
                    id="view-doc-fecha"
                    type="date"
                    value={docFecha}
                    onChange={(e) => setDocFecha(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="view-doc-tipo">Tipo de documento</Label>
                  <Input
                    id="view-doc-tipo"
                    type="text"
                    value={docTipo}
                    onChange={(e) => setDocTipo(e.target.value)}
                    placeholder="Ej: Remito, certificado"
                  />
                </div>
                <div>
                  <Label htmlFor="view-doc-numero">Número</Label>
                  <Input
                    id="view-doc-numero"
                    type="text"
                    value={docNumero}
                    onChange={(e) => setDocNumero(e.target.value)}
                    placeholder="Ej: 12345"
                  />
                </div>
                <div>
                  <Label htmlFor="view-doc-archivo">Archivo</Label>
                  <Input
                    id="view-doc-archivo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,application/pdf"
                    disabled={docUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleSubirDocumentacion(file);
                      e.target.value = "";
                    }}
                    className="cursor-pointer"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Fecha, tipo y número son opcionales. Elija el archivo para guardarlo.
                  </p>
                  {docUploading && (
                    <p className="mt-1 text-sm text-blue-600">Subiendo documento...</p>
                  )}
                  {docError && (
                    <p className="mt-1 text-sm text-red-600">{docError}</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

      <div className="grid gap-4 print:gap-1">
        <div className="print-info-top grid gap-4">
          {/* Información del Proveedor */}
          <Card className="print-section">
            <CardHeader className="print-section-header print:py-2">
              <CardTitle className="text-2xl print:text-[10px]">Proveedor</CardTitle>
            </CardHeader>
            <CardContent className="print-section-body print:py-2">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print-info-grid">
                <div className="print-field">
                  <p className="text-base text-gray-600 print-field-label">Nombre</p>
                  <p className="text-base font-medium print-field-value">{orden.proveedor}</p>
                </div>
                <div className="print-field">
                  <p className="text-base text-gray-600 print-field-label">CUIT</p>
                  <p className="text-base font-medium print-field-value">{orden.cuit}</p>
                </div>
                <div className="print-field">
                  <p className="text-base text-gray-600 print-field-label">Teléfono</p>
                  <p className="text-base font-medium print-field-value">{orden.telefono}</p>
                </div>
                <div className="print-field">
                  <p className="text-base text-gray-600 print-field-label">Email</p>
                  <p className="text-base font-medium print-field-value">{orden.email}</p>
                </div>
                <div className="print-field print-field-block md:col-span-2">
                  <p className="text-base text-gray-600 print-field-label">Dirección</p>
                  <p className="text-base font-medium print-field-value">{orden.direccion}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Información Principal */}
          <Card className="print-section">
            <CardHeader className="print-section-header print:py-2">
              <CardTitle className="text-2xl print:text-[10px]">Información General</CardTitle>
            </CardHeader>
            <CardContent className="print-section-body print:py-2">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print-info-grid">
                <div className="print-field print:hidden">
                  <p className="text-base text-gray-600 print-field-label">Estado</p>
                  <div className="mt-1">{getEstadoBadge(orden.estado)}</div>
                  {parseHistoricoEstado(orden.historico_estado).length > 0 && (
                    <div className="mt-2 flex flex-col gap-0.5">
                      {parseHistoricoEstado(orden.historico_estado).map((h, index) => (
                        <span
                          key={`${h.estado}-${h.fecha}-${index}`}
                          className="text-xs leading-tight text-slate-500"
                        >
                          {getEstadoText(h.estado)}
                          {" · "}
                          {formatHistoricoFecha(h.fecha)}
                          {h.nombre?.trim() ? ` · ${h.nombre.trim()}` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="print-field print:hidden space-y-3">
                  <div>
                    <p className="text-base text-gray-600 print-field-label">Fecha de Creación</p>
                    <p className="text-base font-medium print-field-value">
                      {formatFechaOrden(orden.fecha)}
                    </p>
                  </div>
                  <div>
                    <p className="text-base text-gray-600 print-field-label">Fecha acordada de entrega</p>
                    <p className="text-base font-medium print-field-value">
                      {orden.fecha_prometida
                        ? formatDateLocal(orden.fecha_prometida)
                        : "No especificada"}
                    </p>
                  </div>
                </div>
                <div className="print-field print-field-importe print:hidden">
                  <p className="text-base text-gray-600 print-field-label">Total de la Orden</p>
                  <p className="text-3xl font-bold text-green-600 print-field-value whitespace-nowrap">
                    {formatImporte(totalOrdenCalculado, orden.divisa)}
                  </p>
                </div>
                <div className="print-field print:hidden md:col-span-2">
                  <p className="text-base text-gray-600 print-field-label">Condición de Pago</p>
                  <div className="flex flex-wrap items-center gap-3 mt-1">
                    <p className="text-base font-medium print-field-value">
                      {orden.condicion_pago || "No especificada"}
                    </p>
                    <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={abonadoChecked}
                        disabled={!canEdit || abonadoSaving}
                        onChange={(e) => handleToggleAbonado(e.target.checked)}
                        className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                      />
                      Abonado
                    </label>
                    {abonadoChecked && (
                      <div className="flex items-center gap-2">
                        <Label htmlFor="fecha-abonado" className="text-sm text-gray-600 whitespace-nowrap">
                          Fecha abonado
                        </Label>
                        <Input
                          id="fecha-abonado"
                          type="date"
                          value={fechaAbonadoInput}
                          disabled={!canEdit || abonadoSaving}
                          onChange={(e) => handleFechaAbonadoChange(e.target.value)}
                          className="w-40 h-9"
                        />
                      </div>
                    )}
                  </div>
                  {abonadoError && (
                    <p className="text-sm text-red-600 mt-1">{abonadoError}</p>
                  )}
                </div>
                <div className="print-field print-field-block">
                  <p className="text-base text-gray-600 print-field-label">Dirección de Entrega</p>
                  <p className="text-base font-medium print-field-value">{orden.lugar_entrega}</p>
                </div>
                <div className={`print-field print-field-block md:col-span-2${!orden.observaciones?.trim() ? " print:hidden" : ""}`}>
                  <p className="text-base text-gray-600 print-field-label">Observaciones</p>
                  <p className="text-base font-medium print-field-value">
                    {orden.observaciones?.trim() || "Sin observaciones"}
                  </p>
                </div>
                {orden.cod_cta && (
                  <div className="print-field print:hidden">
                    <p className="text-base text-gray-600 print-field-label">Código de Cuenta</p>
                    <p className="text-base font-medium print-field-value">{orden.cod_cta}</p>
                  </div>
                )}
                {orden.sector && (
                  <div className="print-field print:hidden">
                    <p className="text-base text-gray-600 print-field-label">Sector</p>
                    <p className="text-base font-medium print-field-value">{orden.sector}</p>
                  </div>
                )}
                {orden.clasificacion_compra && (
                  <div className="print-field print:hidden">
                    <p className="text-base text-gray-600 print-field-label">Clasificación de compra</p>
                    <p className="text-base font-medium print-field-value">
                      {orden.clasificacion_compra === "productiva"
                        ? "Productiva"
                        : orden.clasificacion_compra === "no productiva"
                          ? "No productiva"
                          : orden.clasificacion_compra}
                    </p>
                  </div>
                )}
                {facturasOrden.length > 0 && (
                  <div className="print-field print:hidden">
                    <p className="text-base text-gray-600 print-field-label">Facturas (FC)</p>
                    <ul className="space-y-1">
                      {facturasOrden.map((factura, index) => {
                        const viewUrl = resolveFacturaHref(factura.path);
                        const label =
                          factura.fc != null
                            ? `FC ${factura.fc}`
                            : `Factura ${index + 1}`;
                        return (
                          <li key={`${factura.path ?? "sin-path"}-${index}`} className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-medium print-field-value">{label}</span>
                            {factura.fecha ? (
                              <span className="text-sm text-gray-600">
                                {formatDateLocal(factura.fecha)}
                              </span>
                            ) : null}
                            {canViewImportes && factura.monto != null ? (
                              <span className="text-sm text-gray-600">
                                {formatImporte(factura.monto, orden.divisa)}
                              </span>
                            ) : null}
                            {viewUrl ? (
                              <a
                                href={viewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sm font-medium text-blue-600 hover:text-blue-800 underline"
                                title="Ver imagen de la factura"
                              >
                                Ver factura
                              </a>
                            ) : factura.path ? (
                              <span className="text-sm text-gray-500">Imagen adjunta</span>
                            ) : null}
                            {canEdit && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="text-red-600 border-red-300 hover:bg-red-50"
                                disabled={facturaEliminando !== null || facturaUploading}
                                onClick={() => void handleEliminarFactura(index)}
                              >
                                {facturaEliminando === index ? "Eliminando..." : "Eliminar factura"}
                              </Button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    {facturaUploadError && !showCargarFactura && (
                      <p className="mt-2 text-sm text-red-600">{facturaUploadError}</p>
                    )}
                  </div>
                )}
                {documentacionOrden.length > 0 && (
                  <div className="print-field print:hidden">
                    <p className="text-base text-gray-600 print-field-label">Documentación</p>
                    <ul className="space-y-1">
                      {documentacionOrden.map((doc, index) => {
                        const viewUrl = docViewUrls[doc.path];
                        const partes = [
                          doc.tipo,
                          doc.numero ? `Nº ${doc.numero}` : null,
                          doc.fecha ? formatDateLocal(doc.fecha) : null,
                        ].filter(Boolean);
                        const label = partes.length > 0 ? partes.join(" · ") : doc.nombre || `Documento ${index + 1}`;
                        return (
                          <li key={`${doc.path}-${index}`} className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-medium print-field-value">{label}</span>
                            {viewUrl ? (
                              <a
                                href={viewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sm font-medium text-blue-600 hover:text-blue-800 underline"
                              >
                                Ver documento
                              </a>
                            ) : (
                              <span className="text-sm text-gray-500">Archivo adjunto</span>
                            )}
                            {canEdit && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="text-red-600 border-red-300 hover:bg-red-50"
                                disabled={docEliminando !== null || docUploading}
                                onClick={() => void handleEliminarDocumentacion(index)}
                              >
                                {docEliminando === index ? "Eliminando..." : "Eliminar"}
                              </Button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    {docError && !showCargarDocumentacion && (
                      <p className="mt-2 text-sm text-red-600">{docError}</p>
                    )}
                  </div>
                )}
                {formatRtDisplay(orden.rt) && (
                  <div className="print-field print:hidden">
                    <p className="text-base text-gray-600 print-field-label">Remitos (RT)</p>
                    <p className="text-base font-medium print-field-value">{formatRtDisplay(orden.rt)}</p>
                  </div>
                )}
                {orden.fecha_entrega && (
                  <div className="print-field print:hidden">
                    <p className="text-base text-gray-600 print-field-label">Fecha de Entrega</p>
                    <p className="text-base font-medium print-field-value">
                      {formatDateLocal(orden.fecha_entrega)}
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

      

        {/* Artículos de la Orden */}
        <Card className="print-section print-section-items">
          <CardHeader className="print-section-header print:py-2">
            <CardTitle className="text-2xl print:text-[10px]">Artículos de la Orden</CardTitle>
          </CardHeader>
          <CardContent className="print-section-body print:py-2 print:px-0">
            {orden.articulos && orden.articulos.length > 0 ? (
              <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full border-collapse border border-gray-300 text-sm print:border-gray-500 print-table print:text-[10.5px]">
                  <thead className="bg-gray-100 print:bg-gray-200">
                    <tr>
                      <th className="border border-gray-300 px-2 py-1.5 text-left text-xs font-semibold text-gray-700 print:px-1 print:py-0.5 print:text-[9.5px] print-col-pic w-[6%]">
                        PIC
                      </th>
                      <th className="border border-gray-300 px-2 py-1.5 text-left text-xs font-semibold text-gray-700 print:px-1 print:py-0.5 print:text-[9.5px] print-col-articulo min-w-[140px] print:min-w-0 print:w-[32%]">
                        Artículo
                      </th>
                      <th className="border border-gray-300 px-2 py-1.5 text-center text-xs font-semibold text-gray-700 print:px-1 print:py-0.5 print:text-[9.5px] print-col-cant w-[6%]">
                        Cant.
                      </th>
                      <th className="border border-gray-300 px-2 py-1.5 text-right text-xs font-semibold text-gray-700 print:px-1 print:py-0.5 print:text-[9.5px] print-col-importe w-[9%]">
                        P. Unit.
                      </th>
                      <th className="border border-gray-300 px-2 py-1.5 text-right text-xs font-semibold text-gray-700 print:px-1 print:py-0.5 print:text-[9.5px] print-col-importe w-[6%]">
                        Desc. %
                      </th>
                      <th className="border border-gray-300 px-2 py-1.5 text-right text-xs font-semibold text-gray-700 print:px-1 print:py-0.5 print:text-[9.5px] print-col-importe w-[9%]">
                        P. c/ desc.
                      </th>
                      <th className="border border-gray-300 px-2 py-1.5 text-right text-xs font-semibold text-gray-700 print:px-1 print:py-0.5 print:text-[9.5px] print-col-importe w-[9%]">
                        Total
                      </th>
                      <th className="border border-gray-300 px-1.5 py-1.5 text-center text-xs font-semibold text-gray-700 leading-tight print:hidden w-[8%]">
                        Entregadas
                      </th>
                      <th className="border border-gray-300 px-1.5 py-1.5 text-center text-xs font-semibold text-gray-700 leading-tight print:hidden w-[8%]">
                        Pendientes
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {orden.articulos.map((item, index) => (
                      (() => {
                        const precioConDescuento = calcularPrecioConDescuento(
                          item.precio_unitario,
                          item.descuento
                        );
                        const totalFila = getRowTotal(item);
                        const entrega = getEntregaForArticulo(
                          orden.entregas,
                          index,
                          item,
                          orden.devoluciones
                        );
                        return (
                      <tr key={index} className="hover:bg-gray-50 print:hover:bg-white">
                        <td className="border border-gray-300 px-2 py-1.5 text-gray-600 print:px-2 print:py-1 print:text-[10.5px]">
                          {(() => {
                            const comparativaUrl = getComparativaPedidoUrl(item.articulo_id, {
                              ordenCompraId: orden.id,
                              ordenCompraNoc: orden.noc,
                              audience: isPanolEmail(userEmail, userRol)
                                ? "panol"
                                : isAprobEmail(userEmail, userRol)
                                  ? "aprob"
                                  : "admin",
                            });
                            const picLabel = extractPicDisplayNumber(item.articulo_id);
                            const parsed = parsePicFromArticuloId(item.articulo_id);

                            if (comparativaUrl) {
                              return (
                                <Link
                                  href={comparativaUrl}
                                  className="text-blue-600 hover:text-blue-800 underline font-medium print:text-gray-600 print:no-underline"
                                  title={
                                    isPanolEmail(userEmail, userRol)
                                      ? `Editar pedido ${parsed.pic}`
                                      : `Ver comparativa del pedido ${parsed.pic}`
                                  }
                                >
                                  {picLabel}
                                </Link>
                              );
                            }

                            if (parsed.tipo === "sin-pic") {
                              return <span className="text-gray-500">Sin PIC</span>;
                            }

                            return picLabel;
                          })()}
                        </td>
                        <td className="border border-gray-300 px-2 py-1.5 print:px-1 print:py-0.5 print:text-[10.5px] align-top print-articulo-cell">
                          <div className="flex flex-col gap-0.5 print:gap-0">
                            <span className="font-medium text-gray-900 print-articulo-nombre">{item.articulo_nombre}</span>
                            {item.descripcion?.trim() && (
                              <span className="text-xs text-gray-600 leading-snug print-articulo-extra">
                                <span className="text-gray-500 print:hidden">Descripción: </span>
                                <span className="hidden print:inline">Desc: </span>
                                {item.descripcion}
                              </span>
                            )}
                            {item.presentacion?.trim() && (
                              <span className="text-xs font-bold text-red-600 leading-snug print-articulo-extra">
                                <span className="print:hidden">Presentacion: </span>
                                <span className="hidden print:inline">Pres: </span>
                                {item.presentacion}
                              </span>
                            )}
                            {item.codprovsug?.trim() && (
                              <span className="text-xs text-gray-600 leading-snug print-articulo-extra">
                                <span className="text-gray-500 print:hidden">Cod. prov. sug.: </span>
                                <span className="hidden print:inline">Cód: </span>
                                {item.codprovsug}
                              </span>
                            )}
                            {item.codint?.trim() && (
                              <span className="text-xs text-gray-600 leading-snug print-articulo-extra print-or-codint">
                                Cod. Int.: {item.codint}
                              </span>
                            )}
                            {item.observacion?.trim() && (
                              <span className="text-xs text-gray-700 leading-snug print-articulo-extra">
                                <span className="text-gray-500 print:hidden">Observación: </span>
                                <span className="hidden print:inline">Obs: </span>
                                {item.observacion}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="border border-gray-300 px-2 py-1.5 text-center text-gray-700 print:px-2 print:py-1 print:text-[10.5px]">
                          {item.cantidad}
                        </td>
                        <td className="border border-gray-300 px-1.5 py-1.5 text-right text-gray-700 whitespace-nowrap print:px-2 print:py-1 print:text-[10.5px] print-col-importe">
                          {formatImporte(item.precio_unitario, orden.divisa)}
                        </td>
                        <td className="border border-gray-300 px-1.5 py-1.5 text-right text-gray-700 whitespace-nowrap print:px-2 print:py-1 print:text-[10.5px] print-col-importe">
                          {(item.descuento ?? 0).toLocaleString('es-AR')}
                        </td>
                        <td className="border border-gray-300 px-1.5 py-1.5 text-right text-gray-700 whitespace-nowrap print:px-2 print:py-1 print:text-[10.5px] print-col-importe">
                          {formatImporte(precioConDescuento, orden.divisa)}
                        </td>
                        <td className="border border-gray-300 px-1.5 py-1.5 text-right font-semibold text-gray-900 whitespace-nowrap print:px-2 print:py-1 print:text-[10.5px] print-col-importe">
                          {formatImporte(totalFila, orden.divisa)}
                        </td>
                        <td className="border border-gray-300 px-1.5 py-1.5 text-center text-gray-700 print:hidden">
                          {formatCantidadEntrega(entrega.entregadas)}
                        </td>
                        <td className="border border-gray-300 px-1.5 py-1.5 text-center text-gray-700 print:hidden">
                          {formatCantidadEntrega(entrega.pendientes)}
                        </td>
                      </tr>
                        );
                      })()
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 print:bg-gray-100 print-col-importe">
                    <tr>
                      <td colSpan={6} className="border border-gray-300 px-2 py-1.5 text-right text-xs font-semibold text-gray-700 print:px-2 print:py-1 print:text-[10.5px]">
                        TOTAL:
                      </td>
                      <td className="border border-gray-300 px-1.5 py-1.5 text-right text-base font-bold text-gray-900 whitespace-nowrap print:px-2 print:py-1 print:text-[12px]">
                        {formatImporte(totalOrdenCalculado, orden.divisa)}
                      </td>
                      <td className="border border-gray-300 print:hidden" />
                      <td className="border border-gray-300 print:hidden" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500 print:py-2">
                No hay artículos en esta orden
              </div>
            )}
          </CardContent>
        </Card>

        {/* Acciones impresión */}
        <div className="flex flex-col items-center gap-2 print-hidden">
        <div className="flex flex-wrap justify-center gap-4">
          <Button
            type="button"
            onClick={() => {
              void handleDescargarLegajo();
            }}
            disabled={legajoDescargando}
            className="px-8 bg-slate-800 hover:bg-slate-900"
          >
            {legajoDescargando ? "Armando legajo..." : "Descargar legajo"}
          </Button>
          <Button
            type="button"
            onClick={descargarDatosFactura}
            className="px-8 bg-emerald-700 hover:bg-emerald-800"
          >
            Descargar datos de factura
          </Button>
          <Button
            type="button"
            onClick={descargarArticulosOrden}
            className="px-8 bg-sky-700 hover:bg-sky-800"
          >
            Descargar artículos
          </Button>
          {canViewImportes && (
            <Button
              onClick={() => handleImprimir(false)}
              className="px-8 bg-blue-600 hover:bg-blue-700"
            >
              🖨️ Imprimir OC
            </Button>
          )}
          <Button
            onClick={() => handleImprimir(true)}
            className="px-8 bg-emerald-600 hover:bg-emerald-700"
          >
            🖨️ Imprimir OR
          </Button>
        </div>
        {legajoError && (
          <p className="text-sm text-red-600">{legajoError}</p>
        )}
        </div>
      </div>
      </div>

      {/* Modal de Edición */}
      {canEdit && showEditModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-4xl mx-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold mb-4">✏️ Editar Orden de Compra</h3>
            
            <div className="space-y-6">
              {/* Información Básica */}
              <div className="bg-gray-50 p-4 rounded-lg">
                <h4 className="font-semibold text-gray-800 mb-3">📋 Información Básica</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="edit-noc">Número de Orden (NOC)</Label>
                    <Input
                      id="edit-noc"
                      type="number"
                      value={editData.noc}
                      onChange={(e) => setEditData({ ...editData, noc: e.target.value })}
                      placeholder="Ingrese el número de orden"
                    />
                  </div>
                  
                  <div>
                    <Label htmlFor="edit-estado">Estado</Label>
                    <select
                      id="edit-estado"
                      value={editData.estado || ''}
                      onChange={(e) => setEditData({ ...editData, estado: e.target.value })}
                      className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="pendiente">Pendiente</option>
                      <option value="necesita_autorizacion_de_finanzas">
                        Necesita autorizacion de finanzas
                      </option>
                      <option value="aprobada">Aprobada</option>
                      <option value="autorizada_por_finanzas">Autorizada por finanzas</option>
                      <option value="rechazada">Rechazada</option>
                      <option value="cumplida">Cumplida</option>
                      <option value="entrego_parcial">Entregó Parcial</option>
                      <option value="anulado">Anulado</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Información del Proveedor */}
              <div className="bg-blue-50 p-4 rounded-lg">
                <h4 className="font-semibold text-blue-800 mb-3">🏢 Información del Proveedor</h4>
                
                <div className="mb-4">
                  <Label htmlFor="edit-proveedor">Buscar Proveedor</Label>
                  <Input
                    id="edit-proveedor"
                    type="text"
                    value={busquedaProveedor}
                    onChange={(e) => setBusquedaProveedor(e.target.value)}
                    placeholder="Buscar por CUIT o nombre del proveedor"
                  />
                  
                  {/* Lista de proveedores filtrados */}
                  {busquedaProveedor && proveedoresFiltrados.length > 0 && (
                    <div className="mt-2 max-h-40 overflow-y-auto border border-gray-200 rounded-md">
                      {proveedoresFiltrados.map((proveedor) => (
                        <div
                          key={proveedor.id}
                          className="p-3 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-b-0"
                          onClick={() => handleSeleccionarProveedor(proveedor)}
                        >
                          <div className="font-medium">{proveedor.nombreprov}</div>
                          <div className="text-sm text-gray-600">
                            CUIT: {proveedor.cuitprov} | {proveedor.direccionprov}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  
                  {busquedaProveedor && proveedoresFiltrados.length === 0 && (
                    <div className="mt-2 p-3 text-sm text-gray-500 bg-gray-50 rounded-md">
                      No se encontraron proveedores
                    </div>
                  )}
                </div>

                {/* Información del proveedor seleccionado */}
                {editData.proveedor && (
                  <div className="bg-white p-4 rounded-lg border border-blue-200">
                    <h5 className="font-semibold text-blue-800 mb-2">✅ Proveedor Seleccionado</h5>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                      <div><strong>Nombre:</strong> {editData.proveedor}</div>
                      <div><strong>CUIT:</strong> {editData.cuit}</div>
                      <div><strong>Dirección:</strong> {editData.direccion}</div>
                      <div><strong>Teléfono:</strong> {editData.telefono}</div>
                      <div><strong>Email:</strong> {editData.email}</div>
                    </div>
                  </div>
                )}
              </div>

              {/* Información General */}
              <div className="bg-green-50 p-4 rounded-lg">
                <h4 className="font-semibold text-green-800 mb-3">ℹ️ Información General</h4>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="edit-lugar-entrega">Lugar de Entrega</Label>
                    <select
                      id="edit-lugar-entrega"
                      value={editData.lugar_entrega || ''}
                      onChange={(e) => setEditData({ ...editData, lugar_entrega: e.target.value })}
                      className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="">Seleccione el lugar de entrega</option>
                      <option value="Gascon 74 Boulogne horario lun a vie de 8 a 16 hrs">
                        Gascon 74 Boulogne horario lun a vie de 8 a 16 hrs
                      </option>
                      <option value="Parque industrial ruta 6, lote 26, Los Cardales horario lun a vie de 8 a 16 hrs">
                        Parque industrial ruta 6, lote 26, Los Cardales horario lun a vie de 8 a 16 hrs
                      </option>
                    </select>
                  </div>

                  <div>
                    <Label htmlFor="edit-fecha-prometida">Fecha acordada de entrega</Label>
                    <Input
                      id="edit-fecha-prometida"
                      type="date"
                      value={editData.fecha_prometida}
                      onChange={(e) =>
                        setEditData({ ...editData, fecha_prometida: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-4">
                    <div>
                      <Label>Facturas cargadas</Label>
                      {editFacturas.length === 0 ? (
                        <p className="text-sm text-gray-500 mt-1">No hay facturas cargadas.</p>
                      ) : (
                        <ul className="mt-2 space-y-2">
                          {editFacturas.map((factura, index) => {
                            const viewUrl = resolveFacturaHref(factura.path);
                            return (
                              <li
                                key={`${factura.path ?? "sin-path"}-${index}`}
                                className="flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-white p-2"
                              >
                                <div className="w-36">
                                  <Label htmlFor={`edit-fc-${index}`} className="sr-only">
                                    Nº de factura
                                  </Label>
                                  <Input
                                    id={`edit-fc-${index}`}
                                    type="number"
                                    value={factura.fc ?? ""}
                                    onChange={(e) => handleActualizarFcFactura(index, e.target.value)}
                                    placeholder="Nº FC"
                                    min="0"
                                  />
                                </div>
                                {factura.fecha ? (
                                  <span className="text-sm text-gray-600">
                                    {formatDateLocal(factura.fecha)}
                                  </span>
                                ) : null}
                                {canViewImportes && factura.monto != null ? (
                                  <span className="text-sm text-gray-600">
                                    {formatImporte(factura.monto, editData.divisa)}
                                  </span>
                                ) : null}
                                {viewUrl ? (
                                  <a
                                    href={viewUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-sm text-blue-600 underline"
                                  >
                                    Ver factura
                                  </a>
                                ) : factura.path ? (
                                  <span className="text-sm text-gray-600">Imagen adjunta</span>
                                ) : (
                                  <span className="text-sm text-gray-500">Sin imagen</span>
                                )}
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="ml-auto text-red-600 border-red-300 hover:bg-red-50"
                                  disabled={facturaUploading || saving}
                                  onClick={() => void handleQuitarFactura(index)}
                                >
                                  Quitar
                                </Button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-md border border-dashed border-gray-300 p-3">
                      <p className="text-sm font-medium text-gray-700 mb-2">Agregar factura</p>
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div>
                          <Label htmlFor="edit-nueva-fc">Nº de factura (FC) *</Label>
                          <Input
                            id="edit-nueva-fc"
                            type="number"
                            value={nuevaFacturaFc}
                            onChange={(e) => setNuevaFacturaFc(e.target.value)}
                            placeholder="Ej: 12345"
                            min="0"
                            required
                          />
                        </div>
                        <div>
                          <Label htmlFor="edit-nueva-fc-fecha">Fecha de factura *</Label>
                          <Input
                            id="edit-nueva-fc-fecha"
                            type="date"
                            value={nuevaFacturaFecha}
                            onChange={(e) => setNuevaFacturaFecha(e.target.value)}
                            required
                          />
                        </div>
                        <div>
                          <Label htmlFor="edit-nueva-fc-monto">Monto total *</Label>
                          <Input
                            id="edit-nueva-fc-monto"
                            type="number"
                            value={nuevaFacturaMonto}
                            onChange={(e) => setNuevaFacturaMonto(e.target.value)}
                            placeholder="0.00"
                            min="0"
                            step="0.01"
                            required
                          />
                        </div>
                        <div>
                          <Label htmlFor="edit-factura-imagen">Imagen / PDF (opcional)</Label>
                          <Input
                            key={`edit-${nuevaFacturaFileInputKey}`}
                            id="edit-factura-imagen"
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,application/pdf"
                            disabled={facturaUploading || saving}
                            onChange={(e) => setNuevaFacturaFile(e.target.files?.[0] ?? null)}
                            className="cursor-pointer"
                          />
                          <p className="text-xs text-gray-500 mt-1">
                            Si el archivo ya está en la entrega, guardá sin adjuntarlo de nuevo.
                          </p>
                          {nuevaFacturaFile && (
                            <p className="mt-1 text-xs text-gray-600">{nuevaFacturaFile.name}</p>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            className="mt-2"
                            disabled={facturaUploading || saving}
                            onClick={() => void handleGuardarFactura()}
                          >
                            {facturaUploading ? "Guardando..." : "Guardar factura"}
                          </Button>
                          {facturaUploadError && (
                            <p className="text-sm text-red-600 mt-1">{facturaUploadError}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <Label htmlFor="edit-fecha-entrega">Fecha de Entrega</Label>
                      <Input
                        id="edit-fecha-entrega"
                        type="date"
                        value={editData.fecha_entrega}
                        onChange={(e) => setEditData({ ...editData, fecha_entrega: e.target.value })}
                      />
                    </div>
                  </div>
                  
                  <div>
                    <Label htmlFor="edit-observaciones">Observaciones</Label>
                    <textarea
                      id="edit-observaciones"
                      value={editData.observaciones}
                      onChange={(e) => setEditData({ ...editData, observaciones: e.target.value })}
                      placeholder="Observaciones adicionales..."
                      className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      rows={3}
                    />
                  </div>
                  
                  <div>
                    <Label htmlFor="edit-divisa">Divisa</Label>
                    <select
                      id="edit-divisa"
                      name="divisa"
                      value={normalizeDivisa(editData.divisa)}
                      onChange={(e) => {
                        const val = normalizeDivisa(e.target.value);
                        setEditData(prev => ({ ...prev, divisa: val }));
                      }}
                      className="w-full p-2 border border-gray-300 rounded-md"
                    >
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                      <option value="ARS">ARS</option>
                    </select>
                  </div>

                  <div>
                    <Label htmlFor="edit-condicion-pago">Condición de Pago</Label>
                    <select
                      id="edit-condicion-pago"
                      value={editData.condicion_pago || ''}
                      onChange={(e) => setEditData({ ...editData, condicion_pago: e.target.value })}
                      className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="">Seleccione la condición de pago</option>
                      <option value="CC 30/60/90 DIAS FF">CC 30/60/90 DIAS FF</option>
                      <option value="CC 30/45/60 DIAS FF">CC 30/45/60 DIAS FF</option>
                      <option value="CC 60 DIAS FF">CC 60 DIAS FF</option>
                      <option value="CC 45 DIAS FF">CC 45 DIAS FF</option>
                      <option value="CC 30 DIAS FF">CC 30 DIAS FF</option>
                      <option value="CC 20 DIAS FF">CC 20 DIAS FF</option>
                      <option value="CC 15 DIAS FF">CC 15 DIAS FF</option>
                      <option value="CC 7 DIAS FF">CC 7 DIAS FF</option>
                      <option value="CC 1 DIA FF">CC 1 DIA FF</option>
                      <option value="ECHEQ 45 DIAS FF">ECHEQ 45 DIAS FF</option>
                      <option value="ECHEQ 30 DIAS FF">ECHEQ 30 DIAS FF</option>
                      <option value="ECHEQ 20 DIAS FF">ECHEQ 20 DIAS FF</option>
                      <option value="ECHEQ 15 DIAS FF">ECHEQ 15 DIAS FF</option>
                      <option value="PAGO ANTICIPADO">PAGO ANTICIPADO</option>
                      <option value="PAGO CONTRA ENTREGA">PAGO CONTRA ENTREGA</option>
                    </select>
                  </div>

                  <div>
                    <Label htmlFor="edit-tipo-pago">Tipo de Pago</Label>
                    <select
                      id="edit-tipo-pago"
                      value={editData.tipo_pago || ''}
                      onChange={(e) => setEditData({ ...editData, tipo_pago: e.target.value })}
                      className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="">Seleccione tipo de pago</option>
                      <option value="CTA A">CTA A</option>
                      <option value="CTA B">CTA B</option>
                      <option value="MERCADO LIBRE">MERCADO LIBRE</option>
                    </select>
                  </div>

                  <div>
                    <Label htmlFor="edit-cod-cta">Código de Cuenta</Label>
                    <select
                      id="edit-cod-cta"
                      value={editData.cod_cta || ''}
                      onChange={(e) => setEditData({ ...editData, cod_cta: e.target.value })}
                      className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="">Seleccione código de cuenta</option>
                      <option value="1111 MAQ VIDRIERIA">1111 MAQ VIDRIERIA</option>
                      <option value="1115 MAQ HERR GENERAL">1115 MAQ HERR GENERAL</option>
                      <option value="1401 MATERIA PRIMA PVC">1401 MATERIA PRIMA PVC</option>
                      <option value="1402 MATERIA PRIMA ALUMINIO">1402 MATERIA PRIMA ALUMINIO</option>
                      <option value="1403 MATERIA PRIMA VIDRIO">1403 MATERIA PRIMA VIDRIO</option>
                      <option value="1404 HERRAJES PANOL CARDALES">1404 HERRAJES PANOL CARDALES</option>
                      <option value="1408 SILICONA SELLADORES ESPUMA CARDALES">1408 SILICONA SELLADORES ESPUMA CARDALES</option>
                      <option value="1412 TORNILLERIA CARDALES">1412 TORNILLERIA CARDALES</option>
                      <option value="1413 TELA MOSQUITERO">1413 TELA MOSQUITERO</option>
                      <option value="1414 BURLETE">1414 BURLETE</option>
                      <option value="1415 FELPAS Y CORDON">1415 FELPAS Y CORDON</option>
                      <option value="1416 INSUMOS DVH">1416 INSUMOS DVH</option>
                      <option value="1509 ALMUERZOS VIANDAS">1509 ALMUERZOS VIANDAS</option>
                      <option value="1511 CAPACITACION DE PERSONAL">1511 CAPACITACION DE PERSONAL</option>
                      <option value="1512 INDUMENTARIA OPERARIOS">1512 INDUMENTARIA OPERARIOS</option>
                      <option value="1514 EPP">1514 EPP</option>
                      <option value="1527 ALCOHOL ISOP">1527 ALCOHOL ISOP</option>
                      <option value="1528 FERRET INSUMOS CARDALES">1528 FERRET INSUMOS CARDALES</option>
                      <option value="1529 EMBALAJE">1529 EMBALAJE</option>
                      <option value="1530 LUBRICANTE MAQUINAS">1530 LUBRICANTE MAQUINAS</option>
                      <option value="1540 MANTENIMIENTO PVC">1540 MANTENIMIENTO PVC</option>
                      <option value="1541 MANT MAQ VIDRIO">1541 MANT MAQ VIDRIO</option>
                      <option value="1545 MANTENIM MAQ GENERAL">1545 MANTENIM MAQ GENERAL</option>
                      <option value="1548 MANT RODADOS Y FLOTA">1548 MANT RODADOS Y FLOTA</option>
                      <option value="1549 MANTENIMIENTO INMUEBLE">1549 MANTENIMIENTO INMUEBLE</option>
                      <option value="1604 BOTIQUIN PRIM AUX">1604 BOTIQUIN PRIM AUX</option>
                      <option value="1604 FARMACIA CARDALES">1604 FARMACIA CARDALES</option>
                      <option value="1606 LIBRERÍA CARDALES">1606 LIBRERÍA CARDALES</option>
                      <option value="1625 HONO SEG E HIG">1625 HONO SEG E HIG</option>
                      <option value="1705 INV ESCOBAR">1705 INV ESCOBAR</option>
                      <option value="1706 INV EQUIP DE PRODUCCION">1706 INV EQUIP DE PRODUCCION</option>
                      <option value="1708 INV MOBILIARIO CARDALES">1708 INV MOBILIARIO CARDALES</option>
                      <option value="1709 INV EQUI COMPUT">1709 INV EQUI COMPUT</option>
                      <option value="2114 MAQ EQUIP Y HERRAM REPARACIONES">2114 MAQ EQUIP Y HERRAM REPARACIONES</option>
                      <option value="2404 HERRAJES GASCON">2404 HERRAJES GASCON</option>
                      <option value="2408 SILICONA SELLADORES ESPUMA GASCON">2408 SILICONA SELLADORES ESPUMA GASCON</option>
                      <option value="2412 TORNILLERIA GASCON">2412 TORNILLERIA GASCON</option>
                      <option value="2414 BURLETE GASCON">2414 BURLETE GASCON</option>
                      <option value="2415 FELPA Y CORDON GASCON">2415 FELPA Y CORDON GASCON</option>
                      <option value="2528 FERRET INSUMOS GASCON">2528 FERRET INSUMOS GASCON</option>
                    </select>
                  </div>

                  <div>
                    <Label htmlFor="edit-sector">Sector</Label>
                    <select
                      id="edit-sector"
                      value={editData.sector || ''}
                      onChange={(e) => setEditData({ ...editData, sector: e.target.value })}
                      className="w-full p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="">Seleccione el sector</option>
                      {editData.sector &&
                        !(SECTORES_CONSULTA as readonly string[]).includes(editData.sector) && (
                          <option value={editData.sector}>
                            {etiquetaSector(editData.sector)}
                          </option>
                        )}
                      {SECTORES_CONSULTA.map((sector) => (
                        <option key={sector} value={sector}>
                          {etiquetaSector(sector)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <Label htmlFor="edit-clasificacion-compra">Clasificación de compra</Label>
                    <select
                      id="edit-clasificacion-compra"
                      value={editData.clasificacion_compra || ''}
                      onChange={(e) =>
                        setEditData({ ...editData, clasificacion_compra: e.target.value })
                      }
                      className="w-full p-2 border border-gray-300 rounded-md"
                    >
                      <option value="">Seleccione la clasificación de compra</option>
                      <option value="productiva">Productiva</option>
                      <option value="no productiva">No productiva</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Artículos de la Orden */}
              <div className="bg-purple-50 p-4 rounded-lg">
                <div className="flex justify-between items-center mb-3">
                  <h4 className="font-semibold text-purple-800">📦 Artículos de la Orden</h4>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      onClick={() => {
                        setCatalogoError(null);
                        setShowCatalogoModal(true);
                      }}
                      className="bg-sky-600 hover:bg-sky-700 text-sm"
                    >
                      ➕ Agregar por Cod. Int.
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setShowArticuloModal(true)}
                      className="bg-purple-600 hover:bg-purple-700 text-sm"
                    >
                      ➕ Agregar Artículo
                    </Button>
                    <Button
                      type="button"
                      onClick={abrirModalPic}
                      className="bg-emerald-600 hover:bg-emerald-700 text-sm"
                    >
                      Tomar de PIC
                    </Button>
                  </div>
                </div>

                <div className="bg-gray-100 print:bg-gray-200">
                  <div className="grid grid-cols-1 md:grid-cols-7 gap-2 items-center">
                    <div className="md:col-span-2 border border-gray-300 px-3 py-2 text-left text-sm font-semibold text-gray-700 print:px-2 print:py-1 print:text-xs">
                      Artículo
                    </div>
                    <div className="border border-gray-300 px-3 py-2 text-center text-sm font-semibold text-gray-700 print:px-2 print:py-1 print:text-xs">
                      Cantidad
                    </div>
                    <div className="border border-gray-300 px-3 py-2 text-right text-sm font-semibold text-gray-700 print:px-2 print:py-1 print:text-xs">
                      Costo unit.
                    </div>
                    <div className="border border-gray-300 px-3 py-2 text-right text-sm font-semibold text-gray-700 print:px-2 print:py-1 print:text-xs">
                      Descuento %
                    </div>
                    <div className="border border-gray-300 px-3 py-2 text-right text-sm font-semibold text-gray-700 print:px-2 print:py-1 print:text-xs">
                      Costo unit. c/ desc.
                    </div>
                    <div className="border border-gray-300 px-3 py-2 text-right text-sm font-semibold text-gray-700 print:px-2 print:py-1 print:text-xs">
                      Total
                    </div>
                  </div>
                </div>
                
                {editData.articulos.length > 0 ? (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {editData.articulos.map((articulo, index) => (
                      <div key={index} className="bg-white p-3 rounded-lg border border-purple-200">
                        <div className="grid grid-cols-1 md:grid-cols-7 gap-2 items-start">
                          <div className="md:col-span-2 space-y-2">
                            <Input
                              value={articulo.articulo_nombre}
                              onChange={(e) => handleEditarArticulo(index, 'articulo_nombre', e.target.value)}
                              placeholder="Nombre del artículo"
                              className="text-sm"
                            />
                            <div className="flex flex-col gap-1 text-xs text-gray-600 pl-0.5">
                              <p className="leading-snug">
                                <span className="text-gray-500">Cod. Int.: </span>
                                {articulo.codint?.trim() ? articulo.codint : "-"}
                              </p>
                              <p className="leading-snug">
                                <span className="text-gray-500">Descripción: </span>
                                {articulo.descripcion?.trim() ? articulo.descripcion : "-"}
                              </p>
                              <p className="leading-snug font-bold text-red-600">
                                <span className="text-gray-500 font-normal">Presentacion: </span>
                                {articulo.presentacion?.trim() ? articulo.presentacion : "-"}
                              </p>
                              <p className="leading-snug">
                                <span className="text-gray-500">Cod. prov. sug.: </span>
                                {articulo.codprovsug?.trim() ? articulo.codprovsug : "-"}
                              </p>
                            </div>
                          </div>
                          <div>
                            <Input
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              value={
                                cantidadEdicion[articulo.articulo_id] ??
                                String(articulo.cantidad)
                              }
                              onChange={(e) => {
                                const valor = e.target.value;
                                if (!esEntradaDecimalValida(valor)) return;
                                setCantidadEdicion((prev) => ({
                                  ...prev,
                                  [articulo.articulo_id]: valor,
                                }));
                                handleEditarArticulo(
                                  index,
                                  "cantidad",
                                  parseCantidadDecimal(valor)
                                );
                              }}
                              onBlur={(e) => {
                                handleEditarArticulo(
                                  index,
                                  "cantidad",
                                  parseCantidadDecimal(e.target.value)
                                );
                                setCantidadEdicion((prev) => {
                                  const next = { ...prev };
                                  delete next[articulo.articulo_id];
                                  return next;
                                });
                              }}
                              placeholder="Cantidad"
                              className="text-sm"
                            />
                          </div>
                          <div>
                            <Input
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              value={precioEdicion[articulo.articulo_id] ?? String(articulo.precio_unitario)}
                              onChange={(e) => {
                                const valor = e.target.value;
                                if (!esEntradaDecimalValida(valor)) return;
                                setPrecioEdicion((prev) => ({ ...prev, [articulo.articulo_id]: valor }));
                                handleEditarArticulo(index, 'precio_unitario', parseCantidadDecimal(valor));
                              }}
                              onBlur={(e) => {
                                handleEditarArticulo(index, 'precio_unitario', parseCantidadDecimal(e.target.value));
                                setPrecioEdicion((prev) => {
                                  const next = { ...prev };
                                  delete next[articulo.articulo_id];
                                  return next;
                                });
                              }}
                              placeholder="Precio unit."
                              className="text-sm"
                            />
                          </div>
                          <div>
                            <Input
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              value={descuentoEdicion[articulo.articulo_id] ?? String(articulo.descuento ?? 0)}
                              onChange={(e) => {
                                const valor = e.target.value;
                                if (!esEntradaDecimalValida(valor)) return;
                                setDescuentoEdicion((prev) => ({ ...prev, [articulo.articulo_id]: valor }));
                                handleEditarArticulo(index, 'descuento', parseDescuentoPorcentaje(valor));
                              }}
                              onBlur={(e) => {
                                handleEditarArticulo(index, 'descuento', parseDescuentoPorcentaje(e.target.value));
                                setDescuentoEdicion((prev) => {
                                  const next = { ...prev };
                                  delete next[articulo.articulo_id];
                                  return next;
                                });
                              }}
                              placeholder="Desc. %"
                              className="text-sm"
                            />
                          </div>
                          <div className="text-sm text-right whitespace-nowrap self-center">
                            {formatImporte(calcularPrecioConDescuento(articulo.precio_unitario, articulo.descuento), editData.divisa)}
                          </div>
                          <div className="flex items-center justify-between gap-1 self-center">
                            <span className="font-semibold text-sm whitespace-nowrap">
                              {formatImporte(getRowTotal(articulo), editData.divisa)}
                            </span>
                            <Button
                              onClick={() => handleEliminarArticulo(index)}
                              variant="outline"
                              size="sm"
                              className="text-red-600 border-red-300 hover:bg-red-50 ml-2 shrink-0"
                            >
                              ❌
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                    
                    {/* Total de la orden */}
                    <div className="bg-purple-100 p-3 rounded-lg border-2 border-purple-300">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-lg">Total de la Orden:</span>
                        <span className="font-bold text-xl text-purple-800 whitespace-nowrap">
                          {formatImporte(
                            editData.articulos.reduce((sum, item) => sum + getRowTotal(item), 0),
                            editData.divisa
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8 text-gray-500">
                    <p>No hay artículos en esta orden</p>
                    <div className="mt-2 flex flex-wrap justify-center gap-2">
                      <Button
                        type="button"
                        onClick={() => {
                          setCatalogoError(null);
                          setShowCatalogoModal(true);
                        }}
                        className="bg-sky-600 hover:bg-sky-700"
                      >
                        Agregar por Cod. Int.
                      </Button>
                      <Button
                        type="button"
                        onClick={() => setShowArticuloModal(true)}
                        className="bg-purple-600 hover:bg-purple-700"
                      >
                        Agregar el primer artículo
                      </Button>
                      <Button
                        type="button"
                        onClick={abrirModalPic}
                        className="bg-emerald-600 hover:bg-emerald-700"
                      >
                        Tomar de PIC
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            
            <div className="flex justify-end gap-3 mt-6">
              <Button
                onClick={handleCloseEditModal}
                variant="outline"
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button
                onClick={handleSaveEdit}
                disabled={saving}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {saving ? "Guardando..." : "Guardar Cambios"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal para Agregar Artículo */}
      {showArticuloModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-4">
            <h3 className="text-lg font-semibold mb-4">➕ Agregar Nuevo Artículo</h3>
            
            <div className="space-y-4">
              <div>
                <Label htmlFor="nuevo-articulo-nombre">Nombre del Artículo</Label>
                <Input
                  id="nuevo-articulo-nombre"
                  type="text"
                  value={nuevoArticulo.articulo_nombre}
                  onChange={(e) => setNuevoArticulo({ ...nuevoArticulo, articulo_nombre: e.target.value })}
                  placeholder="Ingrese el nombre del artículo"
                />
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="nuevo-articulo-cantidad">Cantidad</Label>
                  <Input
                    id="nuevo-articulo-cantidad"
                    type="number"
                    value={nuevoArticulo.cantidad}
                    onChange={(e) => setNuevoArticulo({ ...nuevoArticulo, cantidad: parseInt(e.target.value) || 1 })}
                    min="1"
                  />
                </div>
                
                <div>
                  <Label htmlFor="nuevo-articulo-precio">Precio Unitario</Label>
                  <Input
                    id="nuevo-articulo-precio"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={nuevoArticulo.precio_unitario}
                    onChange={(e) => {
                      const valor = e.target.value;
                      if (!esEntradaDecimalValida(valor)) return;
                      setNuevoArticulo({ ...nuevoArticulo, precio_unitario: valor });
                    }}
                    onBlur={() => {
                      setNuevoArticulo((prev) => ({
                        ...prev,
                        precio_unitario: String(parseCantidadDecimal(prev.precio_unitario)),
                      }));
                    }}
                    placeholder="0.00"
                  />
                </div>
                <div>
                  <Label htmlFor="nuevo-articulo-descuento">Descuento %</Label>
                  <Input
                    id="nuevo-articulo-descuento"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={nuevoArticulo.descuento}
                    onChange={(e) => {
                      const valor = e.target.value;
                      if (!esEntradaDecimalValida(valor)) return;
                      setNuevoArticulo({ ...nuevoArticulo, descuento: valor });
                    }}
                    onBlur={() => {
                      setNuevoArticulo((prev) => ({
                        ...prev,
                        descuento: String(parseDescuentoPorcentaje(prev.descuento)),
                      }));
                    }}
                    placeholder="0.00"
                  />
                </div>
              </div>
              
              <div className="bg-gray-50 p-3 rounded-lg">
                <div className="flex justify-between items-center">
                  <span className="font-medium">Total:</span>
                  <span className="font-bold text-lg whitespace-nowrap">
                    {formatImporte(
                      nuevoArticulo.cantidad * calcularPrecioConDescuento(
                        parseCantidadDecimal(nuevoArticulo.precio_unitario),
                        parseDescuentoPorcentaje(nuevoArticulo.descuento)
                      ),
                      editData.divisa
                    )}
                  </span>
                </div>
              </div>
            </div>
            
            <div className="flex justify-end gap-3 mt-6">
              <Button
                onClick={() => {
                  setShowArticuloModal(false);
                  setNuevoArticulo({
                    articulo_nombre: '',
                    cantidad: 1,
                    precio_unitario: '0',
                    descuento: '0'
                  });
                }}
                variant="outline"
              >
                Cancelar
              </Button>
              <Button
                onClick={handleAgregarArticulo}
                disabled={!nuevoArticulo.articulo_nombre.trim()}
                className="bg-purple-600 hover:bg-purple-700"
              >
                Agregar Artículo
              </Button>
            </div>
          </div>
        </div>
      )}

      {showCatalogoModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold mb-1">Agregar artículo del catálogo</h3>
            <p className="text-sm text-gray-600 mb-4">
              Busque por código interno en la tabla de artículos. El precio y el descuento se completan desde el catálogo y puede ajustarlos.
            </p>

            <div className="space-y-4">
              <div>
                <Label htmlFor="catalogo-codint">Código interno</Label>
                <Input
                  id="catalogo-codint"
                  type="text"
                  value={catalogoForm.codint}
                  onChange={(e) => {
                    setCatalogoForm((prev) => ({ ...prev, codint: e.target.value }));
                    setCatalogoEncontrado(null);
                    setCatalogoError(null);
                  }}
                  placeholder="Ej: 1416"
                  autoComplete="off"
                />
                <p className="text-xs text-gray-500 mt-1">
                  {catalogoBuscando ? "Buscando..." : "Escriba el código interno del artículo"}
                </p>
              </div>

              {catalogoResultados.length > 0 && (
                <div className="border rounded-lg max-h-40 overflow-y-auto divide-y">
                  {catalogoResultados.map((art) => (
                    <button
                      key={art.id}
                      type="button"
                      onClick={() => seleccionarArticuloCatalogo(art)}
                      className="w-full text-left px-3 py-2 hover:bg-sky-50"
                    >
                      <span className="font-medium text-sm">{art.articulo}</span>
                      <span className="ml-2 text-xs text-sky-800">Cod. Int.: {art.codint?.trim() || "-"}</span>
                      <span className="ml-2 text-xs text-gray-600">Cód. proveedor: {art.codprovsug?.trim() || "-"}</span>
                      {art.descripcion?.trim() && (
                        <p className="text-xs text-gray-500 mt-0.5">{art.descripcion}</p>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {!catalogoBuscando &&
                catalogoForm.codint.trim().length > 0 &&
                catalogoResultados.length === 0 &&
                !catalogoEncontrado && (
                  <p className="text-sm text-amber-700">
                    No hay artículos con ese código interno.
                  </p>
                )}

              {catalogoEncontrado && (
                <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 text-sm">
                  <p className="font-medium">{catalogoEncontrado.articulo}</p>
                  <p className="text-gray-600 mt-1">
                    Cod. Int.: {catalogoEncontrado.codint?.trim() || "-"}
                  </p>
                  <p className="text-gray-600 mt-0.5">
                    Cód. proveedor: {catalogoEncontrado.codprovsug?.trim() || "-"}
                  </p>
                  <p className="text-gray-600 mt-1">
                    Descripción: {catalogoEncontrado.descripcion?.trim() || "-"}
                  </p>
                  <p className="text-red-600 font-semibold mt-0.5">
                    Presentación: {catalogoEncontrado.presentacion?.trim() || "-"}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="catalogo-cantidad">Cantidad</Label>
                  <Input
                    id="catalogo-cantidad"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={catalogoForm.cantidad}
                    onChange={(e) => {
                      const valor = e.target.value;
                      if (!esEntradaDecimalValida(valor)) return;
                      setCatalogoForm((prev) => ({ ...prev, cantidad: valor }));
                    }}
                    onBlur={() => {
                      setCatalogoForm((prev) => ({
                        ...prev,
                        cantidad: String(parseCantidadDecimal(prev.cantidad) || ""),
                      }));
                    }}
                  />
                </div>
                <div>
                  <Label htmlFor="catalogo-precio">Precio</Label>
                  <Input
                    id="catalogo-precio"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={catalogoForm.precio_unitario}
                    onChange={(e) => {
                      const valor = e.target.value;
                      if (!esEntradaDecimalValida(valor)) return;
                      setCatalogoForm((prev) => ({ ...prev, precio_unitario: valor }));
                    }}
                    onBlur={() => {
                      setCatalogoForm((prev) => ({
                        ...prev,
                        precio_unitario: String(parseCantidadDecimal(prev.precio_unitario)),
                      }));
                    }}
                  />
                </div>
                <div>
                  <Label htmlFor="catalogo-descuento">Descuento %</Label>
                  <Input
                    id="catalogo-descuento"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={catalogoForm.descuento}
                    onChange={(e) => {
                      const valor = e.target.value;
                      if (!esEntradaDecimalValida(valor)) return;
                      setCatalogoForm((prev) => ({ ...prev, descuento: valor }));
                    }}
                    onBlur={() => {
                      setCatalogoForm((prev) => ({
                        ...prev,
                        descuento: String(parseDescuentoPorcentaje(prev.descuento)),
                      }));
                    }}
                  />
                </div>
              </div>

              <div className="bg-gray-50 p-3 rounded-lg">
                <div className="flex justify-between items-center">
                  <span className="font-medium">Subtotal</span>
                  <span className="font-bold text-lg whitespace-nowrap">
                    {formatImporte(
                      parseCantidadDecimal(catalogoForm.cantidad) *
                        calcularPrecioConDescuento(
                          parseCantidadDecimal(catalogoForm.precio_unitario),
                          parseDescuentoPorcentaje(catalogoForm.descuento)
                        ),
                      editData.divisa
                    )}
                  </span>
                </div>
              </div>

              {catalogoError && (
                <p className="text-sm text-red-600">{catalogoError}</p>
              )}
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <Button type="button" onClick={cerrarCatalogoModal} variant="outline">
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleAgregarArticuloCatalogo}
                disabled={!catalogoEncontrado || parseCantidadDecimal(catalogoForm.cantidad) <= 0}
                className="bg-sky-600 hover:bg-sky-700"
              >
                Agregar artículo
              </Button>
            </div>
          </div>
        </div>
      )}

      {showPicModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[70] p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-3xl mx-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold mb-1">Tomar artículo de PIC</h3>
            <p className="text-sm text-gray-600 mb-4">
              Solo PIC aprobados o confirmados. Si el artículo ya está en otra orden de compra, no se puede tomar.
            </p>

            <div className="mb-4">
              <Label htmlFor="pic-busqueda">Buscar</Label>
              <Input
                id="pic-busqueda"
                type="text"
                value={picBusqueda}
                onChange={(e) => setPicBusqueda(e.target.value)}
                placeholder="Artículo, PIC, código interno, sector o solicitante"
                autoComplete="off"
              />
            </div>

            {picLoading && (
              <p className="text-sm text-gray-600">Cargando artículos...</p>
            )}

            {picError && (
              <p className="text-sm text-red-600 mb-3">{picError}</p>
            )}

            {!picLoading && (() => {
              const termino = picBusqueda.trim().toLowerCase();
              const visibles = picArticulos.filter((art) => {
                if (!termino) return true;
                const texto = [
                  art.nombre,
                  art.pedidoId,
                  art.codint,
                  art.sector,
                  art.solicita,
                  art.descripcion,
                  art.estado,
                ]
                  .filter(Boolean)
                  .join(" ")
                  .toLowerCase();
                return texto.includes(termino);
              });

              if (visibles.length === 0) {
                return (
                  <p className="text-sm text-gray-500">
                    No hay artículos de PIC aprobados o confirmados para esa búsqueda.
                  </p>
                );
              }

              return (
                <div className="space-y-2 max-h-[50vh] overflow-y-auto">
                  {visibles.map((art) => {
                    const yaEnOrden = editData.articulos.some(
                      (item) =>
                        normalizeArticuloId(item.articulo_id) === normalizeArticuloId(art.id)
                    );
                    const tomado = art.tomadoEnNoc != null;
                    const bloqueado = tomado || yaEnOrden;
                    const motivo = tomado
                      ? art.tomadoEnNoc && art.tomadoEnNoc > 0
                        ? `Tomado en OC ${art.tomadoEnNoc}`
                        : "Tomado en otra orden"
                      : yaEnOrden
                        ? "Ya está en esta orden"
                        : "Tomar";

                    return (
                      <div
                        key={art.id}
                        className="flex items-start justify-between gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{art.nombre}</span>
                            <span
                              className={`px-2 py-0.5 text-xs rounded-full ${
                                art.origen === "productivo"
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-green-100 text-green-800"
                              }`}
                            >
                              {art.origen === "productivo" ? "Productivo" : "General"}
                            </span>
                            <span className="px-2 py-0.5 text-xs rounded-full bg-gray-200 text-gray-700">
                              PIC {art.pedidoId}
                            </span>
                            <span
                              className={`px-2 py-0.5 text-xs rounded-full ${
                                art.estado === "confirmado"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {art.estado}
                            </span>
                          </div>
                          <p className="text-xs text-gray-600 mt-1">
                            Cantidad: {art.cantidad}
                            {art.sector ? ` | Sector: ${art.sector}` : ""}
                            {art.solicita ? ` | Solicita: ${art.solicita}` : ""}
                            {` | Cod. Int.: ${art.codint?.trim() || "-"} | Cód. proveedor: ${art.codprovsug?.trim() || "-"}`}
                          </p>
                          {art.descripcion && (
                            <p className="text-xs text-gray-500 mt-0.5">{art.descripcion}</p>
                          )}
                        </div>
                        <Button
                          type="button"
                          onClick={() => handleTomarArticuloPic(art)}
                          disabled={bloqueado}
                          className="shrink-0 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300"
                        >
                          {motivo}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            <div className="flex justify-end mt-6">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowPicModal(false);
                  setPicError(null);
                }}
              >
                Cerrar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cargar entrega */}
      {showEntregaModal && orden && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-3xl mx-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold mb-4">📦 Cargar entrega del proveedor</h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <div>
                <Label htmlFor="entrega-fc">Factura</Label>
                <Input
                  id="entrega-fc"
                  type="number"
                  value={entregaForm.fc}
                  onChange={(e) =>
                    setEntregaForm((prev) => ({ ...prev, fc: e.target.value }))
                  }
                  placeholder="Nº factura"
                  min="0"
                />
              </div>
              <div>
                <Label htmlFor="entrega-rt">Remito</Label>
                <Input
                  id="entrega-rt"
                  type="number"
                  value={entregaForm.rt}
                  onChange={(e) =>
                    setEntregaForm((prev) => ({ ...prev, rt: e.target.value }))
                  }
                  placeholder="Nº remito"
                  min="0"
                />
              </div>
              <div>
                <Label htmlFor="entrega-fecha">Fecha de entrega *</Label>
                <Input
                  id="entrega-fecha"
                  type="date"
                  value={entregaForm.fecha_entrega}
                  onChange={(e) =>
                    setEntregaForm((prev) => ({
                      ...prev,
                      fecha_entrega: e.target.value,
                    }))
                  }
                />
              </div>
            </div>
            <p className="text-xs text-gray-500 -mt-2 mb-4">
              Debe indicar al menos factura o remito (documento de recepción).
            </p>

            <div className="mb-4">
              <Label htmlFor="entrega-archivo">
                Documento adjunto (PDF, JPG, PNG){canEdit ? "" : " *"}
              </Label>
              <Input
                id="entrega-archivo"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setEntregaFile(file);
                  setEntregaError(null);
                }}
                className="mt-1"
              />
              {entregaFile ? (
                <p className="text-sm text-gray-600 mt-1">
                  Archivo: {entregaFile.name}
                </p>
              ) : canEdit ? (
                <p className="text-xs text-gray-500 mt-1">
                  Opcional para administradores: puede registrar la recepción sin adjunto.
                </p>
              ) : null}
            </div>

            {(() => {
              const prevEntregas = toEntregaRegistrosPreserving(
                orden.entregas,
                orden.articulos || []
              );
              if (prevEntregas.length === 0) return null;
              return (
                <div className="border rounded-lg overflow-hidden mb-4 bg-emerald-50/50">
                  <div className="bg-emerald-100 px-3 py-2 text-sm font-semibold text-emerald-900">
                    Entregas ya cargadas ({prevEntregas.length}) — se conservan al guardar
                  </div>
                  <ul className="divide-y max-h-36 overflow-y-auto text-sm">
                    {prevEntregas.map((reg, idx) => {
                      const totalCant = reg.items.reduce(
                        (sum, item) => sum + item.cantidad_entregada,
                        0
                      );
                      return (
                        <li
                          key={`${reg.fact_path}-${idx}`}
                          className={`px-3 py-2 ${
                            reg.anulado ? "text-gray-400 line-through" : "text-gray-700"
                          }`}
                        >
                          <span className="font-medium">#{idx + 1}</span>
                          {reg.anulado && (
                            <span className="ml-1 no-underline inline-flex text-xs font-semibold text-red-600">
                              (anulada)
                            </span>
                          )}
                          {reg.fc != null && <> · FC {reg.fc}</>}
                          {reg.rt != null && <> · RT {reg.rt}</>}
                          {reg.fecha_entrega && <> · {reg.fecha_entrega}</>}
                          <> · {reg.items.length} art. · cant. {totalCant}</>
                          {reg.fact_path ? (
                            <span className="text-xs text-gray-500 block truncate no-underline">
                              Doc: {reg.fact_path}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })()}

            <div className="border rounded-lg overflow-hidden mb-4">
              <div className="bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700">
                Artículos de la orden — cantidad entregada en esta entrega
              </div>
              <div className="divide-y max-h-64 overflow-y-auto">
                {(orden.articulos || []).map((art, index) => {
                  const entrega = getEntregaForArticulo(
                    orden.entregas,
                    index,
                    art,
                    orden.devoluciones
                  );
                  const pendiente = entrega.pendientes ?? Math.max(0, art.cantidad - (entrega.entregadas ?? 0));
                  return (
                    <div
                      key={art.articulo_id || index}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-3 py-2 text-sm"
                    >
                      <div className="md:col-span-6">
                        <p className="font-medium text-gray-900">{art.articulo_nombre}</p>
                        <p className="text-xs text-gray-600">
                          Cod. Int.: {art.codint?.trim() || "-"} · Cód. proveedor: {art.codprovsug?.trim() || "-"}
                        </p>
                        <p className="text-xs text-gray-500">
                          Pedido: {art.cantidad} · Entregadas: {formatCantidadEntrega(entrega.entregadas)} · Pendientes: {formatCantidadEntrega(pendiente)}
                        </p>
                      </div>
                      <div className="md:col-span-3">
                        <Label className="text-xs text-gray-500">Cant. entregada</Label>
                        <Input
                          type="number"
                          min="0"
                          max={pendiente}
                          step="1"
                          value={entregaCantidades[art.articulo_id] ?? ""}
                          onChange={(e) =>
                            setEntregaCantidades((prev) => ({
                              ...prev,
                              [art.articulo_id]: e.target.value,
                            }))
                          }
                          placeholder="0"
                          className="h-9"
                        />
                      </div>
                      <div className="md:col-span-3 text-xs text-gray-500">
                        Máx. esta entrega: {pendiente}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {entregaError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                {entregaError}
              </div>
            )}

            <div className="flex justify-end gap-3">
              <Button
                onClick={handleCloseEntregaModal}
                variant="outline"
                disabled={entregaSaving}
              >
                Cancelar
              </Button>
              <Button
                onClick={handleGuardarEntrega}
                disabled={entregaSaving}
                className="bg-emerald-600 hover:bg-emerald-700"
              >
                {entregaSaving ? "Guardando..." : "Guardar entrega"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ver entregas */}
      {showVerEntregasModal && orden && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-3xl mx-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 mb-4">
              <h3 className="text-lg font-semibold">👁️ Entregas cargadas</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowVerEntregasModal(false);
                  setAnularEntregaIndex(null);
                  setAnularEntregaObservacion("");
                  setAnularEntregaError(null);
                }}
              >
                Cerrar
              </Button>
            </div>

            {verEntregasLoading && (
              <p className="text-sm text-gray-500 mb-3">Cargando documentos...</p>
            )}

            {anularEntregaError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                {anularEntregaError}
              </div>
            )}

            {(() => {
              const registros = toEntregaRegistrosPreserving(
                orden.entregas,
                orden.articulos || []
              );
              const articuloPorId = new Map(
                (orden.articulos || []).map((art) => [
                  normalizeArticuloId(art.articulo_id),
                  art,
                ])
              );

              if (registros.length === 0) {
                return (
                  <div className="text-center py-10 text-gray-500">
                    No hay entregas cargadas en esta orden.
                  </div>
                );
              }

              return (
                <div className="space-y-4">
                  {registros.map((reg, idx) => {
                    const documentos =
                      reg.adjuntos && reg.adjuntos.length > 0
                        ? reg.adjuntos
                        : reg.fact_path
                          ? [reg.fact_path]
                          : [];
                    const totalCant = reg.items.reduce(
                      (sum, item) => sum + item.cantidad_entregada,
                      0
                    );
                    const estaAnulada = reg.anulado === true;
                    const confirmandoAnular = anularEntregaIndex === idx;
                    return (
                      <div
                        key={`${reg.fact_path || "sin-doc"}-${idx}`}
                        className={`border rounded-lg overflow-hidden ${
                          estaAnulada
                            ? "border-gray-300 opacity-80"
                            : "border-teal-200"
                        }`}
                      >
                        <div
                          className={`px-4 py-3 flex flex-wrap items-center justify-between gap-2 ${
                            estaAnulada ? "bg-gray-100" : "bg-teal-50"
                          }`}
                        >
                          <div className="text-sm text-gray-800">
                            <span className="font-semibold">Entrega #{idx + 1}</span>
                            {estaAnulada && (
                              <span className="ml-2 inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold bg-red-100 text-red-700">
                                Anulada
                              </span>
                            )}
                            {reg.fc != null && (
                              <span className="ml-2">FC: {reg.fc}</span>
                            )}
                            {reg.rt != null && (
                              <span className="ml-2">RT: {reg.rt}</span>
                            )}
                            {reg.fecha_entrega && (
                              <span className="ml-2">
                                Fecha: {formatDateLocal(reg.fecha_entrega)}
                              </span>
                            )}
                            {estaAnulada && reg.fecha_anulacion && (
                              <span className="ml-2 text-red-600">
                                Anulada: {formatDateLocal(reg.fecha_anulacion)}
                              </span>
                            )}
                            <span className="ml-2 text-gray-500">
                              · {reg.items.length} art. · cant. {totalCant}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {documentos.length > 0 ? (
                              documentos.map((path, fotoIndex) => {
                                const viewUrl = resolveFacturaHref(path);
                                const etiqueta =
                                  documentos.length === 1
                                    ? "Ver documento"
                                    : `Ver foto ${fotoIndex + 1}`;
                                return viewUrl ? (
                                  <a
                                    key={path}
                                    href={viewUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-sm font-medium text-teal-700 hover:text-teal-900 underline"
                                  >
                                    {etiqueta}
                                  </a>
                                ) : (
                                  <span key={path} className="text-xs text-gray-500">
                                    {etiqueta} sin URL
                                  </span>
                                );
                              })
                            ) : (
                              <span className="text-xs text-gray-400">
                                Sin documento adjunto
                              </span>
                            )}
                            {canCargarEntrega && !estaAnulada && !confirmandoAnular && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={anularEntregaSaving}
                                onClick={() => {
                                  setAnularEntregaError(null);
                                  setAnularEntregaObservacion("");
                                  setAnularEntregaIndex(idx);
                                }}
                                className="border-red-400 text-red-700 hover:bg-red-50"
                              >
                                Anular entrega
                              </Button>
                            )}
                          </div>
                        </div>

                        {confirmandoAnular && !estaAnulada && (
                          <div className="px-4 py-3 bg-red-50 border-t border-red-100 text-sm">
                            <p className="text-red-800 mb-3">
                              ¿Anular esta entrega? Las cantidades volverán a pendientes
                              en la orden. El registro se conserva marcado como anulado.
                            </p>
                            <div className="mb-3">
                              <Label
                                htmlFor={`anular-obs-${idx}`}
                                className="text-sm font-medium text-red-900"
                              >
                                Observación de anulación *
                              </Label>
                              <textarea
                                id={`anular-obs-${idx}`}
                                value={anularEntregaObservacion}
                                onChange={(e) => {
                                  setAnularEntregaObservacion(e.target.value);
                                  if (anularEntregaError) setAnularEntregaError(null);
                                }}
                                rows={3}
                                placeholder="Indique el motivo de la anulación (obligatorio)"
                                className="mt-1 w-full rounded-md border border-red-200 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                                disabled={anularEntregaSaving}
                              />
                            </div>
                            <div className="flex flex-wrap gap-2 justify-end">
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={anularEntregaSaving}
                                onClick={() => {
                                  setAnularEntregaIndex(null);
                                  setAnularEntregaObservacion("");
                                  setAnularEntregaError(null);
                                }}
                              >
                                Cancelar
                              </Button>
                              <Button
                                size="sm"
                                disabled={
                                  anularEntregaSaving ||
                                  !anularEntregaObservacion.trim()
                                }
                                onClick={() => void handleAnularEntrega(idx)}
                                className="bg-red-600 hover:bg-red-700 text-white"
                              >
                                {anularEntregaSaving
                                  ? "Anulando..."
                                  : "Confirmar anulación"}
                              </Button>
                            </div>
                          </div>
                        )}

                        {estaAnulada && reg.observacion_anulacion && (
                          <div className="px-4 py-2 bg-gray-50 border-t border-gray-200 text-sm">
                            <p className="text-xs font-semibold text-gray-600 mb-0.5">
                              Observación de anulación
                            </p>
                            <p className="text-gray-800 whitespace-pre-wrap">
                              {reg.observacion_anulacion}
                            </p>
                          </div>
                        )}

                        <div className="px-4 py-2">
                          {reg.items.length === 0 ? (
                            <p className="text-sm text-gray-500 py-2">
                              Sin cantidades registradas.
                            </p>
                          ) : (
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="text-left text-gray-500 border-b">
                                  <th className="py-1.5 font-medium">Artículo</th>
                                  <th className="py-1.5 font-medium text-right w-28">
                                    Cant. entregada
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {reg.items.map((item, itemIdx) => (
                                  <tr
                                    key={`${item.articulo_id}-${itemIdx}`}
                                    className="border-b border-gray-100 last:border-0"
                                  >
                                    <td
                                      className={`py-1.5 ${
                                        estaAnulada
                                          ? "text-gray-500 line-through"
                                          : "text-gray-800"
                                      }`}
                                    >
                                      {(() => {
                                        const art = articuloPorId.get(
                                          normalizeArticuloId(item.articulo_id)
                                        );
                                        return (
                                          <>
                                            <p>{art?.articulo_nombre || item.articulo_id}</p>
                                            <p className="text-xs text-gray-500">
                                              Cod. Int.: {art?.codint?.trim() || "-"} · Cód. proveedor: {art?.codprovsug?.trim() || "-"}
                                            </p>
                                          </>
                                        );
                                      })()}
                                    </td>
                                    <td
                                      className={`py-1.5 text-right font-medium ${
                                        estaAnulada
                                          ? "text-gray-500 line-through"
                                          : ""
                                      }`}
                                    >
                                      {item.cantidad_entregada.toLocaleString("es-AR")}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal Cargar devolución */}
      {showDevolucionModal && orden && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-3xl mx-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold mb-4">↩️ Cargar devolución al proveedor</h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <div>
                <Label htmlFor="devolucion-fc">Factura</Label>
                <Input
                  id="devolucion-fc"
                  type="number"
                  value={devolucionForm.fc}
                  onChange={(e) =>
                    setDevolucionForm((prev) => ({ ...prev, fc: e.target.value }))
                  }
                  placeholder="Nº factura"
                  min="0"
                />
              </div>
              <div>
                <Label htmlFor="devolucion-rt">Remito</Label>
                <Input
                  id="devolucion-rt"
                  type="number"
                  value={devolucionForm.rt}
                  onChange={(e) =>
                    setDevolucionForm((prev) => ({ ...prev, rt: e.target.value }))
                  }
                  placeholder="Nº remito"
                  min="0"
                />
              </div>
              <div>
                <Label htmlFor="devolucion-fecha">Fecha de devolución *</Label>
                <Input
                  id="devolucion-fecha"
                  type="date"
                  value={devolucionForm.fecha_devolucion}
                  onChange={(e) =>
                    setDevolucionForm((prev) => ({
                      ...prev,
                      fecha_devolucion: e.target.value,
                    }))
                  }
                />
              </div>
            </div>
            <p className="text-xs text-gray-500 -mt-2 mb-4">
              Debe indicar al menos factura o remito. Las cantidades devueltas vuelven a pendientes.
            </p>

            <div className="mb-4">
              <Label htmlFor="devolucion-archivo">Documento adjunto (PDF, JPG, PNG) *</Label>
              <Input
                id="devolucion-archivo"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setDevolucionFile(file);
                  setDevolucionError(null);
                }}
                className="mt-1"
              />
              {devolucionFile && (
                <p className="text-sm text-gray-600 mt-1">
                  Archivo: {devolucionFile.name}
                </p>
              )}
            </div>

            {(() => {
              const prevDevs = normalizeDevolucionesToRegistros(orden.devoluciones);
              if (prevDevs.length === 0) return null;
              return (
                <div className="border rounded-lg overflow-hidden mb-4 bg-amber-50/50">
                  <div className="bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">
                    Devoluciones ya cargadas ({prevDevs.length}) — se conservan al guardar
                  </div>
                  <ul className="divide-y max-h-36 overflow-y-auto text-sm">
                    {prevDevs.map((reg, idx) => {
                      const totalCant = reg.items.reduce(
                        (sum, item) => sum + item.cantidad_devuelta,
                        0
                      );
                      return (
                        <li
                          key={`${reg.fact_path}-${idx}`}
                          className={`px-3 py-2 ${
                            reg.anulado ? "text-gray-400 line-through" : "text-gray-700"
                          }`}
                        >
                          <span className="font-medium">#{idx + 1}</span>
                          {reg.anulado && (
                            <span className="ml-1 no-underline inline-flex text-xs font-semibold text-red-600">
                              (anulada)
                            </span>
                          )}
                          {reg.fc != null && <> · FC {reg.fc}</>}
                          {reg.rt != null && <> · RT {reg.rt}</>}
                          {reg.fecha_devolucion && <> · {reg.fecha_devolucion}</>}
                          <> · {reg.items.length} art. · cant. {totalCant}</>
                          {reg.fact_path ? (
                            <span className="text-xs text-gray-500 block truncate no-underline">
                              Doc: {reg.fact_path}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })()}

            <div className="border rounded-lg overflow-hidden mb-4">
              <div className="bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700">
                Artículos de la orden — cantidad a devolver (vuelve a pendiente)
              </div>
              <div className="divide-y max-h-64 overflow-y-auto">
                {(orden.articulos || []).map((art, index) => {
                  const entrega = getEntregaForArticulo(
                    orden.entregas,
                    index,
                    art,
                    orden.devoluciones
                  );
                  const maxDevolver = entrega.entregadas ?? 0;
                  return (
                    <div
                      key={art.articulo_id || index}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-3 py-2 text-sm"
                    >
                      <div className="md:col-span-6">
                        <p className="font-medium text-gray-900">{art.articulo_nombre}</p>
                        <p className="text-xs text-gray-500">
                          Pedido: {art.cantidad} · Entregadas netas:{" "}
                          {formatCantidadEntrega(entrega.entregadas)} · Pendientes:{" "}
                          {formatCantidadEntrega(entrega.pendientes)}
                        </p>
                      </div>
                      <div className="md:col-span-3">
                        <Label className="text-xs text-gray-500">Cant. a devolver</Label>
                        <Input
                          type="number"
                          min="0"
                          max={maxDevolver}
                          step="1"
                          value={devolucionCantidades[art.articulo_id] ?? ""}
                          onChange={(e) =>
                            setDevolucionCantidades((prev) => ({
                              ...prev,
                              [art.articulo_id]: e.target.value,
                            }))
                          }
                          placeholder="0"
                          className="h-9"
                          disabled={maxDevolver <= 0}
                        />
                      </div>
                      <div className="md:col-span-3 text-xs text-gray-500">
                        Máx. a devolver: {maxDevolver}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {devolucionError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                {devolucionError}
              </div>
            )}

            <div className="flex justify-end gap-3">
              <Button
                onClick={handleCloseDevolucionModal}
                variant="outline"
                disabled={devolucionSaving}
              >
                Cancelar
              </Button>
              <Button
                onClick={handleGuardarDevolucion}
                disabled={devolucionSaving}
                className="bg-orange-600 hover:bg-orange-700"
              >
                {devolucionSaving ? "Guardando..." : "Guardar devolución"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ver devoluciones */}
      {showVerDevolucionesModal && orden && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-3xl mx-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 mb-4">
              <h3 className="text-lg font-semibold">👁️ Devoluciones cargadas</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowVerDevolucionesModal(false);
                  setAnularDevolucionIndex(null);
                  setAnularDevolucionObservacion("");
                  setAnularDevolucionError(null);
                }}
              >
                Cerrar
              </Button>
            </div>

            {verDevolucionesLoading && (
              <p className="text-sm text-gray-500 mb-3">Cargando documentos...</p>
            )}

            {anularDevolucionError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                {anularDevolucionError}
              </div>
            )}

            {(() => {
              const registros = normalizeDevolucionesToRegistros(orden.devoluciones);
              const nombrePorId = new Map(
                (orden.articulos || []).map((art) => [
                  normalizeArticuloId(art.articulo_id),
                  art.articulo_nombre,
                ])
              );

              if (registros.length === 0) {
                return (
                  <div className="text-center py-10 text-gray-500">
                    No hay devoluciones cargadas en esta orden.
                  </div>
                );
              }

              return (
                <div className="space-y-4">
                  {registros.map((reg, idx) => {
                    const viewUrl = resolveFacturaHref(reg.fact_path);
                    const totalCant = reg.items.reduce(
                      (sum, item) => sum + item.cantidad_devuelta,
                      0
                    );
                    const estaAnulada = reg.anulado === true;
                    const confirmandoAnular = anularDevolucionIndex === idx;
                    return (
                      <div
                        key={`${reg.fact_path || "sin-doc"}-${idx}`}
                        className={`border rounded-lg overflow-hidden ${
                          estaAnulada
                            ? "border-gray-300 opacity-80"
                            : "border-amber-200"
                        }`}
                      >
                        <div
                          className={`px-4 py-3 flex flex-wrap items-center justify-between gap-2 ${
                            estaAnulada ? "bg-gray-100" : "bg-amber-50"
                          }`}
                        >
                          <div className="text-sm text-gray-800">
                            <span className="font-semibold">Devolución #{idx + 1}</span>
                            {estaAnulada && (
                              <span className="ml-2 inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold bg-red-100 text-red-700">
                                Anulada
                              </span>
                            )}
                            {reg.fc != null && (
                              <span className="ml-2">FC: {reg.fc}</span>
                            )}
                            {reg.rt != null && (
                              <span className="ml-2">RT: {reg.rt}</span>
                            )}
                            {reg.fecha_devolucion && (
                              <span className="ml-2">
                                Fecha: {formatDateLocal(reg.fecha_devolucion)}
                              </span>
                            )}
                            {estaAnulada && reg.fecha_anulacion && (
                              <span className="ml-2 text-red-600">
                                Anulada: {formatDateLocal(reg.fecha_anulacion)}
                              </span>
                            )}
                            <span className="ml-2 text-gray-500">
                              · {reg.items.length} art. · cant. {totalCant}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {viewUrl ? (
                              <a
                                href={viewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sm font-medium text-amber-700 hover:text-amber-900 underline"
                              >
                                Ver documento
                              </a>
                            ) : reg.fact_path ? (
                              <span className="text-xs text-gray-500">
                                Documento sin URL
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400">
                                Sin documento adjunto
                              </span>
                            )}
                            {canCargarEntrega && !estaAnulada && !confirmandoAnular && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={anularDevolucionSaving}
                                onClick={() => {
                                  setAnularDevolucionError(null);
                                  setAnularDevolucionObservacion("");
                                  setAnularDevolucionIndex(idx);
                                }}
                                className="border-red-400 text-red-700 hover:bg-red-50"
                              >
                                Anular devolución
                              </Button>
                            )}
                          </div>
                        </div>

                        {confirmandoAnular && !estaAnulada && (
                          <div className="px-4 py-3 bg-red-50 border-t border-red-100 text-sm">
                            <p className="text-red-800 mb-3">
                              ¿Anular esta devolución? Las cantidades dejarán de restarse
                              de las entregadas (vuelven a entregadas netas). El registro
                              se conserva marcado como anulado.
                            </p>
                            <div className="mb-3">
                              <Label
                                htmlFor={`anular-dev-obs-${idx}`}
                                className="text-sm font-medium text-red-900"
                              >
                                Observación de anulación *
                              </Label>
                              <textarea
                                id={`anular-dev-obs-${idx}`}
                                value={anularDevolucionObservacion}
                                onChange={(e) => {
                                  setAnularDevolucionObservacion(e.target.value);
                                  if (anularDevolucionError) setAnularDevolucionError(null);
                                }}
                                rows={3}
                                placeholder="Indique el motivo de la anulación (obligatorio)"
                                className="mt-1 w-full rounded-md border border-red-200 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                                disabled={anularDevolucionSaving}
                              />
                            </div>
                            <div className="flex flex-wrap gap-2 justify-end">
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={anularDevolucionSaving}
                                onClick={() => {
                                  setAnularDevolucionIndex(null);
                                  setAnularDevolucionObservacion("");
                                  setAnularDevolucionError(null);
                                }}
                              >
                                Cancelar
                              </Button>
                              <Button
                                size="sm"
                                disabled={
                                  anularDevolucionSaving ||
                                  !anularDevolucionObservacion.trim()
                                }
                                onClick={() => void handleAnularDevolucion(idx)}
                                className="bg-red-600 hover:bg-red-700 text-white"
                              >
                                {anularDevolucionSaving
                                  ? "Anulando..."
                                  : "Confirmar anulación"}
                              </Button>
                            </div>
                          </div>
                        )}

                        {estaAnulada && reg.observacion_anulacion && (
                          <div className="px-4 py-2 bg-gray-50 border-t border-gray-200 text-sm">
                            <p className="text-xs font-semibold text-gray-600 mb-0.5">
                              Observación de anulación
                            </p>
                            <p className="text-gray-800 whitespace-pre-wrap">
                              {reg.observacion_anulacion}
                            </p>
                          </div>
                        )}

                        <div className="px-4 py-2">
                          {reg.items.length === 0 ? (
                            <p className="text-sm text-gray-500 py-2">
                              Sin cantidades registradas.
                            </p>
                          ) : (
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="text-left text-gray-500 border-b">
                                  <th className="py-1.5 font-medium">Artículo</th>
                                  <th className="py-1.5 font-medium text-right w-28">
                                    Cant. devuelta
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {reg.items.map((item, itemIdx) => (
                                  <tr
                                    key={`${item.articulo_id}-${itemIdx}`}
                                    className="border-b border-gray-100 last:border-0"
                                  >
                                    <td
                                      className={`py-1.5 ${
                                        estaAnulada
                                          ? "text-gray-500 line-through"
                                          : "text-gray-800"
                                      }`}
                                    >
                                      {nombrePorId.get(
                                        normalizeArticuloId(item.articulo_id)
                                      ) || item.articulo_id}
                                    </td>
                                    <td
                                      className={`py-1.5 text-right font-medium ${
                                        estaAnulada
                                          ? "text-gray-500 line-through"
                                          : ""
                                      }`}
                                    >
                                      {item.cantidad_devuelta.toLocaleString("es-AR")}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </>
  );
}
