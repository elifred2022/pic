"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  guardarEntregaMovil,
  normalizarOrdenEntrega,
  pendienteArticulo,
  type OrdenEntregaMovil,
} from "@/lib/guardar-entrega-movil";
import { guardarFacturaMovil } from "@/lib/guardar-factura-movil";
import {
  extractPicDisplayNumber,
  parsePicFromArticuloId,
} from "@/lib/pic-links";

function etiquetaEstado(estado: string): string {
  const valor = estado.trim().toLowerCase();
  if (valor === "cumplida" || valor === "cumplido") return "Cumplida";
  if (valor === "entrego_parcial" || valor === "entrego parcial") return "Entrega parcial";
  if (valor === "pendiente") return "Pendiente";
  if (valor === "anulado" || valor === "anulada") return "Anulada";
  return estado || "Sin estado";
}

function fechaHoy(): string {
  const now = new Date();
  const mes = String(now.getMonth() + 1).padStart(2, "0");
  const dia = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${mes}-${dia}`;
}

function etiquetaPic(articuloId: string): string | null {
  const parsed = parsePicFromArticuloId(articuloId);
  if (parsed.tipo === "sin-pic") return "Sin PIC";
  if (!parsed.pedidoId) return null;
  if (parsed.tipo !== "productivo" && parsed.tipo !== "general") return null;
  const tipo = parsed.tipo === "productivo" ? "Productivo" : "General";
  return `PIC ${extractPicDisplayNumber(articuloId)} · ${tipo}`;
}

function picsDeOrden(orden: OrdenEntregaMovil): string[] {
  const pics: string[] = [];
  const vistos = new Set<string>();
  for (const art of orden.articulos) {
    const pic = etiquetaPic(art.articulo_id);
    if (!pic || vistos.has(pic)) continue;
    vistos.add(pic);
    pics.push(pic);
  }
  return pics;
}

function textoPics(orden: OrdenEntregaMovil): string {
  const pics = picsDeOrden(orden).filter((pic) => pic !== "Sin PIC");
  if (pics.length === 0) return "Sin PIC";
  return pics.join(", ");
}

const CAMPOS_ORDEN =
  "id, noc, proveedor, estado, articulos, entregas, devoluciones";
const LIMITE_RESULTADOS = 20;

type OrdenIndicePic = {
  id: number;
  noc: string;
  articulos: unknown;
};

function idsPicDeArticulos(articulos: unknown): string[] {
  if (!Array.isArray(articulos)) return [];
  const ids: string[] = [];
  for (const item of articulos) {
    if (!item || typeof item !== "object") continue;
    const articuloId = String(
      (item as { articulo_id?: unknown }).articulo_id ?? "",
    );
    const parsed = parsePicFromArticuloId(articuloId);
    if (!parsed.pedidoId) continue;
    const numeroPic = extractPicDisplayNumber(articuloId);
    if (numeroPic && !ids.includes(numeroPic)) ids.push(numeroPic);
  }
  return ids;
}

function rangoCoincidenciaPic(articulos: unknown, digitos: string): number | null {
  const ids = idsPicDeArticulos(articulos);
  if (ids.some((id) => id === digitos)) return 0;
  if (ids.some((id) => id.startsWith(digitos))) return 1;
  if (ids.some((id) => id.includes(digitos))) return 2;
  return null;
}

function puntajeResultado(orden: OrdenEntregaMovil, digitos: string): number {
  if (orden.noc === digitos) return 0;
  const rangoPic = rangoCoincidenciaPic(orden.articulos, digitos);
  if (rangoPic === 0) return 1;
  if (orden.noc.includes(digitos)) return 2;
  if (rangoPic !== null) return 3 + rangoPic;
  return 9;
}

function ordenarResultados(
  ordenes: OrdenEntregaMovil[],
  digitos: string,
): OrdenEntregaMovil[] {
  return [...ordenes].sort((a, b) => {
    const diff = puntajeResultado(a, digitos) - puntajeResultado(b, digitos);
    if (diff !== 0) return diff;
    return Number(b.noc) - Number(a.noc) || b.noc.localeCompare(a.noc);
  });
}

function elegirResultados(
  ordenes: OrdenEntregaMovil[],
  digitos: string,
): OrdenEntregaMovil[] {
  const ordenadas = ordenarResultados(ordenes, digitos);
  const elegidas: OrdenEntregaMovil[] = [];
  const vistos = new Set<number>();
  const agregar = (orden: OrdenEntregaMovil) => {
    if (vistos.has(orden.id) || elegidas.length >= LIMITE_RESULTADOS) return;
    vistos.add(orden.id);
    elegidas.push(orden);
  };
  for (const orden of ordenadas) {
    if (orden.noc === digitos) agregar(orden);
  }
  for (const orden of ordenadas) {
    if (rangoCoincidenciaPic(orden.articulos, digitos) !== null) agregar(orden);
  }
  for (const orden of ordenadas) agregar(orden);
  return ordenarResultados(elegidas, digitos);
}

async function cargarIndicePic(
  supabase: ReturnType<typeof createClient>,
): Promise<OrdenIndicePic[]> {
  const filas: OrdenIndicePic[] = [];
  let desde = 0;
  for (;;) {
    const { data, error } = await supabase
      .from("ordenes_compra")
      .select("id, noc, articulos")
      .neq("estado", "anulado")
      .range(desde, desde + 999);
    if (error) throw error;
    const pagina = data ?? [];
    for (const row of pagina) {
      const id = Number(row.id);
      if (!Number.isFinite(id)) continue;
      filas.push({
        id,
        noc: String(row.noc ?? ""),
        articulos: row.articulos,
      });
    }
    if (pagina.length < 1000) break;
    desde += 1000;
  }
  return filas;
}

function rangosPorPrefijo(digitos: string): string {
  const base = Number(digitos);
  if (!Number.isFinite(base)) return "";
  const partes: string[] = [];
  let desde = base;
  let ancho = 1;
  for (let largo = digitos.length; largo <= 8; largo += 1) {
    partes.push(`and(noc.gte.${desde},noc.lt.${desde + ancho})`);
    desde *= 10;
    ancho *= 10;
  }
  return partes.join(",");
}

export function CargarEntregaMovil({
  puedeCargarFactura = false,
}: {
  puedeCargarFactura?: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [pestana, setPestana] = useState<"entrega" | "factura">("entrega");
  const indicePicRef = useRef<Promise<OrdenIndicePic[]> | null>(null);
  const [numero, setNumero] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [busquedaError, setBusquedaError] = useState<string | null>(null);
  const [resultados, setResultados] = useState<OrdenEntregaMovil[]>([]);
  const [orden, setOrden] = useState<OrdenEntregaMovil | null>(null);
  const [remito, setRemito] = useState("");
  const [fecha, setFecha] = useState(fechaHoy);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [cantidades, setCantidades] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [facturaFc, setFacturaFc] = useState("");
  const [facturaFecha, setFacturaFecha] = useState("");
  const [facturaMonto, setFacturaMonto] = useState("");
  const [facturaArchivo, setFacturaArchivo] = useState<File | null>(null);
  const [facturaPreview, setFacturaPreview] = useState<string | null>(null);
  const [guardandoFactura, setGuardandoFactura] = useState(false);

  function asegurarIndicePic() {
    if (!indicePicRef.current) {
      indicePicRef.current = cargarIndicePic(supabase).catch((err) => {
        indicePicRef.current = null;
        throw err;
      });
    }
    return indicePicRef.current;
  }

  useEffect(() => {
    void asegurarIndicePic().catch(() => undefined);
  }, [supabase]);

  useEffect(() => {
    const digitos = numero.replace(/\D/g, "");
    if (!digitos) {
      setResultados([]);
      setBusquedaError(null);
      setBuscando(false);
      return;
    }

    let vigente = true;
    const timer = window.setTimeout(async () => {
      setBuscando(true);
      setBusquedaError(null);
      try {
        const porTexto = await supabase
          .from("ordenes_compra")
          .select(CAMPOS_ORDEN)
          .ilike("noc", `%${digitos}%`)
          .neq("estado", "anulado")
          .order("noc", { ascending: false })
          .limit(LIMITE_RESULTADOS);

        let filas = porTexto.data;
        if (porTexto.error) {
          const porNumero = await supabase
            .from("ordenes_compra")
            .select(CAMPOS_ORDEN)
            .or(rangosPorPrefijo(digitos))
            .neq("estado", "anulado")
            .limit(LIMITE_RESULTADOS);
          if (porNumero.error) throw porNumero.error;
          filas = (porNumero.data ?? []).filter((row) =>
            String(row.noc ?? "").includes(digitos)
          );
        }

        const indice = await asegurarIndicePic();
        const idsPic = indice
          .map((row) => ({
            id: row.id,
            noc: row.noc,
            rango: rangoCoincidenciaPic(row.articulos, digitos),
          }))
          .filter((row) => row.rango !== null)
          .sort((a, b) => {
            const diff = (a.rango ?? 9) - (b.rango ?? 9);
            if (diff !== 0) return diff;
            return Number(b.noc) - Number(a.noc) || b.noc.localeCompare(a.noc);
          })
          .slice(0, LIMITE_RESULTADOS)
          .map((row) => row.id);

        let filasPic: Record<string, unknown>[] = [];
        if (idsPic.length > 0) {
          const porPic = await supabase
            .from("ordenes_compra")
            .select(CAMPOS_ORDEN)
            .in("id", idsPic)
            .neq("estado", "anulado");
          if (porPic.error) throw porPic.error;
          filasPic = (porPic.data ?? []) as Record<string, unknown>[];
        }

        if (!vigente) return;
        const porId = new Map<number, OrdenEntregaMovil>();
        for (const row of [...(filas ?? []), ...filasPic]) {
          const orden = normalizarOrdenEntrega(row as Record<string, unknown>);
          if (orden) porId.set(orden.id, orden);
        }
        setResultados(elegirResultados([...porId.values()], digitos));
      } catch (err) {
        console.error("Error buscando OC/OR o PIC:", err);
        if (!vigente) return;
        setResultados([]);
        setBusquedaError("No se pudo buscar la orden.");
      } finally {
        if (vigente) setBuscando(false);
      }
    }, 280);

    return () => {
      vigente = false;
      window.clearTimeout(timer);
    };
  }, [numero, supabase]);

  useEffect(() => {
    const urls = archivos.map((archivo) => URL.createObjectURL(archivo));
    setPreviews(urls);
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [archivos]);

  useEffect(() => {
    if (!facturaArchivo) {
      setFacturaPreview(null);
      return;
    }
    const url = URL.createObjectURL(facturaArchivo);
    setFacturaPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [facturaArchivo]);

  function elegirOrden(siguiente: OrdenEntregaMovil) {
    setOrden(siguiente);
    setRemito("");
    setFecha(fechaHoy());
    setArchivos([]);
    setCantidades({});
    setFacturaFc("");
    setFacturaFecha("");
    setFacturaMonto("");
    setFacturaArchivo(null);
    setMensaje(null);
    setError(null);
  }

  function cambiarPestana(siguiente: "entrega" | "factura") {
    setPestana(siguiente);
    setMensaje(null);
    setError(null);
  }

  async function guardarFactura() {
    if (!orden) return;
    setGuardandoFactura(true);
    setError(null);
    setMensaje(null);
    const resultado = await guardarFacturaMovil(supabase, {
      ordenId: orden.id,
      factura: facturaFc,
      fecha: facturaFecha,
      monto: facturaMonto,
      archivo: facturaArchivo,
    });
    setGuardandoFactura(false);
    if (!resultado.ok) {
      setError(resultado.error);
      return;
    }
    setFacturaFc("");
    setFacturaFecha("");
    setFacturaMonto("");
    setFacturaArchivo(null);
    setMensaje("Factura guardada.");
  }

  async function guardar() {
    if (!orden || archivos.length === 0) {
      setError("Tomá al menos una foto del documento antes de guardar.");
      return;
    }
    setGuardando(true);
    setError(null);
    setMensaje(null);
    const resultado = await guardarEntregaMovil(supabase, {
      ordenId: orden.id,
      remito,
      fecha,
      archivos,
      cantidades: orden.articulos
        .map((art, index) => ({
          articulo_id: art.articulo_id,
          cantidad: Number(String(cantidades[String(index)] ?? "").replace(",", ".")) || 0,
        }))
        .filter((item) => item.cantidad > 0),
    });
    setGuardando(false);
    if (!resultado.ok) {
      setError(resultado.error);
      return;
    }

    const { data } = await supabase
      .from("ordenes_compra")
      .select("id, noc, proveedor, estado, articulos, entregas, devoluciones")
      .eq("id", orden.id)
      .maybeSingle();
    const actualizada = data
      ? normalizarOrdenEntrega(data as Record<string, unknown>)
      : null;
    if (actualizada) setOrden(actualizada);
    setRemito("");
    setArchivos([]);
    setCantidades({});
    setMensaje(resultado.aviso ?? "Entrega guardada.");
  }

  const pestanaFactura = puedeCargarFactura && pestana === "factura";

  return (
    <section className="space-y-4 p-4 sm:p-5">
      {puedeCargarFactura && (
        <div
          role="tablist"
          aria-label="Qué vas a cargar"
          className="grid grid-cols-2 overflow-hidden rounded-lg border border-[#C5D5DA] dark:border-[#2C4652]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!pestanaFactura}
            onClick={() => cambiarPestana("entrega")}
            className={`min-h-12 px-3 text-sm font-bold ${
              !pestanaFactura
                ? "bg-[#1F6B5A] text-white"
                : "bg-white text-[#16303A] dark:bg-[#173038] dark:text-[#F3F7F8]"
            }`}
          >
            Cargar entrega
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pestanaFactura}
            onClick={() => cambiarPestana("factura")}
            className={`min-h-12 px-3 text-sm font-bold ${
              pestanaFactura
                ? "bg-[#1F6B5A] text-white"
                : "bg-white text-[#16303A] dark:bg-[#173038] dark:text-[#F3F7F8]"
            }`}
          >
            Cargar factura
          </button>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="numero-oc-or" className="text-sm text-[#16303A] dark:text-[#F3F7F8]">
          N° OC, OR o PIC
        </Label>
        <Input
          id="numero-oc-or"
          inputMode="numeric"
          autoComplete="off"
          placeholder="OC, OR o PIC"
          value={numero}
          onChange={(event) => setNumero(event.target.value.replace(/[^\d]/g, ""))}
          className="h-12 bg-white text-base"
        />
        <p className="text-sm text-[#4E6570] dark:text-[#A9C0C8]">
          Podés buscar por el número de la orden o por el PIC.
        </p>
      </div>

      {buscando && (
        <p className="text-sm text-[#4E6570] dark:text-[#A9C0C8]">Buscando…</p>
      )}
      {busquedaError && <p className="text-sm text-red-700">{busquedaError}</p>}

      {numero.trim() && !buscando && resultados.length === 0 && !busquedaError && (
        <p className="text-sm text-[#4E6570] dark:text-[#A9C0C8]">
          No hay una OC, OR o PIC con ese número.
        </p>
      )}

      {resultados.length > 0 && (
        <ul className="overflow-hidden rounded-lg border border-[#C5D5DA] dark:border-[#2C4652]">
          {resultados.map((item) => {
            const activa = orden?.id === item.id;
            return (
              <li key={item.id} className="border-t border-[#D3E0E3] first:border-t-0 dark:border-[#2C4652]">
                <button
                  type="button"
                  onClick={() => elegirOrden(item)}
                  className={`flex w-full flex-col items-start gap-0.5 px-4 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1F6B5A] ${
                    activa
                      ? "bg-[#E3F3EE] dark:bg-[#1E3C48]"
                      : "bg-white hover:bg-[#E7F2F4] dark:bg-[#173038] dark:hover:bg-[#1E3C48]"
                  }`}
                >
                  <span className="text-base font-bold text-[#16303A] dark:text-[#F3F7F8]">
                    OC/OR {item.noc}
                  </span>
                  <span className="text-sm text-[#4E6570] dark:text-[#A9C0C8]">
                    {item.proveedor || "Sin proveedor"} · {etiquetaEstado(item.estado)}
                  </span>
                  <span className="text-sm font-bold text-[#1F5F7A] dark:text-[#9ED0E0]">
                    {textoPics(item)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {orden && !pestanaFactura && (
        <form
          className="space-y-4 rounded-lg border border-[#C5D5DA] bg-white p-4 dark:border-[#2C4652] dark:bg-[#122830]"
          onSubmit={(event) => {
            event.preventDefault();
            void guardar();
          }}
        >
          <div>
            <h2 className="text-lg font-bold text-[#16303A] dark:text-[#F3F7F8]">
              OC/OR {orden.noc}
            </h2>
            <p className="text-sm text-[#4E6570] dark:text-[#A9C0C8]">
              {orden.proveedor || "Sin proveedor"}
            </p>
            <p className="text-sm font-bold text-[#1F5F7A] dark:text-[#9ED0E0]">
              {textoPics(orden)}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="entrega-remito">Remito</Label>
            <Input
              id="entrega-remito"
              inputMode="numeric"
              value={remito}
              onChange={(event) => setRemito(event.target.value.replace(/[^\d]/g, ""))}
              className="h-12 bg-white text-base"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="entrega-fecha">Fecha de entrega</Label>
            <Input
              id="entrega-fecha"
              type="date"
              value={fecha}
              onChange={(event) => setFecha(event.target.value)}
              className="h-12 bg-white text-base"
            />
          </div>

          <div className="space-y-2">
            <input
              id="entrega-foto"
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              disabled={archivos.length >= 3}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                setArchivos((prev) => (prev.length >= 3 ? prev : [...prev, file]));
              }}
            />
            {archivos.length < 3 ? (
              <Label
                htmlFor="entrega-foto"
                className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-md bg-[#1F5F7A] px-4 py-3 text-base font-bold text-white"
              >
                <Camera className="h-5 w-5" aria-hidden />
                {archivos.length === 0 ? "Tomar foto" : "Tomar otra foto"}
              </Label>
            ) : (
              <p className="text-sm font-bold text-[#16303A] dark:text-[#F3F7F8]">
                Ya tomaste las 3 fotos.
              </p>
            )}
            <p className="text-sm text-[#4E6570] dark:text-[#A9C0C8]">
              {archivos.length} de 3 fotos.
            </p>
            {previews.length > 0 && (
              <ul className="grid grid-cols-3 gap-2">
                {previews.map((src, index) => (
                  <li key={src} className="space-y-1">
                    <img
                      src={src}
                      alt={`Foto ${index + 1} de la entrega`}
                      className="h-28 w-full rounded-md object-cover bg-[#E7F2F4]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setArchivos((prev) => prev.filter((_, i) => i !== index))
                      }
                      className="w-full text-sm font-bold text-[#1F5F7A] underline-offset-2 hover:underline"
                    >
                      Quitar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#16303A] dark:text-[#F3F7F8]">
              Cantidad entregada
            </h3>
            {orden.articulos.length === 0 ? (
              <p className="text-sm text-[#4E6570]">Esta orden no tiene artículos.</p>
            ) : (
              orden.articulos.map((art, index) => {
                const { pendiente } = pendienteArticulo(orden, art, index);
                const picTexto = etiquetaPic(art.articulo_id) ?? "";
                return (
                  <div key={`${art.articulo_id}-${index}`} className="space-y-1.5">
                    <Label htmlFor={`cant-${index}`}>
                      {art.articulo_nombre}
                      {art.codint ? ` · ${art.codint}` : ""}
                    </Label>
                    <p className="text-xs text-[#4E6570] dark:text-[#A9C0C8]">
                      {picTexto ? `${picTexto} · ` : ""}
                      Pedido {art.cantidad} · Pendiente {pendiente}
                    </p>
                    <Input
                      id={`cant-${index}`}
                      inputMode="decimal"
                      disabled={pendiente <= 0}
                      placeholder={pendiente <= 0 ? "Sin pendiente" : "0"}
                      value={cantidades[String(index)] ?? ""}
                      onChange={(event) =>
                        setCantidades((prev) => ({
                          ...prev,
                          [String(index)]: event.target.value.replace(/[^\d.,]/g, ""),
                        }))
                      }
                      className="h-12 bg-white text-base"
                    />
                  </div>
                );
              })
            )}
          </div>

          {error && <p className="text-sm text-red-700">{error}</p>}
          {mensaje && <p className="text-sm font-bold text-[#1B6454]">{mensaje}</p>}

          <Button
            type="submit"
            disabled={guardando}
            className="h-12 w-full bg-[#1F6B5A] text-base hover:bg-[#184C62]"
          >
            {guardando ? "Guardando…" : "Guardar entrega"}
          </Button>
        </form>
      )}

      {orden && pestanaFactura && (
        <form
          className="space-y-4 rounded-lg border border-[#C5D5DA] bg-white p-4 dark:border-[#2C4652] dark:bg-[#122830]"
          onSubmit={(event) => {
            event.preventDefault();
            void guardarFactura();
          }}
        >
          <div>
            <h2 className="text-lg font-bold text-[#16303A] dark:text-[#F3F7F8]">
              OC/OR {orden.noc}
            </h2>
            <p className="text-sm text-[#4E6570] dark:text-[#A9C0C8]">
              {orden.proveedor || "Sin proveedor"}
            </p>
            <p className="text-sm font-bold text-[#1F5F7A] dark:text-[#9ED0E0]">
              {textoPics(orden)}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="factura-fc">Nº de factura</Label>
            <Input
              id="factura-fc"
              inputMode="numeric"
              value={facturaFc}
              onChange={(event) => setFacturaFc(event.target.value.replace(/[^\d]/g, ""))}
              placeholder="Ej: 12345"
              className="h-12 bg-white text-base"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="factura-fecha">Fecha de factura</Label>
            <Input
              id="factura-fecha"
              type="date"
              value={facturaFecha}
              onChange={(event) => setFacturaFecha(event.target.value)}
              className="h-12 bg-white text-base"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="factura-monto">Monto total</Label>
            <Input
              id="factura-monto"
              inputMode="decimal"
              value={facturaMonto}
              onChange={(event) =>
                setFacturaMonto(event.target.value.replace(/[^\d.,]/g, ""))
              }
              placeholder="0.00"
              className="h-12 bg-white text-base"
            />
          </div>

          <div className="space-y-2">
            <input
              id="factura-foto"
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                setFacturaArchivo(file);
              }}
            />
            <Label
              htmlFor="factura-foto"
              className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-md bg-[#1F5F7A] px-4 py-3 text-base font-bold text-white"
            >
              <Camera className="h-5 w-5" aria-hidden />
              {facturaArchivo ? "Tomar otra foto" : "Tomar foto"}
            </Label>
            <p className="text-sm text-[#4E6570] dark:text-[#A9C0C8]">
              {facturaArchivo
                ? "1 foto de la factura."
                : "Si no tomás foto, se usa la imagen que ya quedó en la entrega."}
            </p>
            {facturaPreview && (
              <div className="space-y-1">
                <img
                  src={facturaPreview}
                  alt="Foto de la factura"
                  className="h-28 w-full rounded-md object-cover bg-[#E7F2F4]"
                />
                <button
                  type="button"
                  onClick={() => setFacturaArchivo(null)}
                  className="w-full text-sm font-bold text-[#1F5F7A] underline-offset-2 hover:underline"
                >
                  Quitar
                </button>
              </div>
            )}
          </div>

          {error && <p className="text-sm text-red-700">{error}</p>}
          {mensaje && <p className="text-sm font-bold text-[#1B6454]">{mensaje}</p>}

          <Button
            type="submit"
            disabled={guardandoFactura}
            className="h-12 w-full bg-[#1F6B5A] text-base hover:bg-[#184C62]"
          >
            {guardandoFactura ? "Guardando…" : "Guardar factura"}
          </Button>
        </form>
      )}
    </section>
  );
}
