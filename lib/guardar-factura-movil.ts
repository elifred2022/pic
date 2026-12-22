import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildFacturasUpdatePayload,
  findFacturasIncompletas,
  getFacturaStoragePathUnique,
  getSupabaseErrorMessage,
  parseFacturasFromOrden,
  uploadFacturaRaw,
  type FacturaOrdenItem,
} from "@/lib/fact-compras-storage";
import { isAdminEmail } from "@/lib/panol-access";
import { fetchUserRolByUuid } from "@/lib/user-rol";

export type GuardarFacturaMovilInput = {
  ordenId: number;
  factura: string;
  fecha: string;
  monto: string;
  archivo?: File | null;
};

function extensionArchivo(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase() || "";
  if (fromName === "jpeg" || fromName === "jpg") return "jpg";
  if (fromName === "png") return "png";
  if (file.type === "image/png") return "png";
  return "jpg";
}

function pathDeRegistro(value: unknown): { fc: number | null; path: string; anulado: boolean } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const path = typeof record.fact_path === "string" ? record.fact_path.trim() : "";
  if (!path) return null;
  const fcRaw = record.fc;
  const fc = fcRaw === null || fcRaw === undefined || fcRaw === "" ? null : Number(fcRaw);
  return {
    fc: fc !== null && Number.isFinite(fc) ? fc : null,
    path,
    anulado: record.anulado === true,
  };
}

/** Archivo ya guardado para ese FC: en la factura o en una entrega no anulada. */
function pathArchivoFacturaPrevio(
  fcNumero: number,
  facturas: FacturaOrdenItem[],
  entregas: unknown,
): string | null {
  const mismaFactura = facturas.find(
    (item) => item.fc === fcNumero && item.path?.trim(),
  );
  if (mismaFactura?.path?.trim()) return mismaFactura.path.trim();

  if (!Array.isArray(entregas)) return null;
  const registros = entregas
    .map(pathDeRegistro)
    .filter((reg): reg is { fc: number | null; path: string; anulado: boolean } => reg !== null && !reg.anulado);

  const porFc = registros.find((reg) => reg.fc === fcNumero);
  if (porFc) return porFc.path;

  const usados = new Set(
    facturas
      .map((item) => item.path?.trim())
      .filter((path): path is string => Boolean(path)),
  );
  const libres = registros.filter((reg) => !usados.has(reg.path));
  if (libres.length > 0) return libres[libres.length - 1].path;
  return null;
}

export async function guardarFacturaMovil(
  supabase: SupabaseClient,
  input: GuardarFacturaMovilInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user?.email) {
    return { ok: false, error: "Debe iniciar sesión para guardar la factura." };
  }
  const rol = await fetchUserRolByUuid(supabase, user.id);
  if (!isAdminEmail(user.email, rol)) {
    return { ok: false, error: "Solo un administrador puede cargar la factura." };
  }

  if (!input.factura.trim()) {
    return { ok: false, error: "Debe ingresar el número de factura (FC)." };
  }
  const fcNumero = parseInt(input.factura.trim(), 10);
  if (!Number.isFinite(fcNumero)) {
    return { ok: false, error: "Ingrese un número de factura válido." };
  }
  if (!input.fecha.trim()) {
    return { ok: false, error: "Debe ingresar la fecha de factura." };
  }
  const montoFactura = Number(input.monto.trim().replace(",", "."));
  if (!input.monto.trim() || !Number.isFinite(montoFactura) || montoFactura < 0) {
    return { ok: false, error: "Debe ingresar el monto total de la factura." };
  }

  const { data: orden, error: fetchError } = await supabase
    .from("ordenes_compra")
    .select("id, fc, fact_path, entregas")
    .eq("id", input.ordenId)
    .maybeSingle();
  if (fetchError || !orden) {
    return {
      ok: false,
      error: `No se pudo leer la orden: ${getSupabaseErrorMessage(fetchError)}`,
    };
  }

  const facturasBase = parseFacturasFromOrden(orden);
  let storagePath = pathArchivoFacturaPrevio(fcNumero, facturasBase, orden.entregas);
  const archivo = input.archivo ?? null;
  if (archivo) {
    const ext = extensionArchivo(archivo);
    if (!/^(jpg|png)$/.test(ext)) {
      return { ok: false, error: "La foto tiene que ser JPG o PNG." };
    }
    const pathNuevo = getFacturaStoragePathUnique(orden.id, ext).replace(
      /(\.[^.]+)$/,
      "-1$1",
    );
    try {
      await uploadFacturaRaw(
        supabase,
        pathNuevo,
        archivo,
        ext === "png" ? "image/png" : "image/jpeg",
      );
    } catch (err) {
      return { ok: false, error: `No se pudo subir la foto: ${getSupabaseErrorMessage(err)}` };
    }
    storagePath = pathNuevo;
  }
  if (!storagePath) {
    return {
      ok: false,
      error: "Tomá la foto de la factura.",
    };
  }

  const facturaGuardada: FacturaOrdenItem = {
    fc: fcNumero,
    path: storagePath,
    fecha: input.fecha.trim(),
    monto: montoFactura,
  };
  const existenteIndex = facturasBase.findIndex((item) => item.fc === fcNumero);
  const facturasActualizadas =
    existenteIndex >= 0
      ? facturasBase.map((item, index) =>
          index === existenteIndex ? { ...item, ...facturaGuardada } : item,
        )
      : [...facturasBase, facturaGuardada];

  const incompletas = findFacturasIncompletas(facturasActualizadas);
  if (incompletas.length > 0) {
    return {
      ok: false,
      error: "Cada factura debe tener número e imagen. Completá la entrega antes de guardar.",
    };
  }

  const { error: updateError } = await supabase
    .from("ordenes_compra")
    .update(buildFacturasUpdatePayload(orden, facturasActualizadas))
    .eq("id", orden.id);
  if (updateError) {
    return {
      ok: false,
      error: `No se pudo guardar la factura: ${getSupabaseErrorMessage(updateError)}`,
    };
  }

  return { ok: true };
}
