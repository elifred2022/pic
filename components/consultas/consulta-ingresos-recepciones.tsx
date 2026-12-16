"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, PackageCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { VerMasLista } from "@/components/lists/ver-mas-lista";
import { PEDIDOS_VISIBLES_INICIAL } from "@/lib/lista-pedidos";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  parseTipoCambio,
  DIVISA_LABELS,
  etiquetaSector,
  type FiltroDivisaIndicador,
} from "@/lib/indicadores-compras";
import {
  acortarCodCta,
  COD_CTAS_CONSULTA,
  filtrarOrdenesConsultaPorCodCta,
  SECTORES_CONSULTA,
  type OrdenCompraConsulta,
} from "@/lib/consultas-articulos-comprados";
import {
  convertirIngresosRecepcionesAArs,
  filtrarIngresosPorDivisa,
  filtrarIngresosPorFechaRecepcion,
  filtrarIngresosPorProveedor,
  filtrarIngresosPorSector,
  ordenarIngresosPorFechaRecepcion,
  resumirIngresosRecepciones,
  type IngresoRecepcionResumen,
} from "@/lib/consultas-ingresos-recepciones";
import {
  formatFacturasRecepcion,
  formatRemitosRecepcion,
} from "@/lib/ordenes-compra-entregas";
import {
  mapearSectoresPedidos,
  recopilarIdsPedidosDesdeOrdenes,
  type PedidoSectorConsulta,
} from "@/lib/consultas-sector-pedido";
import { getComparativaPedidoUrl, getVerOrdenCompraUrl } from "@/lib/pic-links";

function formatCantidad(value: number): string {
  return new Intl.NumberFormat("es-AR", {
    maximumFractionDigits: 2,
  }).format(value);
}

