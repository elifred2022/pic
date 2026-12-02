/** Divisas usadas en el catálogo de artículos. */
export const DIVISAS_COMPARATIVA = ["USD", "EUR", "ARS", "CLP", "PEN", "MXN"] as const;

export type LineaComparativaInicial = {
  codint: string;
  articulo: string;
  cant: number;
  precioUnitario: number | null;
  descuentoPorcentaje: number;
  divisa: string | null;
  subtotal: number;
};

export type ProveedorComparativaInicial = {
  nombreProveedor: string;
  articulos: LineaComparativaInicial[];
  total: number;
};

export type ArticuloCatalogoComparativa = {
  codint: string;
  articulo: string;
  cant: number;
  costunit?: unknown;
  descuento?: unknown;
  divisa?: unknown;
  ultimo_prov?: unknown;
};

export function parseImporteCatalogo(valor: unknown): number | null {
  if (valor === undefined || valor === null) return null;
  const texto = String(valor).trim().replace(/%/g, "").replace(",", ".");
  if (!texto) return null;
  const n = Number(texto);
  if (!Number.isFinite(n)) return null;
  return n;
}

export function parseDescuentoCatalogo(valor: unknown): number {
  const n = parseImporteCatalogo(valor);
  if (n == null) return 0;
  return Math.min(100, Math.max(0, n));
}

export function normalizarDivisaCatalogo(valor: unknown): string | null {
  const texto = String(valor ?? "").trim().toUpperCase();
  return texto || null;
}

export function subtotalLineaComparativa(
  precioUnitario: number | null,
  descuentoPorcentaje: number,
  cantidad: number
): number {
  const precio = precioUnitario ?? 0;
  const descuento = Math.min(100, Math.max(0, descuentoPorcentaje || 0));
  return precio * (1 - descuento / 100) * (cantidad || 0);
}

export function lineaComparativaVacia(art: {
  codint: string;
  articulo: string;
  cant: number;
}): LineaComparativaInicial {
  return {
    codint: art.codint,
    articulo: art.articulo,
    cant: art.cant,
    precioUnitario: null,
    descuentoPorcentaje: 0,
    divisa: null,
    subtotal: 0,
  };
}

export function lineaComparativaDesdeCatalogo(
  art: ArticuloCatalogoComparativa
): LineaComparativaInicial {
  const precioUnitario = parseImporteCatalogo(art.costunit);
  const descuentoPorcentaje = parseDescuentoCatalogo(art.descuento);
  const divisa = normalizarDivisaCatalogo(art.divisa);
  return {
    codint: art.codint,
    articulo: art.articulo,
    cant: art.cant,
    precioUnitario,
    descuentoPorcentaje,
    divisa,
    subtotal: subtotalLineaComparativa(precioUnitario, descuentoPorcentaje, art.cant),
  };
}

/** Nombre del último proveedor comprado. Si hay varios, usa el que más se repite. */
export function nombreProveedorUltimaCompra(
  articulos: { ultimo_prov?: unknown }[]
): string {
  const nombres = articulos
    .map((a) => String(a.ultimo_prov ?? "").trim())
    .filter(Boolean);
  if (nombres.length === 0) return "";

  const conteo = new Map<string, number>();
  for (const nombre of nombres) conteo.set(nombre, (conteo.get(nombre) ?? 0) + 1);

  let elegido = nombres[0];
  let max = 0;
  for (const nombre of nombres) {
    const c = conteo.get(nombre) ?? 0;
    if (c > max) {
      max = c;
      elegido = nombre;
    }
  }
  return elegido;
}

/**
 * Arma las 3 columnas de la comparativa.
 * Solo el proveedor 1 trae último proveedor, precio, descuento y divisa.
 */
export function armarComparativaProveedorPredeterminado(
  articulos: ArticuloCatalogoComparativa[]
): ProveedorComparativaInicial[] {
  const precargadas = articulos.map(lineaComparativaDesdeCatalogo);
  const total = precargadas.reduce((sum, art) => sum + art.subtotal, 0);
  const vacia = () =>
    articulos.map((art) =>
      lineaComparativaVacia({
        codint: art.codint,
        articulo: art.articulo,
        cant: art.cant,
      })
    );

  return [
    {
      nombreProveedor: nombreProveedorUltimaCompra(articulos),
      articulos: precargadas,
      total,
    },
    { nombreProveedor: "", articulos: vacia(), total: 0 },
    { nombreProveedor: "", articulos: vacia(), total: 0 },
  ];
}
