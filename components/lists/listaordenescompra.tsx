"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown } from "lucide-react";
import { parseFechaOrdenLocal, inferirDivisaOrden } from "@/lib/indicadores-compras";
import { getListaPedidosProductivosUrl } from "@/lib/pic-links";
import { ESTADO_NECESITA_AUTORIZACION_FINANZAS } from "@/lib/oc-autorizacion-finanzas";
import { useCanEditAsAdmin } from "@/hooks/use-can-edit-as-admin";
import { canViewImportesOrdenesCompra } from "@/lib/panol-access";
import {
  formatFechaExcel,
  formatRemitosRecepcion,
  getCantidadesEntregaArticulo,
  getFechasEntregaEventos,
  getRemitosRecepcionArticulo,
} from "@/lib/ordenes-compra-entregas";
import { parseFacturasFromOrden } from "@/lib/fact-compras-storage";

interface OrdenCompra {
  id: number;
  noc: number;
  fecha: string;
  cuit: string;
  proveedor: string;
  direccion: string;
  telefono: string;
  articulos: Array<{
    articulo_id: string;
    articulo_nombre: string;
    cantidad: number;
    precio_unitario: number;
    descuento: number;
    costunitcdesc: number;
    total: number;
    divisa?: string | null;
    codint?: string | null;
    articulo_db_id?: string | null;
  }>;
  estado: string;
  total: number;
  divisa?: string;
  importe_competencia?: number | null;
  ahorro?: number | null;
  observaciones?: string;
  condicion_pago?: string;
  condi_proceso?: string;
  tipo_pago?: string;
  clasificacion_compra?: string | null;
  cod_cta?: string;
  sector?: string;
  created_at?: string;
  entregas?: unknown;
  fecha_entrega?: string | null;
  fecha_prometida?: string | null;
  fc?: unknown;
  rt?: unknown;
  fact_path?: unknown;
}

const ESTADO_EXCEL_LABELS: Record<string, string> = {
  pendiente: "Pendiente",
  necesita_autorizacion_de_finanzas: "Necesita autorizacion de finanzas",
  aprobada: "Aprobada",
  autorizada_por_finanzas: "Autorizada por finanzas",
  rechazada: "Rechazada",
  cumplida: "Cumplida",
  entrego_parcial: "Entregó Parcial",
  anulado: "Anulado",
};

function formatEstadoExcel(estado?: string | null): string {
  const key = String(estado ?? "").trim();
  if (!key) return "";
  return ESTADO_EXCEL_LABELS[key] ?? key;
}