function formatImporte(value: number): string {
  return new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

async function fetchPedidosPorIds(
  supabase: ReturnType<typeof createClient>,
  tabla: "pic" | "pedidos_productivos",
  ids: string[]
): Promise<PedidoSectorConsulta[]> {
  if (ids.length === 0) return [];

  const pageSize = 500;
  const all: PedidoSectorConsulta[] = [];

  for (let i = 0; i < ids.length; i += pageSize) {
    const chunk = ids.slice(i, i + pageSize);
    const { data, error } = await supabase
      .from(tabla)
      .select("id, sector")
      .in("id", chunk);

    if (error) throw error;
    all.push(...((data as PedidoSectorConsulta[]) || []));
  }

  return all;
}

function ocultarPreciosOrden(orden: OrdenCompraConsulta): OrdenCompraConsulta {
  const articulos = Array.isArray(orden.articulos)
    ? orden.articulos.map((item) => ({
        ...item,
        precio_unitario: null,
        descuento: null,
        costunitcdesc: null,
        total: null,
        divisa: null,
      }))
    : orden.articulos;

  return {
    ...orden,
    total: null,
    importe_competencia: null,
    divisa: null,
    articulos,
  };
}

export function ConsultaIngresosRecepciones({
  mostrarPrecios = true,
}: {
  mostrarPrecios?: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [ordenes, setOrdenes] = useState<OrdenCompraConsulta[]>([]);
  const [sectorPorPedido, setSectorPorPedido] = useState<Record<string, string>>(
    {}
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [filtroDivisa, setFiltroDivisa] = useState<FiltroDivisaIndicador>("todas");
  const [filtroSector, setFiltroSector] = useState("todos");
  const [filtroProveedor, setFiltroProveedor] = useState("todos");
  const [filtroCodCta, setFiltroCodCta] = useState("todos");
  const [totalizarEnArs, setTotalizarEnArs] = useState(false);
  const [tcUsd, setTcUsd] = useState("");
  const [tcEur, setTcEur] = useState("");
  const [exportando, setExportando] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [filasVisibles, setFilasVisibles] = useState(PEDIDOS_VISIBLES_INICIAL);

  const fetchData = useCallback(async (vigente: () => boolean) => {
    const all: OrdenCompraConsulta[] = [];
    let sectorMap: Record<string, string> = {};
    const vistosProd = new Set<string>();
    const vistosGen = new Set<string>();

    try {
      setLoading(true);
      setCargandoMas(true);
      setError(null);

      const pageSize = 1000;
      let from = 0;

      while (true) {
        const { data, error: fetchError } = await supabase
          .from("ordenes_compra")
          .select(
            "id, noc, fecha, fecha_entrega, estado, total, importe_competencia, divisa, cod_cta, proveedor, articulos, entregas, rt, fc, fact_path"
          )
          .order("fecha", { ascending: false })
          .range(from, from + pageSize - 1);

        if (!vigente()) return;
        if (fetchError) throw fetchError;

        const batch = ((data as OrdenCompraConsulta[]) || []).map((orden) =>
          mostrarPrecios ? orden : ocultarPreciosOrden(orden)
        );
        all.push(...batch);

        const { productivoIds, generalIds } = recopilarIdsPedidosDesdeOrdenes(batch);
        const nuevosProd = productivoIds.filter((id) => !vistosProd.has(id));
        const nuevosGen = generalIds.filter((id) => !vistosGen.has(id));
        nuevosProd.forEach((id) => vistosProd.add(id));
        nuevosGen.forEach((id) => vistosGen.add(id));

        const [productivos, generales] = await Promise.all([
          fetchPedidosPorIds(supabase, "pedidos_productivos", nuevosProd),
          fetchPedidosPorIds(supabase, "pic", nuevosGen),
        ]);
        if (!vigente()) return;

        sectorMap = {
          ...sectorMap,
          ...mapearSectoresPedidos(productivos, generales),
        };
        setOrdenes([...all]);
        setSectorPorPedido(sectorMap);
        setLoading(false);

        if (batch.length < pageSize) break;
        from += pageSize;
      }
    } catch (err) {
      if (!vigente()) return;
      console.error("Error cargando ingresos y recepciones:", err);
      if (all.length === 0) {
        setError("No se pudieron cargar los ingresos y recepciones.");
        setOrdenes([]);
        setSectorPorPedido({});
      }
    } finally {
      if (vigente()) {
        setLoading(false);
        setCargandoMas(false);
      }
    }
  }, [supabase, mostrarPrecios]);

  useEffect(() => {
    let cancelled = false;
    void fetchData(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchData]);

  useEffect(() => {
    setFilasVisibles(PEDIDOS_VISIBLES_INICIAL);
  }, [
    busqueda,
    fechaDesde,
    fechaHasta,
    filtroDivisa,
    filtroSector,
    filtroProveedor,
    filtroCodCta,
  ]);

  const tipoCambioUsd = useMemo(() => parseTipoCambio(tcUsd), [tcUsd]);
  const tipoCambioEur = useMemo(() => parseTipoCambio(tcEur), [tcEur]);
  const aplicarArs = mostrarPrecios && totalizarEnArs;
  const tiposCambioValidos =
    aplicarArs && tipoCambioUsd !== null && tipoCambioEur !== null;

  const ingresosFiltrados = useMemo(() => {
    const porCuenta = filtrarOrdenesConsultaPorCodCta(ordenes, filtroCodCta);
    return filtrarIngresosPorFechaRecepcion(
      filtrarIngresosPorSector(
        filtrarIngresosPorDivisa(
          resumirIngresosRecepciones(porCuenta, sectorPorPedido),
          aplicarArs || !mostrarPrecios ? "todas" : filtroDivisa
        ),
        filtroSector
      ),
      fechaDesde,
      fechaHasta
    );
  }, [
    ordenes,
    sectorPorPedido,
    fechaDesde,
    fechaHasta,
    filtroSector,
    filtroCodCta,
    filtroDivisa,
    mostrarPrecios,
    aplicarArs,
  ]);

  const proveedores = useMemo(() => {
    const nombres = new Set<string>();
    let haySinProveedor = false;
    for (const row of ingresosFiltrados) {
      if (row.proveedor) nombres.add(row.proveedor);
      else haySinProveedor = true;
    }
    if (
      filtroProveedor !== "todos" &&
      filtroProveedor !== "__sin__" &&
      !nombres.has(filtroProveedor)
    ) {
      nombres.add(filtroProveedor);
    }

    return {
      nombres: [...nombres].sort((a, b) =>
        a.localeCompare(b, "es", { sensitivity: "base" })
      ),
      haySinProveedor,
    };
  }, [ingresosFiltrados, filtroProveedor]);

  const rows = useMemo(() => {
    const porProveedor = filtrarIngresosPorProveedor(
      ingresosFiltrados,
      filtroProveedor
    );

    if (!tiposCambioValidos || tipoCambioUsd === null || tipoCambioEur === null) {
      return porProveedor;
    }

    return convertirIngresosRecepcionesAArs(porProveedor, {
      usd: tipoCambioUsd,
      eur: tipoCambioEur,
    });
  }, [ingresosFiltrados, filtroProveedor, tiposCambioValidos, tipoCambioUsd, tipoCambioEur]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const coincidencias = !q
      ? rows
      : rows.filter(
          (row) =>
            row.articulo.toLowerCase().includes(q) ||
            row.codint.toLowerCase().includes(q) ||
            row.proveedor.toLowerCase().includes(q) ||
            (mostrarPrecios && row.divisa.toLowerCase().includes(q)) ||
            formatRemitosRecepcion(row.remitos).toLowerCase().includes(q) ||
            formatFacturasRecepcion(row.facturas).toLowerCase().includes(q) ||
            row.pic.toLowerCase().includes(q) ||
            row.noc.toLowerCase().includes(q)
        );
    return ordenarIngresosPorFechaRecepcion(coincidencias);
  }, [rows, busqueda, mostrarPrecios]);

  const totales = useMemo(() => {
    const lineas = new Map<
      string,
      { comprada: number; pendiente: number }
    >();
    const acc = {
      comprada: 0,
      entregada: 0,
      pendiente: 0,
      total: 0,
      costoUnitarioPonderado: 0,
      descuentoPonderado: 0,
    };

    for (const row of filtrados) {
      acc.entregada += row.cantidadEntregada;
      acc.total += row.total;
      acc.costoUnitarioPonderado += row.costoUnitario * row.cantidadEntregada;
      acc.descuentoPonderado += row.descuento * row.cantidadEntregada;
      if (!lineas.has(row.lineaKey)) {
        lineas.set(row.lineaKey, {
          comprada: row.cantidadComprada,
          pendiente: row.cantidadPendiente,
        });
      }
    }

    for (const linea of lineas.values()) {
      acc.comprada += linea.comprada;
      acc.pendiente += linea.pendiente;
    }

    return acc;
  }, [filtrados]);

  const costoUnitarioPromedio =
    totales.entregada > 0
      ? totales.costoUnitarioPonderado / totales.entregada
      : 0;
  const descuentoPromedio =
    totales.entregada > 0 ? totales.descuentoPonderado / totales.entregada : 0;
  const precioConDescuentoPromedio =
    totales.entregada > 0 ? totales.total / totales.entregada : 0;

  const mostrarTabla = !aplicarArs || tiposCambioValidos;

  const descargarExcel = useCallback(async () => {
    if (filtrados.length === 0) return;

    try {
      setExportando(true);
      const XLSX = await import("xlsx");

      const headers = mostrarPrecios
        ? ([
            "articulo",
            "codint",
            "proveedor",
            "cant_comprada",
            "cant_entregada",
            "cant_pendiente",
            "costo_unitario",
            "descuento",
            "costo_unitario_con_descuento",
            "total",
            "divisa",
            "fecha_recepcion",
            "remito",
            "factura",
            "pic",
            "oc",
          ] as const)
        : ([
            "articulo",
            "codint",
            "proveedor",
            "cant_comprada",
            "cant_entregada",
            "cant_pendiente",
            "fecha_recepcion",
            "remito",
            "factura",
            "pic",
            "oc",
          ] as const);

      const headerLabels = mostrarPrecios
        ? [
            "Artículo",
            "Código",
            "Proveedor",
            "Cant. comprada",
            "Cant. entregada",
            "Cant. pendiente",
            "Costo unitario",
            "Descuento %",
            "Costo unitario con descuento",
            "Total",
            "Divisa",
            "Fecha de recepción",
            "Remito",
            "Factura",
            "PIC",
            "OC",
          ]
        : [
            "Artículo",
            "Código",
            "Proveedor",
            "Cant. comprada",
            "Cant. entregada",
            "Cant. pendiente",
            "Fecha de recepción",
            "Remito",
            "Factura",
            "PIC",
            "OC",
          ];

      const sheetRows = filtrados.map((row) => {
        const base = {
          articulo: row.articulo,
          codint: row.codint || "",
          proveedor: row.proveedor,
          cant_comprada: row.cantidadComprada,
          cant_entregada: row.cantidadEntregada,
          cant_pendiente: row.cantidadPendiente,
          fecha_recepcion: row.fechaRecepcion === "—" ? "" : row.fechaRecepcion,
          remito: formatRemitosRecepcion(row.remitos),
          factura: formatFacturasRecepcion(row.facturas),
          pic: row.pic === "—" ? "" : row.pic,
          oc: row.noc,
        };
        if (!mostrarPrecios) return base;
        return {
          ...base,
          costo_unitario: row.costoUnitario,
          descuento: row.descuento,
          costo_unitario_con_descuento: row.precioConDescuento,
          total: row.total,
          divisa: row.divisa,
        };
      });

      const ws = XLSX.utils.json_to_sheet(sheetRows, { header: [...headers] });
      XLSX.utils.sheet_add_aoa(ws, [headerLabels], { origin: "A1" });
      XLSX.utils.sheet_add_json(ws, sheetRows, {
        header: [...headers],
        skipHeader: true,
        origin: "A2",
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Ingresos y recepciones");
      XLSX.writeFile(
        wb,
        `ingresos-recepciones-${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } catch (err) {
      console.error("Error al exportar Excel:", err);
    } finally {
      setExportando(false);
    }
  }, [filtrados, mostrarPrecios]);

  return (
    <section className="border-t border-gray-200">
      <div className="bg-slate-50 px-3 py-3 sm:px-4 border-b border-gray-200">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-600 text-white">
              <PackageCheck className="h-4 w-4" strokeWidth={2} aria-hidden />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-800">
                Ingresos y recepciones
              </h2>
              <p className="text-xs text-slate-500">
                {mostrarPrecios
                  ? "Cada fila es un ingreso. El total es la cantidad recibida por el costo con descuento."
                  : "Cada fila es un ingreso, con cantidades, remito y factura."}
              </p>
            </div>
          </div>
          <Input
            type="search"
            placeholder="Buscar artículo, código, proveedor, remito, factura, PIC u OC..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="h-8 sm:max-w-xs bg-white text-xs"
          />
        </div>
      </div>

      <div className="p-3 sm:p-4 space-y-3">
        <div className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm space-y-3">
          <h3 className="text-xs font-semibold text-gray-800">Filtros</h3>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ingresos-fecha-desde" className="text-xs text-gray-600">
                Recepción desde
              </Label>
              <Input
                id="ingresos-fecha-desde"
                type="date"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                className="h-8 w-[10.5rem] min-w-[10.5rem] border-gray-300 bg-white text-xs text-gray-900"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ingresos-fecha-hasta" className="text-xs text-gray-600">
                Recepción hasta
              </Label>
              <Input
                id="ingresos-fecha-hasta"
                type="date"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
                className="h-8 w-[10.5rem] min-w-[10.5rem] border-gray-300 bg-white text-xs text-gray-900"
              />
            </div>
            {(fechaDesde || fechaHasta) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setFechaDesde("");
                  setFechaHasta("");
                }}
                className="h-8 border-gray-300 text-xs"
              >
                Limpiar fechas
              </Button>
            )}
            {mostrarPrecios && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ingresos-filtro-divisa" className="text-xs text-gray-600">
                  Divisa
                </Label>
                <select
                  id="ingresos-filtro-divisa"
                  value={filtroDivisa}
                  onChange={(e) =>
                    setFiltroDivisa(e.target.value as FiltroDivisaIndicador)
                  }
                  disabled={totalizarEnArs}
                  className="h-8 w-[10.5rem] min-w-[10.5rem] rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-900 shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="todas">Todas las divisas</option>
                  <option value="USD">{DIVISA_LABELS.USD}</option>
                  <option value="EUR">{DIVISA_LABELS.EUR}</option>
                  <option value="ARS">{DIVISA_LABELS.ARS}</option>
                </select>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ingresos-filtro-sector" className="text-xs text-gray-600">
                Sector
              </Label>
              <select
                id="ingresos-filtro-sector"
                value={filtroSector}
                onChange={(e) => setFiltroSector(e.target.value)}
                className="h-8 w-[12rem] min-w-[12rem] rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-900 shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="todos">Todos los sectores</option>
                {SECTORES_CONSULTA.map((sector) => (
                  <option key={sector} value={sector}>
                    {etiquetaSector(sector)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ingresos-filtro-proveedor" className="text-xs text-gray-600">
                Proveedor
              </Label>
              <select
                id="ingresos-filtro-proveedor"
                value={filtroProveedor}
                onChange={(e) => setFiltroProveedor(e.target.value)}
                title={filtroProveedor !== "todos" ? filtroProveedor : undefined}
                className="h-8 w-[14rem] min-w-[14rem] max-w-full rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-900 shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="todos">Todos los proveedores</option>
                {proveedores.nombres.map((nombre) => (
                  <option key={nombre} value={nombre} title={nombre}>
                    {nombre}
                  </option>
                ))}
                {proveedores.haySinProveedor && (
                  <option value="__sin__">Sin proveedor</option>
                )}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ingresos-filtro-cod-cta" className="text-xs text-gray-600">
                Cód. cuenta
              </Label>
              <select
                id="ingresos-filtro-cod-cta"
                value={filtroCodCta}
                onChange={(e) => setFiltroCodCta(e.target.value)}
                title={filtroCodCta !== "todos" ? filtroCodCta : undefined}
                className="h-8 w-[12rem] min-w-[12rem] max-w-full rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-900 shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="todos">Todos los códigos</option>
                {COD_CTAS_CONSULTA.map((codCta) => (
                  <option key={codCta} value={codCta} title={codCta}>
                    {acortarCodCta(codCta)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {mostrarPrecios && (
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
            <div className="flex items-start gap-2.5">
              <Checkbox
                id="ingresos-totalizar-ars"
                checked={totalizarEnArs}
                onCheckedChange={(checked) => setTotalizarEnArs(checked === true)}
              />
              <div className="space-y-0.5">
                <Label
                  htmlFor="ingresos-totalizar-ars"
                  className="cursor-pointer text-xs font-medium text-gray-800"
                >
                  Totalizar en moneda local (ARS)
                </Label>
                <p className="text-[11px] text-gray-500 leading-snug">
                  Convierte USD y EUR al tipo de cambio del día y muestra costo
                  unitario y total en pesos.
                </p>
              </div>
            </div>

            {totalizarEnArs && (
              <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-gray-200 pt-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ingresos-tc-usd" className="text-xs text-gray-600">
                    TC del día USD → ARS
                  </Label>
                  <Input
                    id="ingresos-tc-usd"
                    type="text"
                    inputMode="decimal"
                    placeholder="Ej: 1050,50"
                    value={tcUsd}
                    onChange={(e) => setTcUsd(e.target.value)}
                    className="h-8 w-40 bg-white text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ingresos-tc-eur" className="text-xs text-gray-600">
                    TC del día EUR → ARS
                  </Label>
                  <Input
                    id="ingresos-tc-eur"
                    type="text"
                    inputMode="decimal"
                    placeholder="Ej: 1150,00"
                    value={tcEur}
                    onChange={(e) => setTcEur(e.target.value)}
                    className="h-8 w-40 bg-white text-xs"
                  />
                </div>
              </div>
            )}
          </div>
          )}

          {mostrarPrecios && totalizarEnArs && tiposCambioValidos && (
            <p className="text-xs text-gray-500">
              Conversión aplicada: 1 USD ={" "}
              {tipoCambioUsd!.toLocaleString("es-AR")} ARS, 1 EUR ={" "}
              {tipoCambioEur!.toLocaleString("es-AR")} ARS.
            </p>
          )}

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              onClick={descargarExcel}
              disabled={
                exportando ||
                loading ||
                cargandoMas ||
                !mostrarTabla ||
                filtrados.length === 0
              }
              className="h-8 bg-green-600 text-xs hover:bg-green-700"
            >
              <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              {exportando ? "Exportando..." : "Descargar Excel"}
            </Button>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 py-6 text-center">Cargando…</p>
        ) : error ? (
          <p className="text-xs text-red-600 py-6 text-center">{error}</p>
        ) : mostrarPrecios && totalizarEnArs && !tiposCambioValidos ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Ingresá el tipo de cambio del día en USD y EUR para ver los valores
            en ARS.
          </p>
        ) : filtrados.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No hay ingresos para mostrar.
          </p>
        ) : (
          mostrarTabla && (
            <div>
            {cargandoMas && (
              <p className="px-1 pb-2 text-xs text-slate-500">Cargando el resto…</p>
            )}
            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="w-full table-auto text-[11px] leading-snug sm:text-xs">
                <thead className="bg-slate-100 text-left text-slate-700">
                  <tr>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Artículo</th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Código</th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Proveedor</th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold text-right">
                      Cant. comprada
                    </th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold text-right">
                      Cant. entregada
                    </th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold text-right">
                      Cant. pendiente
                    </th>
                    {mostrarPrecios && (
                      <>
                        <th className="whitespace-nowrap px-2 py-1.5 font-semibold text-right">
                          Costo unit.
                        </th>
                        <th className="whitespace-nowrap px-2 py-1.5 font-semibold text-right">
                          Desc. %
                        </th>
                        <th className="whitespace-nowrap px-2 py-1.5 font-semibold text-right">
                          Costo unit. c/ desc.
                        </th>
                        <th className="whitespace-nowrap px-2 py-1.5 font-semibold text-right">
                          Total
                        </th>
                        <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Divisa</th>
                      </>
                    )}
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">
                      Fecha recepción
                    </th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Remito</th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">Factura</th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">PIC</th>
                    <th className="whitespace-nowrap px-2 py-1.5 font-semibold">OC</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.slice(0, filasVisibles).map((row: IngresoRecepcionResumen) => (
                    <tr
                      key={row.key}
                      className="border-t border-gray-100 hover:bg-slate-50/80"
                    >
                      <td
                        className="max-w-[14rem] truncate px-2 py-1 text-slate-800"
                        title={row.articulo}
                      >
                        {row.articulo}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-slate-500">
                        {row.codint || "—"}
                      </td>
                      <td
                        className="max-w-[12rem] truncate px-2 py-1 text-slate-700"
                        title={row.proveedor || undefined}
                      >
                        {row.proveedor || "—"}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-800">
                        {formatCantidad(row.cantidadComprada)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-emerald-700">
                        {formatCantidad(row.cantidadEntregada)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-amber-700">
                        {formatCantidad(row.cantidadPendiente)}
                      </td>
                      {mostrarPrecios && (
                        <>
                          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-800">
                            {formatImporte(row.costoUnitario)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-700">
                            {formatCantidad(row.descuento)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-800">
                            {formatImporte(row.precioConDescuento)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-800">
                            {formatImporte(row.total)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-slate-600">
                            {row.divisa}
                          </td>
                        </>
                      )}
                      <td className="whitespace-nowrap px-2 py-1 tabular-nums text-slate-600">
                        {row.fechaRecepcion}
                      </td>
                      <td
                        className="max-w-[8rem] truncate px-2 py-1 tabular-nums text-slate-600"
                        title={formatRemitosRecepcion(row.remitos) || undefined}
                      >
                        {formatRemitosRecepcion(row.remitos) || "—"}
                      </td>
                      <td
                        className="max-w-[8rem] truncate px-2 py-1 tabular-nums text-slate-600"
                        title={formatFacturasRecepcion(row.facturas) || undefined}
                      >
                        {formatFacturasRecepcion(row.facturas) || "—"}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 tabular-nums text-slate-700">
                        {(() => {
                          const picUrl = row.articuloId
                            ? getComparativaPedidoUrl(row.articuloId, {
                                ordenCompraId: row.ordenId || undefined,
                                ordenCompraNoc: row.noc || undefined,
                              })
                            : null;
                          if (picUrl && row.pic && row.pic !== "—") {
                            return (
                              <Link
                                href={picUrl}
                                className="font-medium text-blue-700 underline underline-offset-2 hover:text-blue-900"
                              >
                                {row.pic}
                              </Link>
                            );
                          }
                          return row.pic || "—";
                        })()}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 tabular-nums text-slate-700">
                        {row.ordenId && row.noc ? (
                          <Link
                            href={getVerOrdenCompraUrl(row.ordenId)}
                            className="font-medium text-teal-700 underline underline-offset-2 hover:text-teal-900"
                          >
                            {row.noc}
                          </Link>
                        ) : (
                          row.noc || "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-800">
                    <td className="px-2 py-1.5" colSpan={3}>
                      Totales ({filtrados.length} ingresos)
                      {tiposCambioValidos ? " en ARS" : ""}
                    </td>
                    <td
                      className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums"
                      title="Suma por línea de compra, sin repetir cada recepción"
                    >
                      {formatCantidad(totales.comprada)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-emerald-700">
                      {formatCantidad(totales.entregada)}
                    </td>
                    <td
                      className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-amber-700"
                      title="Suma por línea de compra, sin repetir cada recepción"
                    >
                      {formatCantidad(totales.pendiente)}
                    </td>
                    {mostrarPrecios && (
                      <>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                          {formatImporte(costoUnitarioPromedio)}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                          {formatCantidad(descuentoPromedio)}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                          {formatImporte(precioConDescuentoPromedio)}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                          {formatImporte(totales.total)}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5">
                          {tiposCambioValidos ? "ARS" : ""}
                        </td>
                      </>
                    )}
                    <td className="whitespace-nowrap px-2 py-1.5" />
                    <td className="whitespace-nowrap px-2 py-1.5" />
                    <td className="whitespace-nowrap px-2 py-1.5" />
                    <td className="whitespace-nowrap px-2 py-1.5" />
                    <td className="whitespace-nowrap px-2 py-1.5" />
                  </tr>
                </tfoot>
              </table>
            </div>
            <VerMasLista
              visibles={filasVisibles}
              total={filtrados.length}
              onMas={() => setFilasVisibles((n) => n + PEDIDOS_VISIBLES_INICIAL)}
            />
            </div>
          )
        )}
      </div>
    </section>
  );
}