function formatFacturasExcel(orden: {
  fc?: unknown;
  fact_path?: unknown;
  entregas?: unknown;
}): string {
  const fromOrden = parseFacturasFromOrden(orden)
    .map((item) => item.fc)
    .filter((fc): fc is number => fc !== null);

  const fromEntregas: number[] = [];
  if (Array.isArray(orden.entregas)) {
    for (const raw of orden.entregas) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      const rec = raw as Record<string, unknown>;
      if (rec.anulado === true) continue;
      if (rec.fc === null || rec.fc === undefined || rec.fc === "") continue;
      const n = Number(rec.fc);
      if (Number.isFinite(n)) fromEntregas.push(n);
    }
  }

  const seen = new Set<number>();
  const out: number[] = [];
  for (const n of [...fromOrden, ...fromEntregas]) {
    if (!seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out.join(", ");
}

const COLUMNAS_LISTA_ORDENES =
  "id, noc, fecha, cuit, proveedor, direccion, telefono, articulos, estado, total, divisa, importe_competencia, ahorro, observaciones, condicion_pago, condi_proceso, tipo_pago, clasificacion_compra, cod_cta, sector, fecha_prometida";

const ORDENES_VISIBLES_INICIAL = 40;

async function fetchEntregasParaExcel(
  supabase: ReturnType<typeof createClient>,
  ids: number[]
) {
  const porId = new Map<
    number,
    Pick<OrdenCompra, "entregas" | "fecha_entrega" | "fc" | "rt" | "fact_path">
  >();
  const tam = 150;

  for (let i = 0; i < ids.length; i += tam) {
    const lote = ids.slice(i, i + tam);
    const { data, error } = await supabase
      .from("ordenes_compra")
      .select("id, entregas, fecha_entrega, fc, rt, fact_path")
      .in("id", lote);

    if (error) throw error;
    for (const row of data ?? []) {
      porId.set(row.id, row);
    }
  }

  return porId;
} 

export default function ListaOrdenesCompra() {
  const { canEdit, email, rol, loading: accessLoading } = useCanEditAsAdmin();
  const canViewImportes =
    !accessLoading && canViewImportesOrdenesCompra(email, rol);
  const [ordenes, setOrdenes] = useState<OrdenCompra[]>([]);
  const [ordenesFiltradas, setOrdenesFiltradas] = useState<OrdenCompra[]>([]);
  const [filtroBusqueda, setFiltroBusqueda] = useState("");
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'ordenes' | 'otros'>('ordenes');
  
  // Estados para filtros de checkbox
  const [ocultarCumplidos, setOcultarCumplidos] = useState(false);
  const [ocultarPendientes, setOcultarPendientes] = useState(false);
  const [ocultarEntregoParcial, setOcultarEntregoParcial] = useState(false);
  const [ocultarAnulados, setOcultarAnulados] = useState(false);
  const [soloPagoAnticipado, setSoloPagoAnticipado] = useState(false);
  const [soloNecesitaAutorizacionFinanzas, setSoloNecesitaAutorizacionFinanzas] =
    useState(false);
  const [hasMounted, setHasMounted] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [exportandoDetalle, setExportandoDetalle] = useState(false);
  const [exportandoMovimiento, setExportandoMovimiento] = useState(false);
  const [tipoExcel, setTipoExcel] = useState<"resumen" | "detalle" | "movimiento">("detalle");
  
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [ordenesVisibles, setOrdenesVisibles] = useState(ORDENES_VISIBLES_INICIAL);

  // Para que no desactive checkbox al reset página - Al montar, leé localStorage
  useEffect(() => {
    setHasMounted(true);
    
    const savedCumplidos = localStorage.getItem("ocultarCumplidosOrdenes");
    const savedPendientes = localStorage.getItem("ocultarPendientesOrdenes");
    const savedEntregoParcial = localStorage.getItem("ocultarEntregoParcialOrdenes");
    const savedAnulados = localStorage.getItem("ocultarAnuladosOrdenes");
    const savedPagoAnticipado = localStorage.getItem("soloPagoAnticipadoOrdenes");
    const savedAutorizacionFinanzas = localStorage.getItem(
      "soloNecesitaAutorizacionFinanzasOrdenes"
    );

    if (savedCumplidos !== null) setOcultarCumplidos(savedCumplidos === "true");
    if (savedPendientes !== null) setOcultarPendientes(savedPendientes === "true");
    if (savedEntregoParcial !== null) setOcultarEntregoParcial(savedEntregoParcial === "true");
    if (savedAnulados !== null) setOcultarAnulados(savedAnulados === "true");
    if (savedPagoAnticipado !== null) setSoloPagoAnticipado(savedPagoAnticipado === "true");
    if (savedAutorizacionFinanzas !== null) {
      setSoloNecesitaAutorizacionFinanzas(savedAutorizacionFinanzas === "true");
    }
  }, []);

  // Cada vez que cambia, actualizá localStorage
  useEffect(() => {
    if (hasMounted) {
      localStorage.setItem("ocultarCumplidosOrdenes", String(ocultarCumplidos));
    }
  }, [ocultarCumplidos, hasMounted]);

  useEffect(() => {
    if (hasMounted) {
      localStorage.setItem("ocultarPendientesOrdenes", String(ocultarPendientes));
    }
  }, [ocultarPendientes, hasMounted]);

  useEffect(() => {
    if (hasMounted) {
      localStorage.setItem("ocultarEntregoParcialOrdenes", String(ocultarEntregoParcial));
    }
  }, [ocultarEntregoParcial, hasMounted]);

  useEffect(() => {
    if (hasMounted) {
      localStorage.setItem("ocultarAnuladosOrdenes", String(ocultarAnulados));
    }
  }, [ocultarAnulados, hasMounted]);

  useEffect(() => {
    if (hasMounted) {
      localStorage.setItem("soloPagoAnticipadoOrdenes", String(soloPagoAnticipado));
    }
  }, [soloPagoAnticipado, hasMounted]);

  useEffect(() => {
    if (hasMounted) {
      localStorage.setItem(
        "soloNecesitaAutorizacionFinanzasOrdenes",
        String(soloNecesitaAutorizacionFinanzas)
      );
    }
  }, [soloNecesitaAutorizacionFinanzas, hasMounted]);

  const fetchOrdenes = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const pageSize = 1000;
      let from = 0;
      const all: OrdenCompra[] = [];

      while (true) {
        const { data, error } = await supabase
          .from("ordenes_compra")
          .select(COLUMNAS_LISTA_ORDENES)
          .order("fecha", { ascending: false })
          .range(from, from + pageSize - 1);

        if (error) throw error;
        const batch = (data as OrdenCompra[]) || [];
        all.push(...batch);
        if (batch.length < pageSize) break;
        from += pageSize;
      }

      setOrdenes(all);
    } catch (err) {
      console.error("Error fetching ordenes:", err);
      setError("Error al cargar las órdenes de compra");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  // Función para filtrar órdenes por número, palabra, fecha y checkboxes
  const filtrarOrdenes = useCallback(() => {
    let ordenesFiltradas = [...ordenes];

    ordenesFiltradas = ordenesFiltradas.filter(orden => {
      if (ocultarCumplidos && orden.estado === 'cumplida') {
        return false;
      }
      if (ocultarPendientes && orden.estado === 'pendiente') {
        return false;
      }
      if (ocultarEntregoParcial && orden.estado === 'entrego_parcial') {
        return false;
      }
      if (ocultarAnulados && orden.estado === 'anulado') {
        return false;
      }
      if (soloPagoAnticipado) {
        const condicion = (orden.condicion_pago || "").toLowerCase().trim();
        if (!condicion.includes("pago anticipado")) {
          return false;
        }
      }
      if (
        soloNecesitaAutorizacionFinanzas &&
        orden.estado !== ESTADO_NECESITA_AUTORIZACION_FINANZAS
      ) {
        return false;
      }
      return true;
    });
    
    // Aplicar filtro por rango de fechas (desde - hasta)
    if (fechaDesde || fechaHasta) {
      ordenesFiltradas = ordenesFiltradas.filter(orden => {
        if (!orden.fecha) return false;
        const fechaOrden = parseFechaOrdenLocal(orden.fecha);
        if (!fechaOrden) return false;
        fechaOrden.setHours(0, 0, 0, 0);
        if (fechaDesde) {
          const desde = parseFechaOrdenLocal(fechaDesde);
          if (!desde) return false;
          desde.setHours(0, 0, 0, 0);
          if (fechaOrden < desde) return false;
        }
        if (fechaHasta) {
          const hasta = parseFechaOrdenLocal(fechaHasta);
          if (!hasta) return false;
          hasta.setHours(23, 59, 59, 999);
          if (fechaOrden > hasta) return false;
        }
        return true;
      });
    }
    
    // Si no hay filtro de búsqueda, devolver las órdenes filtradas por checkbox y fecha
    if (!filtroBusqueda.trim()) {
      setOrdenesFiltradas(ordenesFiltradas);
      return;
    }

    const terminoBusqueda = filtroBusqueda.toLowerCase().trim();
    
    // Aplicar filtro de búsqueda sobre las órdenes ya filtradas por checkbox
    ordenesFiltradas = ordenesFiltradas.filter(orden => {
      // Buscar por número de orden (NOC)
      if (orden.noc.toString().includes(terminoBusqueda)) {
        return true;
      }
      
      // Buscar por CUIT (convertir a string)
      if (orden.cuit.toString().includes(terminoBusqueda)) {
        return true;
      }
      
      // Buscar por nombre del proveedor
      if (orden.proveedor && orden.proveedor.toLowerCase().includes(terminoBusqueda)) {
        return true;
      }
      
      // Buscar por dirección
      if (orden.direccion && orden.direccion.toLowerCase().includes(terminoBusqueda)) {
        return true;
      }
      
      // Buscar por teléfono (convertir a string)
      if (orden.telefono && orden.telefono.toString().includes(terminoBusqueda)) {
        return true;
      }
      
      // Buscar por estado
      if (orden.estado) {
        const estadoLower = orden.estado.toLowerCase().trim();
        
        // Búsqueda directa en el estado
        if (estadoLower.includes(terminoBusqueda)) {
          return true;
        }
        
        // Búsqueda con mapeo de términos comunes
        const estadoMap: { [key: string]: string[] } = {
          'pendiente': ['pendiente', 'pending', 'p', 'pen'],
          'necesita_autorizacion_de_finanzas': [
            'necesita_autorizacion_de_finanzas',
            'necesita autorizacion de finanzas',
            'necesita autorización de finanzas',
            'autorizacion',
            'finanzas',
          ],
          'aprobada': ['aprobada', 'approved', 'a', 'apr'],
          'autorizada_por_finanzas': [
            'autorizada_por_finanzas',
            'autorizada por finanzas',
            'autorizada',
            'finanzas',
          ],
          'rechazada': ['rechazada', 'rejected', 'r', 'rech'],
          'cumplida': ['cumplida', 'completed', 'c', 'comp'],
          'entrego_parcial': ['entrego_parcial', 'entrego parcial', 'parcial', 'ep'],
          'anulado': ['anulado', 'anul', 'anulada']
        };
        
        // Buscar si el término de búsqueda coincide con algún alias del estado actual
        for (const [estadoKey, terminos] of Object.entries(estadoMap)) {
          if (estadoLower === estadoKey) {
            if (terminos.some(termino => termino.includes(terminoBusqueda))) {
              return true;
            }
          }
        }
      }
      
      // Buscar por observaciones
      if (orden.observaciones && orden.observaciones.toLowerCase().includes(terminoBusqueda)) {
        return true;
      }
      
      // Buscar por fecha (formato DD/MM/YYYY o YYYY-MM-DD)
      if (orden.fecha) {
        const fechaFormateada = new Date(orden.fecha).toLocaleDateString('es-AR');
        if (fechaFormateada.includes(terminoBusqueda)) {
          return true;
        }
      }
      
      // Buscar por total
      if (orden.total && orden.total.toString().includes(terminoBusqueda)) {
        return true;
      }
      
      // Buscar en artículos de la orden
      if (orden.articulos && orden.articulos.some(articulo => 
        articulo.articulo_nombre && articulo.articulo_nombre.toLowerCase().includes(terminoBusqueda)
      )) {
        return true;
      }
      
      return false;
    });
    
    setOrdenesFiltradas(ordenesFiltradas);
  }, [filtroBusqueda, fechaDesde, fechaHasta, ordenes, ocultarCumplidos, ocultarPendientes, ocultarEntregoParcial, ocultarAnulados, soloPagoAnticipado, soloNecesitaAutorizacionFinanzas]);

  useEffect(() => {
    if (activeTab === 'ordenes') {
      fetchOrdenes();
    }
  }, [activeTab, fetchOrdenes]);

  // Efecto para filtrar órdenes cuando cambia el filtro de búsqueda o los checkboxes
  useEffect(() => {
    filtrarOrdenes();
  }, [filtrarOrdenes]);

  useEffect(() => {
    setOrdenesVisibles(ORDENES_VISIBLES_INICIAL);
  }, [
    filtroBusqueda,
    fechaDesde,
    fechaHasta,
    ocultarCumplidos,
    ocultarPendientes,
    ocultarEntregoParcial,
    ocultarAnulados,
    soloPagoAnticipado,
    soloNecesitaAutorizacionFinanzas,
  ]);

  const handleCrearOrden = () => {
    router.push("/auth/ordenes-compra/crear-orden");
  };

  const handleVerOrden = (id: number) => {
    router.push(`/auth/ordenes-compra/ver-orden/${id}`);
  };

  const handleEliminarOrden = async (id: number) => {
    if (!confirm("¿Estás seguro de que quieres eliminar esta orden de compra? Esta acción no se puede deshacer.")) {
      return;
    }

    try {
      setLoading(true);
      const { error } = await supabase
        .from("ordenes_compra")
        .delete()
        .eq("id", id);

      if (error) throw error;

      // Recargar la lista después de eliminar
      await fetchOrdenes();
    } catch (err) {
      console.error("Error eliminando orden:", err);
      setError("Error al eliminar la orden de compra");
    } finally {
      setLoading(false);
    }
  };

  const getEstadoBadge = (estado: string) => {
    const estados = {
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
      anulado: { color: "bg-red-100 text-red-800", text: "Anulado" }
    };
    
    const estadoInfo = estados[estado as keyof typeof estados] || estados.pendiente;
    return <Badge className={estadoInfo.color}>{estadoInfo.text}</Badge>;
  };

  const extractPIC = (articulos?: Array<{ articulo_id: string }>) => {
    if (!articulos?.length) return "-";
    const pics = new Set<string>();
    articulos.forEach((a) => {
      const id = a.articulo_id || "";
      if (id.startsWith("productivo-") || id.startsWith("general-")) {
        const match = id.match(/^(productivo|general)-([^-]+)/);
        if (match) pics.add(`${match[1]}-${match[2]}`);
      } else if (id.startsWith("sin-pic-")) pics.add("Sin PIC");
    });
    return pics.size > 0 ? [...pics].join(", ") : "-";
  };

  const parsePicFromArticuloId = (articuloId: string) => {
    const id = articuloId || "";
    if (id.startsWith("sin-pic-")) {
      return { tipo: "sin-pic" as const, pedidoId: null as string | null, pic: "Sin PIC" };
    }
    const match = id.match(/^(productivo|general)-([^-]+)-/);
    if (!match) {
      return { tipo: "otro" as const, pedidoId: null as string | null, pic: "-" };
    }
    const tipo = match[1] as "productivo" | "general";
    const pedidoId = match[2];
    return { tipo, pedidoId, pic: `${tipo}-${pedidoId}` };
  };

  const descargarExcel = useCallback(async () => {
    try {
      setExportando(true);
      const XLSX = await import("xlsx");
      const ordenadasPorNoc = [...ordenesFiltradas].sort((a, b) => {
        const nocA = Number(a.noc) || 0;
        const nocB = Number(b.noc) || 0;
        return nocA - nocB;
      });
      const rows = ordenadasPorNoc.map((o) => {
        const clasificacion =
          o.clasificacion_compra === "productiva"
            ? "Productiva"
            : o.clasificacion_compra === "no productiva"
              ? "No productiva"
              : o.clasificacion_compra ?? "";
        const base = {
          estado: o.estado ?? "",
          noc: o.noc ?? "",
          pic: extractPIC(o.articulos),
          sector: o.sector ?? "",
          fecha: o.fecha
            ? new Date(o.fecha).toLocaleDateString("es-AR")
            : o.created_at
              ? new Date(o.created_at).toLocaleDateString("es-AR")
              : "",
          proveedor: o.proveedor ?? "",
          condi_proceso: o.condi_proceso ?? "",
          clasificacion_compra: clasificacion,
          cod_cta: o.cod_cta ?? "",
          tipo_pago: o.tipo_pago ?? "",
        };
        if (!canViewImportes) return base;
        return {
          ...base,
          total: o.total ?? 0,
          importe_competencia: o.importe_competencia ?? "",
          ahorro: o.ahorro ?? "",
          divisa: inferirDivisaOrden({
            id: o.id,
            noc: o.noc,
            fecha: o.fecha,
            estado: o.estado,
            total: o.total,
            divisa: o.divisa,
            articulos: o.articulos,
          }),
        };
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Órdenes de Compra");
      XLSX.writeFile(wb, `ordenes-compra-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (err) {
      console.error("Error al exportar Excel:", err);
    } finally {
      setExportando(false);
    }
  }, [ordenesFiltradas, canViewImportes]);

  const descargarExcelDetalle = useCallback(async () => {
    try {
      setExportandoDetalle(true);
      const XLSX = await import("xlsx");

      const ordenadasPorNoc = [...ordenesFiltradas].sort((a, b) => {
        const nocA = Number(a.noc) || 0;
        const nocB = Number(b.noc) || 0;
        return nocA - nocB;
      });

      const productivoIds = new Set<string>();
      const generalIds = new Set<string>();

      for (const o of ordenadasPorNoc) {
        for (const it of o.articulos ?? []) {
          const parsed = parsePicFromArticuloId(it.articulo_id);
          if (parsed.tipo === "productivo" && parsed.pedidoId) productivoIds.add(parsed.pedidoId);
          if (parsed.tipo === "general" && parsed.pedidoId) generalIds.add(parsed.pedidoId);
        }
      }

      const [productivosRes, generalesRes] = await Promise.all([
        productivoIds.size > 0
          ? supabase
              .from("pedidos_productivos")
              .select("id, created_at, solicita, sector")
              .in("id", [...productivoIds])
          : Promise.resolve({ data: [], error: null } as { data: any[]; error: any }),
        generalIds.size > 0
          ? supabase.from("pic").select("id, created_at, solicita, sector").in("id", [...generalIds])
          : Promise.resolve({ data: [], error: null } as { data: any[]; error: any }),
      ]);

      if (productivosRes.error) throw productivosRes.error;
      if (generalesRes.error) throw generalesRes.error;

      const pedidoMap = new Map<
        string,
        { created_at?: string | null; solicita?: string | null; sector?: string | null }
      >();

      (productivosRes.data || []).forEach((p: any) => {
        if (p?.id) pedidoMap.set(`productivo:${p.id}`, p);
      });
      (generalesRes.data || []).forEach((p: any) => {
        if (p?.id) pedidoMap.set(`general:${p.id}`, p);
      });

      const fmtFecha = (iso?: string | null) =>
        iso ? new Date(iso).toLocaleDateString("es-AR") : "";

      const entregasPorId = await fetchEntregasParaExcel(
        supabase,
        ordenadasPorNoc.map((o) => o.id)
      );
      const ordenesConEntrega = ordenadasPorNoc.map((o) => ({
        ...o,
        ...entregasPorId.get(o.id),
      }));

      const rows = ordenesConEntrega.flatMap((o) => {
        const articulos = o.articulos ?? [];
        const fechasEventos = getFechasEntregaEventos(o.entregas)
          .map(formatFechaExcel)
          .filter(Boolean)
          .join(", ");
        return articulos.map((it, index) => {
          const parsed = parsePicFromArticuloId(it.articulo_id);
          const pedidoKey =
            parsed.tipo === "productivo" || parsed.tipo === "general"
              ? `${parsed.tipo}:${parsed.pedidoId}`
              : null;
          const pedido = pedidoKey ? pedidoMap.get(pedidoKey) : undefined;
          const { entregadas, pendientes } = getCantidadesEntregaArticulo(
            o.entregas,
            it.articulo_id ?? "",
            index,
            it.cantidad ?? 0
          );

          const fechaEntregaRecepcion =
            formatFechaExcel(o.fecha_entrega) || fechasEventos;

          return {
            pic: parsed.pic,
            fecha_pic: fmtFecha(pedido?.created_at ?? null),
            sector: o.sector ?? pedido?.sector ?? "",
            solicita: pedido?.solicita ?? "",
            cod_cta: o.cod_cta ?? "",
            cantidad: it.cantidad ?? 0,
            entregadas,
            pendientes,
            articulo: it.articulo_nombre ?? "",
            noc: o.noc ?? "",
            proveedor: o.proveedor ?? "",
            fecha_prometida: formatFechaExcel(o.fecha_prometida),
            fecha_entrega: fechaEntregaRecepcion,
            fechas_entregas: fechasEventos,
            ...(canViewImportes
              ? {
                  precio_unitario: it.precio_unitario ?? 0,
                  descuento: it.descuento ?? 0,
                  precio_con_descuento:
                    (it.precio_unitario ?? 0) *
                    (1 - Math.min(Math.max((it.descuento ?? 0) / 100, 0), 1)),
                  divisa: (it as any)?.divisa ?? o.divisa ?? "USD",
                }
              : {}),
            estado: formatEstadoExcel(o.estado),
            factura: formatFacturasExcel(o),
            remito: formatRemitosRecepcion(
              getRemitosRecepcionArticulo(
                o.entregas,
                it.articulo_id ?? "",
                index,
                o.rt
              )
            ),
          };
        });
      });

      const headers = canViewImportes
        ? [
            "pic",
            "fecha_pic",
            "sector",
            "solicita",
            "cod_cta",
            "cantidad",
            "entregadas",
            "pendientes",
            "articulo",
            "noc",
            "proveedor",
            "fecha_prometida",
            "fecha_entrega",
            "fechas_entregas",
            "precio_unitario",
            "descuento",
            "precio_con_descuento",
            "divisa",
            "estado",
            "factura",
            "remito",
          ]
        : [
            "pic",
            "fecha_pic",
            "sector",
            "solicita",
            "cod_cta",
            "cantidad",
            "entregadas",
            "pendientes",
            "articulo",
            "noc",
            "proveedor",
            "fecha_prometida",
            "fecha_entrega",
            "fechas_entregas",
            "estado",
            "factura",
            "remito",
          ];

      const headerLabels = canViewImportes
        ? [
            "pic",
            "fecha pic",
            "sector",
            "solicita",
            "codigo de cuenta",
            "cantidad",
            "entregadas",
            "pendientes",
            "articulo",
            "noc",
            "proveedor",
            "fecha acordada",
            "fecha de entrega o recepcion",
            "fechas entregas",
            "precio unitario",
            "descuento",
            "precio con descuento",
            "divisa",
            "estado",
            "factura",
            "remito",
          ]
        : [
            "pic",
            "fecha pic",
            "sector",
            "solicita",
            "codigo de cuenta",
            "cantidad",
            "entregadas",
            "pendientes",
            "articulo",
            "noc",
            "proveedor",
            "fecha acordada",
            "fecha de entrega o recepcion",
            "fechas entregas",
            "estado",
            "factura",
            "remito",
          ];

      const ws = XLSX.utils.json_to_sheet(rows, { header: headers });

      // Encabezados “lindos” en el orden requerido
      XLSX.utils.sheet_add_aoa(ws, [headerLabels], { origin: "A1" });

      // Mover data una fila abajo para que no pise encabezados
      XLSX.utils.sheet_add_json(ws, rows, {
        origin: "A2",
        skipHeader: true,
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Detalle OC");
      XLSX.writeFile(
        wb,
        `ordenes-compra-detalle-${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } catch (err) {
      console.error("Error al exportar Excel (detalle):", err);
    } finally {
      setExportandoDetalle(false);
    }
  }, [ordenesFiltradas, supabase, canViewImportes]);

  const descargarExcelMovimiento = useCallback(async () => {
    try {
      setExportandoMovimiento(true);
      const XLSX = await import("xlsx");

      const ordenadasPorNoc = [...ordenesFiltradas].sort((a, b) => {
        const nocA = Number(a.noc) || 0;
        const nocB = Number(b.noc) || 0;
        return nocA - nocB;
      });

      const nombresSinCodint = new Set<string>();
      const idsSinCodint = new Set<string>();
      for (const o of ordenadasPorNoc) {
        for (const it of o.articulos ?? []) {
          const codint = (it.codint ?? "").toString().trim();
          if (codint) continue;
          const nombre = (it.articulo_nombre ?? "").trim();
          const dbId = (it.articulo_db_id ?? "").toString().trim();
          if (dbId) idsSinCodint.add(dbId);
          else if (nombre) nombresSinCodint.add(nombre);
        }
      }

      const codintPorNombre = new Map<string, string>();
      const codintPorId = new Map<string, string>();

      const ids = [...idsSinCodint];
      const CHUNK = 200;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunk = ids.slice(i, i + CHUNK);
        const { data, error } = await supabase
          .from("articulos")
          .select("id, codint, articulo")
          .in("id", chunk);
        if (error) throw error;
        (data ?? []).forEach(
          (row: {
            id?: string | null;
            codint?: string | null;
            articulo?: string | null;
          }) => {
            const id = (row.id ?? "").toString().trim();
            const codint = (row.codint ?? "").toString().trim();
            const nombre = (row.articulo ?? "").trim();
            if (id && codint) codintPorId.set(id, codint);
            if (nombre && codint && !codintPorNombre.has(nombre)) {
              codintPorNombre.set(nombre, codint);
            }
          }
        );
      }

      const nombres = [...nombresSinCodint];
      for (let i = 0; i < nombres.length; i += CHUNK) {
        const chunk = nombres.slice(i, i + CHUNK);
        const { data, error } = await supabase
          .from("articulos")
          .select("codint, articulo")
          .in("articulo", chunk);
        if (error) throw error;
        (data ?? []).forEach(
          (row: { codint?: string | null; articulo?: string | null }) => {
            const nombre = (row.articulo ?? "").trim();
            const codint = (row.codint ?? "").toString().trim();
            if (nombre && codint && !codintPorNombre.has(nombre)) {
              codintPorNombre.set(nombre, codint);
            }
          }
        );
      }

      const entregasPorId = await fetchEntregasParaExcel(
        supabase,
        ordenadasPorNoc.map((o) => o.id)
      );
      const ordenesConEntrega = ordenadasPorNoc.map((o) => ({
        ...o,
        ...entregasPorId.get(o.id),
      }));

      const rows = ordenesConEntrega.flatMap((o) => {
        const articulos = o.articulos ?? [];
        const fechaCreacion = o.created_at
          ? new Date(o.created_at).toLocaleDateString("es-AR")
          : o.fecha
            ? new Date(o.fecha).toLocaleDateString("es-AR")
            : "";
        const divisaOrden = inferirDivisaOrden({
          id: o.id,
          noc: o.noc,
          fecha: o.fecha,
          estado: o.estado,
          total: o.total,
          divisa: o.divisa,
          articulos: o.articulos,
        });

        return articulos.map((it, index) => {
          const parsed = parsePicFromArticuloId(it.articulo_id);
          const { entregadas, pendientes } = getCantidadesEntregaArticulo(
            o.entregas,
            it.articulo_id ?? "",
            index,
            it.cantidad ?? 0
          );
          const valorUnitario =
            it.costunitcdesc ??
            (it.precio_unitario ?? 0) *
              (1 - Math.min(Math.max((it.descuento ?? 0) / 100, 0), 1));
          const totalArticulo =
            it.total ?? valorUnitario * (Number(it.cantidad) || 0);
          const nombre = (it.articulo_nombre ?? "").trim();
          const dbId = (it.articulo_db_id ?? "").toString().trim();
          const codint =
            (it.codint ?? "").toString().trim() ||
            (dbId ? codintPorId.get(dbId) : undefined) ||
            codintPorNombre.get(nombre) ||
            "";

          const base = {
            fecha_creacion: fechaCreacion,
            pic: parsed.pic,
            sector: o.sector ?? "",
            articulo: it.articulo_nombre ?? "",
            codint,
            cantidad_comprada: it.cantidad ?? 0,
            cantidad_entregada: entregadas,
            cantidad_pendiente: pendientes,
            proveedor: o.proveedor ?? "",
            oc: o.noc ?? "",
          };

          if (!canViewImportes) return base;

          return {
            ...base,
            valor_unitario: valorUnitario,
            total_articulo: totalArticulo,
            divisa: it.divisa ?? divisaOrden,
          };
        });
      });

      const headers = canViewImportes
        ? [
            "fecha_creacion",
            "pic",
            "sector",
            "articulo",
            "codint",
            "cantidad_comprada",
            "cantidad_entregada",
            "cantidad_pendiente",
            "proveedor",
            "oc",
            "valor_unitario",
            "total_articulo",
            "divisa",
          ]
        : [
            "fecha_creacion",
            "pic",
            "sector",
            "articulo",
            "codint",
            "cantidad_comprada",
            "cantidad_entregada",
            "cantidad_pendiente",
            "proveedor",
            "oc",
          ];

      const headerLabels = canViewImportes
        ? [
            "fecha creacion",
            "pic",
            "sector",
            "articulo",
            "codint",
            "cantidad comprada",
            "cantidad entregada",
            "cantidad pendiente",
            "proveedor",
            "oc",
            "valor unitario",
            "total articulo",
            "divisa",
          ]
        : [
            "fecha creacion",
            "pic",
            "sector",
            "articulo",
            "codint",
            "cantidad comprada",
            "cantidad entregada",
            "cantidad pendiente",
            "proveedor",
            "oc",
          ];

      const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
      XLSX.utils.sheet_add_aoa(ws, [headerLabels], { origin: "A1" });
      XLSX.utils.sheet_add_json(ws, rows, {
        origin: "A2",
        skipHeader: true,
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Movimiento articulos");
      XLSX.writeFile(
        wb,
        `movimiento-articulos-${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } catch (err) {
      console.error("Error al exportar Excel (movimiento):", err);
    } finally {
      setExportandoMovimiento(false);
    }
  }, [ordenesFiltradas, canViewImportes, supabase]);

  const labelTipoExcel =
    tipoExcel === "detalle"
      ? "Detalle PIC"
      : tipoExcel === "movimiento"
        ? "Movimiento artículos"
        : "Resumen OC";

  // Función para extraer solo el número del ID
  const extractIdNumber = (articuloId: string) => {
    // Si el ID tiene formato "productivo-123-articulo" o "general-456-articulo"
    // extraer solo el número del medio
    const match = articuloId.match(/(?:productivo|general)-(\d+)-/);
    if (match) {
      return match[1];
    }
    // Si no coincide con el patrón, devolver el ID original
    return articuloId;
  };

  const renderOrdenesTab = () => (
    <div className="w-full">
      <div className="mb-6 flex flex-wrap items-center justify-end gap-4">
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              if (accessLoading) return;
              router.push(getListaPedidosProductivosUrl(email, rol));
            }}
            disabled={accessLoading}
            variant="outline"
            className="border-orange-500 text-orange-600 hover:bg-orange-50"
          >
            🏭 Pedidos Productivos
          </Button>
          <Button
            onClick={() => router.push("/auth/list-adminpedidosgenerales")}
            variant="outline"
            className="border-purple-500 text-purple-600 hover:bg-purple-50"
          >
            📋 Pedidos Generales
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="border-gray-300">
                {labelTipoExcel}
                <ChevronDown className="ml-2 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup
                value={tipoExcel}
                onValueChange={(v) =>
                  setTipoExcel(v as "resumen" | "detalle" | "movimiento")
                }
              >
                <DropdownMenuRadioItem value="detalle">Detalle PIC</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="resumen">Resumen OC</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="movimiento">
                  Movimiento artículos
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            onClick={() => {
              if (tipoExcel === "detalle") descargarExcelDetalle();
              else if (tipoExcel === "movimiento") descargarExcelMovimiento();
              else descargarExcel();
            }}
            disabled={
              ordenesFiltradas.length === 0 ||
              exportando ||
              exportandoDetalle ||
              exportandoMovimiento
            }
            className="bg-green-600 hover:bg-green-700"
          >
            {exportando || exportandoDetalle || exportandoMovimiento
              ? "⏳ Exportando..."
              : "📥 Descargar"}
          </Button>
          {canEdit && (
          <Button onClick={handleCrearOrden} className="bg-blue-600 hover:bg-blue-700">
            ➕ Crear Nueva Orden
          </Button>
          )}
        </div>
      </div>

      {/* Campo de búsqueda y filtro por fecha */}
      <div className="mb-6">
        <div className="flex flex-wrap gap-4 items-end">
          <div className="flex-1 min-w-[200px]">
            <Label htmlFor="filtro-busqueda" className="text-sm text-gray-600">
              🔍 Buscar por NOC, palabra o fecha
            </Label>
            <Input
              id="filtro-busqueda"
              type="text"
              value={filtroBusqueda}
              onChange={(e) => setFiltroBusqueda(e.target.value)}
              placeholder="Buscar por NOC, proveedor, CUIT, fecha, estado, artículos..."
              className="w-full"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="fecha-desde" className="text-sm text-gray-600">Desde</Label>
            <Input
              id="fecha-desde"
              type="date"
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
              className="w-40"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="fecha-hasta" className="text-sm text-gray-600">Hasta</Label>
            <Input
              id="fecha-hasta"
              type="date"
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              className="w-40"
            />
          </div>
          {(fechaDesde || fechaHasta) && (
            <Button
              variant="outline"
              onClick={() => { setFechaDesde(""); setFechaHasta(""); }}
              className="border-gray-300 shrink-0"
            >
              Limpiar fechas
            </Button>
          )}
        </div>
        {(filtroBusqueda || fechaDesde || fechaHasta) && (
          <p className="text-sm text-gray-500 mt-1">
            Mostrando {ordenesFiltradas.length} de {ordenes.length} órdenes
          </p>
        )}
      </div>

      {/* Filtros de estado con checkboxes */}
      <div className="bg-white rounded-lg shadow-md p-6 mb-6">
        <h3 className="text-lg font-semibold text-gray-700 mb-4">🎛️ Filtros de estado</h3>
        <div className="flex flex-wrap gap-6 items-center">
          <label className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 p-2 rounded-lg transition-colors duration-200">
            <input
              type="checkbox"
              checked={ocultarCumplidos}
              onChange={() => setOcultarCumplidos((v) => !v)}
              className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
            />
            <span className="text-gray-700 font-medium">Ocultar cumplidas</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 p-2 rounded-lg transition-colors duration-200">
            <input
              type="checkbox"
              checked={ocultarPendientes}
              onChange={() => setOcultarPendientes((v) => !v)}
              className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
            />
            <span className="text-gray-700 font-medium">Ocultar pendientes</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 p-2 rounded-lg transition-colors duration-200">
            <input
              type="checkbox"
              checked={ocultarEntregoParcial}
              onChange={() => setOcultarEntregoParcial((v) => !v)}
              className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
            />
            <span className="text-gray-700 font-medium">Ocultar entregó parcial</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 p-2 rounded-lg transition-colors duration-200">
            <input
              type="checkbox"
              checked={ocultarAnulados}
              onChange={() => setOcultarAnulados((v) => !v)}
              className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
            />
            <span className="text-gray-700 font-medium">Ocultar anulados</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 p-2 rounded-lg transition-colors duration-200">
            <input
              type="checkbox"
              checked={soloPagoAnticipado}
              onChange={() => setSoloPagoAnticipado((v) => !v)}
              className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
            />
            <span className="text-gray-700 font-medium">Solo pago anticipado</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 p-2 rounded-lg transition-colors duration-200">
            <input
              type="checkbox"
              checked={soloNecesitaAutorizacionFinanzas}
              onChange={() => setSoloNecesitaAutorizacionFinanzas((v) => !v)}
              className="w-5 h-5 text-red-600 rounded focus:ring-red-500"
            />
            <span className="text-gray-700 font-medium">
              OC necesita autorización de finanzas
            </span>
          </label>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center h-64">
          <div className="text-lg">Cargando órdenes de compra...</div>
        </div>
      ) : error ? (
        <div className="flex justify-center items-center h-64">
          <div className="text-red-600 text-lg">{error}</div>
        </div>
      ) : ordenesFiltradas.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-gray-500 text-lg">
              {filtroBusqueda 
                ? `No se encontraron órdenes que coincidan con "${filtroBusqueda}"`
                : "No hay órdenes de compra registradas"
              }
            </p>
            {!filtroBusqueda && canEdit && (
              <Button onClick={handleCrearOrden} className="mt-4 bg-blue-600 hover:bg-blue-700">
                Crear la primera orden
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div>
        <div className="grid gap-4">
          {ordenesFiltradas.slice(0, ordenesVisibles).map((orden) => (
            <Card key={orden.id} className="hover:shadow-md transition-shadow">
              <CardHeader className="pb-3">
                <div className="flex justify-between items-start">
                  <div>
                    <CardTitle className="text-lg">
                      Orden #{orden.noc} - {orden.proveedor} 
                    </CardTitle>
                    <p className="text-sm text-gray-600 mt-1">
                      CUIT: {orden.cuit} | Fecha: {new Date(orden.fecha).toLocaleDateString('es-AR')}
                      {canViewImportes && (
                        <>
                          <span className="ml-2">| {orden.divisa || 'USD'} ${orden.total?.toLocaleString('es-AR')}</span>
                          {orden.importe_competencia != null && orden.importe_competencia > 0 && (
                            <span className="ml-2">
                              | Imp. competencia: ${Number(orden.importe_competencia).toLocaleString('es-AR')}
                              {orden.ahorro != null && (
                                <> | Ahorro: <span className={(orden.ahorro ?? 0) >= 0 ? "text-green-600 font-semibold" : "text-red-600"}>
                                  ${Number(orden.ahorro).toLocaleString('es-AR')}
                                </span></>
                              )}
                            </span>
                          )}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {getEstadoBadge(orden.estado)}
                   
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm mb-4">
                  <div>
                    <span className="font-medium text-gray-700">Dirección:</span>
                    <p className="text-gray-600">{orden.direccion}</p>
                  </div>
                  <div>
                    <span className="font-medium text-gray-700">Teléfono:</span>
                    <p className="text-gray-600">{orden.telefono}</p>
                  </div>
                  <div>
                    <span className="font-medium text-gray-700">Observaciones:</span>
                    <p className="text-gray-600">{orden.observaciones || "Sin observaciones"}</p>
                  </div>
                </div>

                {/* Artículos de la Orden */}
                {orden.articulos && orden.articulos.length > 0 && (
                  <div className="mb-4">
                    <h4 className="text-sm font-semibold text-gray-700 mb-2">📦 Artículos de la Orden:</h4>
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {orden.articulos.map((item, index) => (
                        <div key={index} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg text-sm">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-xs text-gray-500 bg-gray-200 px-2 py-1 rounded">
                                ID: {extractIdNumber(item.articulo_id)}
                              </span>
                            </div>
                            <h5 className="font-medium text-gray-800">{item.articulo_nombre}</h5>
                          </div>
                          <div className="flex items-center gap-4 text-right">
                            <div>
                              <p className="text-xs text-gray-600">Cant.</p>
                              <p className="font-medium">{item.cantidad}</p>
                            </div>
                            {canViewImportes && (
                              <>
                                <div>
                                  <p className="text-xs text-gray-600">Precio</p>
                                  <p className="font-medium">${item.precio_unitario?.toLocaleString('es-AR')}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-gray-600">% Desc</p>
                                  <p className="font-medium">{item.descuento}%</p>
                                </div>
                                <div>
                                  <p className="text-xs text-gray-600">Precio c/ desc.</p>
                                  <p className="font-medium">${item.costunitcdesc?.toLocaleString('es-AR')}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-gray-600">Total</p>
                                  <p className="font-semibold text-green-600">${item.total?.toLocaleString('es-AR')}</p>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex justify-end mt-4 gap-2">
                  <Button 
                    onClick={() => handleVerOrden(orden.id)}
                    variant="outline"
                    className="border-blue-500 text-blue-600 hover:bg-blue-50"
                  >
                    👁️ Ver Detalles
                  </Button>
                  {canEdit && (
                  <Button 
                    onClick={() => handleEliminarOrden(orden.id)}
                    variant="outline"
                    className="border-red-500 text-red-600 hover:bg-red-50"
                    disabled={loading}
                  >
                    {loading ? "⏳..." : "🗑️ Eliminar"}
                  </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        {ordenesVisibles < ordenesFiltradas.length && (
          <div className="mt-4 flex justify-center">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setOrdenesVisibles((actual) => actual + ORDENES_VISIBLES_INICIAL)
              }
            >
              Ver más ({ordenesFiltradas.length - ordenesVisibles} restantes)
            </Button>
          </div>
        )}
        </div>
      )}
    </div>
  );

  const renderOtrosTab = () => (
    <div className="w-full">
      <h1 className="text-3xl font-bold text-gray-900 mb-6">🔧 Otros Módulos</h1>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <Card className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => router.push("/auth/lista-articulos")}>
          <CardContent className="p-6 text-center">
            <div className="text-4xl mb-4">📦</div>
            <h3 className="text-lg font-semibold">Artículos</h3>
            <p className="text-gray-600 text-sm">Gestionar inventario</p>
          </CardContent>
        </Card>
        
        <Card className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => router.push("/auth/listaproveedores")}>
          <CardContent className="p-6 text-center">
            <div className="text-4xl mb-4">🏢</div>
            <h3 className="text-lg font-semibold">Proveedores</h3>
            <p className="text-gray-600 text-sm">Gestionar proveedores</p>
          </CardContent>
        </Card>
        
        <Card className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => {
          if (accessLoading) return;
          router.push(getListaPedidosProductivosUrl(email, rol));
        }}>
          <CardContent className="p-6 text-center">
            <div className="text-4xl mb-4">📋</div>
            <h3 className="text-lg font-semibold">Pedidos Productivos</h3>
            <p className="text-gray-600 text-sm">Gestionar pedidos</p>
          </CardContent>
        </Card>
        
        <Card className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => router.push("/auth/articulos-ordenes-compra")}>
          <CardContent className="p-6 text-center">
            <div className="text-4xl mb-4">📦</div>
            <h3 className="text-lg font-semibold">Artículos de Órdenes</h3>
            <p className="text-gray-600 text-sm">Ver artículos de órdenes de compra</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );

  // Mientras no esté montado, no renderizar nada
  if (!hasMounted) return null;

  return (
    <div className="w-full p-4 sm:p-5">
      <div className="mb-5 flex gap-1 rounded-lg bg-[#E7EEF0] p-1">
        <button
          onClick={() => setActiveTab('ordenes')}
          className={`flex-1 py-2 px-4 rounded-md font-medium transition-colors ${
            activeTab === 'ordenes'
              ? 'bg-white text-blue-600 shadow-sm'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          📋 Órdenes de Compra
        </button>
        <button
          onClick={() => setActiveTab('otros')}
          className={`flex-1 py-2 px-4 rounded-md font-medium transition-colors ${
            activeTab === 'otros'
              ? 'bg-white text-blue-600 shadow-sm'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          🔧 Otros Módulos
        </button>
      </div>

      {/* Contenido de los Tabs */}
      {activeTab === 'ordenes' ? renderOrdenesTab() : renderOtrosTab()}
    </div>
  );
}

