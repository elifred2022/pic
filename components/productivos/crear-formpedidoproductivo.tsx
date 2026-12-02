"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { appendHistoricoEstado } from "@/lib/historico-estado-pedidos-productivos";
import { getListaPedidosProductivosUrl } from "@/lib/pic-links";
import {
  armarComparativaProveedorPredeterminado,
  parseDescuentoCatalogo,
  parseImporteCatalogo,
} from "@/lib/comparativa-proveedor-predeterminado";
import {
  ARTICULO_IMAGEN_ACCEPT,
  ARTICULO_IMAGEN_MAX_POR_ARTICULO,
  DOCUMENTO_PEDIDO_ACCEPT,
  uploadArticuloImagen,
  uploadDocumentoPedidoProductivo,
  validateArticuloImagenFile,
  validateDocumentoPedidoFile,
} from "@/lib/presupuestos-storage";


type Articulo = {
  id: string;
  cc: string;
  codint: string;
  articulo: string;
  descripcion: string;
  existencia: number;
  costo_compra: number;
  costunit?: number | string | null;
  descuento?: number | string | null;
  divisa?: string | null;
  ultimo_prov?: string | null;
  provsug: string;
  codprovsug?: string;
  presentacion?: string;
  aprueba: string;
  
};

function textoPrecioCatalogo(valor: unknown): string {
  const n = parseImporteCatalogo(valor);
  if (n == null) return "-";
  return n.toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
}

function textoDescuentoCatalogo(valor: unknown): string {
  const n = parseDescuentoCatalogo(valor);
  if (!n) return "-";
  return `${n.toLocaleString("es-AR", { maximumFractionDigits: 2 })}%`;
}

type ArticuloImagenLocal = {
  id: string;
  file: File;
  previewUrl: string;
};

type ArticuloSeleccionado = Articulo & {
  cant: number;
  observacion: string;
  imagenesLocales: ArticuloImagenLocal[];
};

function revokeImagenesLocales(imagenes: ArticuloImagenLocal[]) {
  imagenes.forEach((img) => URL.revokeObjectURL(img.previewUrl));
}

function toArticuloDb(a: ArticuloSeleccionado, imagenes: string[] = []) {
  return {
    codint: a.codint,
    articulo: a.articulo,
    descripcion: a.descripcion,
    presentacion: a.presentacion?.trim() || null,
    existencia: a.existencia,
    costo_compra: a.costo_compra,
    provsug: a.provsug,
    codprovsug: a.codprovsug?.trim() || null,
    cc: a.cc,
    cant: a.cant,
    observacion: a.observacion,
    imagenes,
  };
}

export default function CrearFormPedidoProductivo() {
  const supabase = createClient();
 const router = useRouter();

  const [necesidad, setNecesidad] = useState("");
  const [categoria, setCategoria] = useState("");
  const [solicita, setSolicita] = useState("");
  const [sector, setSector] = useState("");
  const [estado, setEstado] = useState("iniciado");
  const [numeroOc, setNumeroOc] = useState("");
  const [proveedorSeleccionado, setProveedorSeleccionado] = useState("");
   const [aprueba, setAprueba] = useState("");

  const [codigoArticulo, setCodigoArticulo] = useState("");
  const [articuloEncontrado, setArticuloEncontrado] = useState<Articulo | null>(null);
  const [resultadosBusqueda, setResultadosBusqueda] = useState<Articulo[]>([]);
  const [buscandoArticulo, setBuscandoArticulo] = useState(false);
  const busquedaSeq = useRef(0);
  const [cant, setCant] = useState<number>(1);
  const [existenciaEditada, setExistenciaEditada] = useState<number>(0);
   const [observacion, setObservacion] = useState("");
  const [observ, setObserv] = useState("");
  const [imagenesPendientes, setImagenesPendientes] = useState<ArticuloImagenLocal[]>([]);
  const [documentoFile, setDocumentoFile] = useState<File | null>(null);
  const [documentoPreviewUrl, setDocumentoPreviewUrl] = useState<string | null>(null);

  const [articulosSeleccionados, setArticulosSeleccionados] = useState<
    ArticuloSeleccionado[]
  >([]);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [loadingNombre, setLoadingNombre] = useState(true);
  const imagenInputRef = useRef<HTMLInputElement>(null);
  const documentoInputRef = useRef<HTMLInputElement>(null);
  const documentoPreviewRef = useRef<string | null>(null);
  const imagenesPendientesRef = useRef<ArticuloImagenLocal[]>([]);
  const articulosSeleccionadosRef = useRef<ArticuloSeleccionado[]>([]);
  const userEmailRef = useRef<string | null>(null);
  const userRolRef = useRef<string | null>(null);
  imagenesPendientesRef.current = imagenesPendientes;
  articulosSeleccionadosRef.current = articulosSeleccionados;

  // 🔄 Cargar nombre del usuario automáticamente
  useEffect(() => {
    const cargarNombreUsuario = async () => {
      try {
        setLoadingNombre(true);
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        
        if (userError || !user) {
          console.error("Error al obtener usuario:", userError);
          setLoadingNombre(false);
          return;
        }

        userEmailRef.current = user.email ?? null;

        // Obtener nombre del usuario desde la tabla usuarios
        const { data: userProfile, error: profileError } = await supabase
          .from("usuarios")
          .select("nombre, rol")
          .eq("uuid", user.id)
          .single();

        if (profileError) {
          console.error("Error al obtener perfil:", profileError);
          setLoadingNombre(false);
          return;
        }

        if (userProfile?.rol) {
          userRolRef.current = userProfile.rol;
        }
        if (userProfile?.nombre) {
          setSolicita(userProfile.nombre);
        }
      } catch (error) {
        console.error("Error al cargar nombre del usuario:", error);
      } finally {
        setLoadingNombre(false);
      }
    };

    cargarNombreUsuario();
  }, [supabase]);

  useEffect(() => {
    return () => {
      revokeImagenesLocales(imagenesPendientesRef.current);
      articulosSeleccionadosRef.current.forEach((art) =>
        revokeImagenesLocales(art.imagenesLocales)
      );
      if (documentoPreviewRef.current) URL.revokeObjectURL(documentoPreviewRef.current);
    };
  }, []);

  const limpiarDocumento = () => {
    if (documentoPreviewRef.current) {
      URL.revokeObjectURL(documentoPreviewRef.current);
      documentoPreviewRef.current = null;
    }
    setDocumentoPreviewUrl(null);
    setDocumentoFile(null);
    if (documentoInputRef.current) documentoInputRef.current.value = "";
  };

  const handleSeleccionarDocumento = (file: File | null) => {
    if (!file) return;
    const invalid = validateDocumentoPedidoFile(file);
    if (invalid) {
      setMessage(`❌ ${invalid}`);
      return;
    }

    if (documentoPreviewRef.current) {
      URL.revokeObjectURL(documentoPreviewRef.current);
      documentoPreviewRef.current = null;
    }

    const esImagen = /^image\//.test(file.type) || /\.jpe?g$/i.test(file.name);
    const preview = esImagen ? URL.createObjectURL(file) : null;
    documentoPreviewRef.current = preview;
    setDocumentoPreviewUrl(preview);
    setDocumentoFile(file);
    setMessage("");
  };

  const handleSeleccionarImagenes = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const disponibles =
      ARTICULO_IMAGEN_MAX_POR_ARTICULO - imagenesPendientes.length;
    if (disponibles <= 0) {
      setMessage(
        `❌ Máximo ${ARTICULO_IMAGEN_MAX_POR_ARTICULO} imágenes por artículo`
      );
      return;
    }

    const nuevas: ArticuloImagenLocal[] = [];
    const errores: string[] = [];
    const selected = Array.from(files).slice(0, disponibles);

    for (const file of selected) {
      const invalid = validateArticuloImagenFile(file);
      if (invalid) {
        errores.push(`${file.name}: ${invalid}`);
        continue;
      }
      nuevas.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (nuevas.length > 0) {
      setImagenesPendientes((prev) => [...prev, ...nuevas]);
    }
    if (errores.length > 0) {
      setMessage(`❌ ${errores.join(" · ")}`);
    } else if (nuevas.length > 0) {
      setMessage("");
    }
  };

  const handleQuitarImagenPendiente = (id: string) => {
    setImagenesPendientes((prev) => {
      const quitar = prev.find((img) => img.id === id);
      if (quitar) URL.revokeObjectURL(quitar.previewUrl);
      return prev.filter((img) => img.id !== id);
    });
  };

  const resetImagenesPendientes = () => {
    setImagenesPendientes([]);
    if (imagenInputRef.current) imagenInputRef.current.value = "";
  };

  const elegirArticulo = (art: Articulo) => {
    busquedaSeq.current += 1;
    setArticuloEncontrado(art);
    setExistenciaEditada(art.existencia ?? 0);
    setResultadosBusqueda([]);
    setBuscandoArticulo(false);
  };

  // 🔍 Buscar artículo por código o por palabra
  useEffect(() => {
    const term = codigoArticulo.trim();
    const seq = ++busquedaSeq.current;

    if (term === "") {
      setArticuloEncontrado(null);
      setResultadosBusqueda([]);
      setExistenciaEditada(0);
      setBuscandoArticulo(false);
      return;
    }

    setBuscandoArticulo(true);
    const timer = setTimeout(async () => {
      const { data: exacto, error: errorExacto } = await supabase
        .from("articulos")
        .select("*")
        .eq("codint", term)
        .maybeSingle();

      if (busquedaSeq.current !== seq) return;

      if (!errorExacto && exacto) {
        setArticuloEncontrado(exacto as Articulo);
        setExistenciaEditada(exacto.existencia ?? 0);
        setResultadosBusqueda([]);
        setBuscandoArticulo(false);
        return;
      }

      if (term.length < 2) {
        setArticuloEncontrado(null);
        setResultadosBusqueda([]);
        setExistenciaEditada(0);
        setBuscandoArticulo(false);
        return;
      }

      const seguro = term.replace(/[%_\\"]/g, "").trim();
      if (!seguro) {
        setArticuloEncontrado(null);
        setResultadosBusqueda([]);
        setExistenciaEditada(0);
        setBuscandoArticulo(false);
        return;
      }
      const patron = `%${seguro}%`;
      const { data, error } = await supabase
        .from("articulos")
        .select("*")
        .or(
          `codint.ilike."${patron}",articulo.ilike."${patron}",descripcion.ilike."${patron}"`
        )
        .order("articulo")
        .limit(15);

      if (busquedaSeq.current !== seq) return;

      setArticuloEncontrado(null);
      setExistenciaEditada(0);
      setResultadosBusqueda(!error && data ? (data as Articulo[]) : []);
      setBuscandoArticulo(false);
    }, 250);

    return () => clearTimeout(timer);
  }, [codigoArticulo, supabase]);

  // ➕ Agregar artículo a la lista temporal
  const handleAgregarArticulo = () => {
    if (articuloEncontrado && cant > 0) {
      const yaExiste = articulosSeleccionados.find(
        (a) => a.codint === articuloEncontrado.codint
      );
      if (yaExiste) {
        setArticulosSeleccionados((prev) =>
          prev.map((a) => {
            if (a.codint !== articuloEncontrado.codint) return a;
            const combinadas = [...a.imagenesLocales, ...imagenesPendientes];
            const imagenesLocales = combinadas.slice(
              0,
              ARTICULO_IMAGEN_MAX_POR_ARTICULO
            );
            revokeImagenesLocales(
              combinadas.slice(ARTICULO_IMAGEN_MAX_POR_ARTICULO)
            );
            return {
              ...a,
              cant: a.cant + cant,
              existencia: existenciaEditada,
              imagenesLocales,
            };
          })
        );
      } else {
        setArticulosSeleccionados((prev) => [
          ...prev,
          {
            ...articuloEncontrado,
            cant,
            observacion,
            existencia: existenciaEditada,
            imagenesLocales: imagenesPendientes,
          },
        ]);
      }
      // Reset inputs para cargar otro artículo
      setCodigoArticulo("");
      setArticuloEncontrado(null);
      setCant(1);
      setExistenciaEditada(0);
      resetImagenesPendientes();
    }
  };

  // 🗑 Eliminar artículo de la lista
  const handleEliminarArticulo = (codint: string) => {
    setArticulosSeleccionados((prev) => {
      const quitar = prev.find((a) => a.codint === codint);
      if (quitar) revokeImagenesLocales(quitar.imagenesLocales);
      return prev.filter((a) => a.codint !== codint);
    });
  };

  // 📤 Enviar todo el pedido
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    if (loadingNombre) {
      setMessage("❌ Espere a que se cargue el nombre del usuario");
      setLoading(false);
      return;
    }

    if (!solicita.trim()) {
      setMessage("❌ El nombre del solicitante es obligatorio");
      setLoading(false);
      return;
    }

    if (articulosSeleccionados.length === 0) {
      setMessage("❌ Debes agregar al menos un artículo al pedido");
      setLoading(false);
      return;
    }

    const comparativaInicial = armarComparativaProveedorPredeterminado(
      articulosSeleccionados.map((a) => ({
        codint: a.codint,
        articulo: a.articulo,
        cant: a.cant,
        costunit: a.costunit,
        descuento: a.descuento,
        divisa: a.divisa,
        ultimo_prov: a.ultimo_prov,
      }))
    );
    const ultimosProveedores = [
      ...new Set(
        articulosSeleccionados
          .map((a) => String(a.ultimo_prov ?? "").trim())
          .filter(Boolean)
      ),
    ];
    const proveedorPredeterminado = ultimosProveedores.length === 1 ? ultimosProveedores[0] : "";

    const nuevoPedido = {
    
      necesidad: necesidad,
      categoria,
      solicita,
      sector,
      estado,
      historico_estado: appendHistoricoEstado([], null, estado, solicita) ?? [],
      observ,
      aprueba,
      numero_oc: numeroOc || null,
      proveedor_seleccionado: proveedorSeleccionado.trim() || proveedorPredeterminado || null,
      comparativa_prov: comparativaInicial,
      articulos: articulosSeleccionados.map((a) => toArticuloDb(a)),
      
    };

    const { data: pedidoCreado, error } = await supabase
      .from("pedidos_productivos")
      .insert([nuevoPedido])
      .select("id, sector")
      .single();

    if (error) {
      console.error(error);
      setMessage("❌ Error al crear el pedido");
    } else {
      // Actualizar existencia en la tabla articulos
      try {
        for (const articulo of articulosSeleccionados) {
          const { error: updateError } = await supabase
            .from("articulos")
            .update({ existencia: articulo.existencia })
            .eq("codint", articulo.codint);

          if (updateError) {
            console.error("Error al actualizar existencia:", updateError);
            alert(
              `✅ Se creó tu PIC productivo #${pedidoCreado?.id ?? ""}. No se pudo actualizar la existencia.`
            );
            router.replace(
              getListaPedidosProductivosUrl(userEmailRef.current, userRolRef.current)
            );
            return;
          }
        }
        setMessage("✅ Pedido creado con éxito y existencia actualizada");
        if (pedidoCreado?.id) {
          const hayImagenes = articulosSeleccionados.some(
            (art) => art.imagenesLocales.length > 0
          );
          let imagenesError = "";

          if (hayImagenes) {
            const articulosConImagenes = [];
            const erroresUpload: string[] = [];

            for (let artIndex = 0; artIndex < articulosSeleccionados.length; artIndex++) {
              const art = articulosSeleccionados[artIndex];
              const imagenes: string[] = [];

              for (let fileIndex = 0; fileIndex < art.imagenesLocales.length; fileIndex++) {
                const result = await uploadArticuloImagen(
                  supabase,
                  pedidoCreado.id,
                  artIndex,
                  fileIndex,
                  art.imagenesLocales[fileIndex].file,
                  "pp"
                );
                if ("error" in result) {
                  erroresUpload.push(`${art.articulo}: ${result.error}`);
                } else {
                  imagenes.push(result.storagePath);
                }
              }

              articulosConImagenes.push(toArticuloDb(art, imagenes));
            }

            const { error: updateImagenesError } = await supabase
              .from("pedidos_productivos")
              .update({ articulos: articulosConImagenes })
              .eq("id", pedidoCreado.id);

            if (updateImagenesError) {
              imagenesError =
                " El pedido se creó, pero no se pudieron guardar las rutas de las imágenes.";
            } else if (erroresUpload.length > 0) {
              imagenesError = ` El pedido se creó, pero algunas imágenes no se subieron: ${erroresUpload.join(" · ")}`;
            }
          }

          let documentoError = "";
          if (documentoFile) {
            const documentoResult = await uploadDocumentoPedidoProductivo(
              supabase,
              pedidoCreado.id,
              documentoFile
            );
            if ("error" in documentoResult) {
              documentoError = ` No se pudo subir el documento: ${documentoResult.error}`;
            } else {
              const { error: documentoUpdateError } = await supabase
                .from("pedidos_productivos")
                .update({ documento_path: documentoResult.storagePath })
                .eq("id", pedidoCreado.id);

              if (documentoUpdateError) {
                const faltaColumna =
                  /documento_path/i.test(documentoUpdateError.message) &&
                  /column|schema cache/i.test(documentoUpdateError.message);
                documentoError = faltaColumna
                  ? " El documento se subió, pero falta la columna documento_path. Ejecute una vez database/add_documento_path_pedidos_productivos.sql en Supabase."
                  : ` El documento se subió, pero no se guardó la ruta: ${documentoUpdateError.message}`;
              }
            }
          }

          articulosSeleccionados.forEach((art) =>
            revokeImagenesLocales(art.imagenesLocales)
          );
          revokeImagenesLocales(imagenesPendientes);

          alert(
            `✅ Se creó tu PIC productivo #${pedidoCreado.id} del sector ${pedidoCreado.sector || "—"}.${imagenesError}${documentoError}`
          );
          if (imagenesError || documentoError) {
            setMessage(`✅ Pedido creado con éxito.${imagenesError}${documentoError}`);
          }
        }
      } catch (updateError) {
        console.error("Error al actualizar existencia:", updateError);
        alert(
          `✅ Se creó tu PIC productivo #${pedidoCreado?.id ?? ""}. No se pudo actualizar la existencia.`
        );
      }

      router.replace(
        getListaPedidosProductivosUrl(userEmailRef.current, userRolRef.current)
      );
    }

    setLoading(false);
  };

  return (
    <div className="p-6 max-w-4xl mx-auto bg-white shadow rounded text-black">
      <h2 className="text-2xl font-bold mb-4">Crear Pedido Productivo</h2>
      {message && <div className="mb-4 text-center">{message}</div>}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Campos generales */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-black">Fecha de Necesidad</label>
            <input
              type="date"
              value={necesidad}
              onChange={(e) => setNecesidad(e.target.value)}
              className="border p-2 w-full rounded text-black bg-white"
              required
            />
          </div>
          
                      <div className="grid gap-2">
                            <Label htmlFor="categoria">Categoria</Label>
                            <select
                              id="categoria"
                              required
                              value={categoria}
                              onChange={(e) => setCategoria(e.target.value)}
                              className="border p-2 w-full rounded text-black bg-white"
                            >
                              <option value="">Seleccione categoria</option>
                              <option value="Programado">Programado</option>
                              <option value="Urgente">Urgente</option>
                             
                            </select>
                      </div>

           <div className="grid gap-2">
                            <Label htmlFor="solicita">Solicita</Label>
                            <div className="relative">
                              <input
                                id="solicita"
                                type="text"
                                value={solicita}
                                readOnly
                                className={`border p-2 w-full rounded text-black ${
                                  loadingNombre 
                                    ? 'bg-gray-50 cursor-wait' 
                                    : 'bg-gray-100 cursor-not-allowed'
                                }`}
                                placeholder={loadingNombre ? "Cargando nombre..." : "Nombre del usuario"}
                              />
                              {loadingNombre && (
                                <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                                </div>
                              )}
                            </div>
                            <p className="text-xs text-gray-500 mt-1">
                              💡 El nombre se carga automáticamente desde tu perfil de usuario
                            </p>
            </div>
                  <div className="grid gap-2">
                    <Label htmlFor="sector">Sector</Label>
                    <select
                      id="sector"
                      required
                      value={sector}
                      onChange={(e) => setSector(e.target.value)}
                      className="border p-2 w-full rounded text-black bg-white"
                    >
                      <option value="">Seleccione un sector</option>
                      <option value="Panol Cardales">Panol Cardales</option>
                      <option value="Panol Gascon">Panol Gascon</option>
                      <option value="Vidrio">Vidrio</option>
                      <option value="Pvc">Pvc</option>
                      <option value="Perf. Aluminio">Perf. Aluminio</option>
                      <option value="Administracion">Administración</option>
                      <option value="Compras">Compras</option>
                       
                    </select>
                  </div>

                   <div className="grid gap-2">
                    <Label htmlFor="aprueba">Aprueba</Label>
                    <select
                      id="aprueba"
                      required
                      value={aprueba}
                      onChange={(e) => setAprueba(e.target.value)}
                      className="border p-2 w-full rounded text-black bg-white"
                    >
                      <option value="">Seleccione responsable de area</option>
                      <option value="Juan S.">Juan S.</option>
                      <option value="Luciana L.">Luciana L.</option>
                      <option value="Eduardo S.">Eduardo S.</option>
                      <option value="Pedro S.">Pedro S.</option>
                      <option value="Sofia S.">Sofia S.</option>
                      <option value="Carolina S.">Carolina S.</option>
                     
                    </select>
              </div>

              <div>
                <label className="text-black">Observación General</label>
                <input
                  type="text"
                  value={observ}
                  onChange={(e) => setObserv(e.target.value)}
                  className="border p-2 w-full rounded text-black bg-white"
                  placeholder="Observación general del pedido"
                />
              </div>

              <div>
                <label className="text-black">Número de OC</label>
                <input
                  type="text"
                  value={numeroOc}
                  onChange={(e) => setNumeroOc(e.target.value)}
                  className="border p-2 w-full rounded text-black bg-white"
                  placeholder="Número de orden de compra (opcional)"
                />
              </div>

              <div>
                <label className="text-black">Proveedor Seleccionado</label>
                <input
                  type="text"
                  value={proveedorSeleccionado}
                  onChange={(e) => setProveedorSeleccionado(e.target.value)}
                  className="border p-2 w-full rounded text-black bg-white"
                  placeholder="Proveedor seleccionado (opcional)"
                />
              </div>

          
        </div>

        <div className="border-t pt-4">
          <h3 className="font-semibold mb-2">Documento</h3>
          <input
            ref={documentoInputRef}
            type="file"
            accept={DOCUMENTO_PEDIDO_ACCEPT}
            onChange={(e) => {
              handleSeleccionarDocumento(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
            className="border p-2 w-full rounded text-black bg-white file:mr-3 file:rounded file:border-0 file:bg-slate-600 file:px-3 file:py-1 file:text-white"
          />
          <p className="text-xs text-gray-500 mt-1">
            PDF o JPG. Máximo 15 MB. Se guarda en el storage de presupuestos.
          </p>
          {documentoFile && (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {documentoPreviewUrl ? (
                <img
                  src={documentoPreviewUrl}
                  alt={documentoFile.name}
                  className="h-16 w-16 rounded border border-gray-200 object-cover"
                />
              ) : (
                <span className="rounded border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-600">
                  PDF
                </span>
              )}
              <span className="text-sm text-black">{documentoFile.name}</span>
              <button
                type="button"
                onClick={limpiarDocumento}
                className="rounded bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700"
              >
                Quitar
              </button>
            </div>
          )}
        </div>

        {/* 🔍 Búsqueda por código o palabra */}
        <div className="border-t pt-4">
          <h3 className="font-semibold mb-2">Agregar Artículo</h3>
          <input
            type="text"
            value={codigoArticulo}
            onChange={(e) => setCodigoArticulo(e.target.value)}
            className="border p-2 w-full rounded text-black bg-white"
            placeholder="Código o palabra del artículo"
          />
          {buscandoArticulo && (
            <p className="mt-2 text-sm text-gray-500">Buscando...</p>
          )}
          {!articuloEncontrado && resultadosBusqueda.length > 0 && (
            <ul className="mt-2 max-h-56 overflow-y-auto rounded border bg-white">
              {resultadosBusqueda.map((art) => (
                <li key={art.codint}>
                  <button
                    type="button"
                    onClick={() => elegirArticulo(art)}
                    className="w-full px-3 py-2 text-left text-sm text-black hover:bg-gray-100"
                  >
                    <span className="font-mono text-xs text-gray-500">{art.codint}</span>
                    <span className="mt-0.5 block font-medium">{art.articulo}</span>
                    {art.descripcion?.trim() ? (
                      <span className="block text-xs text-gray-600">{art.descripcion}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!buscandoArticulo &&
            !articuloEncontrado &&
            codigoArticulo.trim().length >= 2 &&
            resultadosBusqueda.length === 0 && (
              <p className="mt-2 text-sm text-gray-500">No hay artículos con esa búsqueda.</p>
            )}

          {articuloEncontrado && (
            <div className="mt-2 p-3 border rounded bg-gray-50">
              <p><strong>Código:</strong> {articuloEncontrado.codint}</p>
              <p><strong>Artículo:</strong> {articuloEncontrado.articulo}</p>
              <p><strong>Descripción:</strong> {articuloEncontrado.descripcion}</p>
              <p className="font-bold text-red-600">
                Presentacion: {articuloEncontrado.presentacion?.trim() ? articuloEncontrado.presentacion : "-"}
              </p>
              <p><strong>Proveedor sugerido:</strong> {articuloEncontrado.provsug}</p>
              <p><strong>Cod. prov. sug.:</strong> {articuloEncontrado.codprovsug?.trim() ? articuloEncontrado.codprovsug : "-"}</p>
              <p><strong>Precio:</strong> {textoPrecioCatalogo(articuloEncontrado.costunit)}</p>
              <p><strong>Descuento:</strong> {textoDescuentoCatalogo(articuloEncontrado.descuento)}</p>
              <p><strong>Divisa:</strong> {articuloEncontrado.divisa?.trim() || "-"}</p>
              <p><strong>Último proveedor:</strong> {articuloEncontrado.ultimo_prov?.trim() || "-"}</p>
              <p className="text-xs text-gray-600">
                Al guardar el pedido, este precio, descuento, divisa y último proveedor se cargan solo en Proveedor 1. Los otros proveedores quedan vacíos.
              </p>

            <div className="mt-2 flex flex-col gap-2">
  {/* Existencia */}
  <div className="flex flex-col">
    <label className="text-black mb-1">Existencia:</label>
    <input
      type="number"
      min={0}
      value={existenciaEditada}
      onChange={(e) => setExistenciaEditada(parseInt(e.target.value) || 0)}
      className="border p-2 rounded text-black bg-white"
    />
  </div>

  {/* Cantidad */}
  <div className="flex flex-col">
    <label className="text-black mb-1">Cantidad:</label>
    <input
      type="number"
      min={1}
      value={cant}
      onChange={(e) => setCant(parseInt(e.target.value))}
      className="border p-2 rounded text-black bg-white"
    />
  </div>

  {/* Observación */}
  <div className="flex flex-col">
    <label className="text-black mb-1">Observ:</label>
    <input
      type="text"
      value={observacion}
      onChange={(e) => setObservacion(e.target.value)}
      className="border p-2 rounded text-black bg-white"
    />
  </div>

  <div className="flex flex-col">
    <label className="text-black mb-1">Imágenes de referencia</label>
    <input
      ref={imagenInputRef}
      type="file"
      accept={ARTICULO_IMAGEN_ACCEPT}
      multiple
      onChange={(e) => {
        handleSeleccionarImagenes(e.target.files);
        e.target.value = "";
      }}
      className="border p-2 rounded text-black bg-white file:mr-3 file:rounded file:border-0 file:bg-slate-600 file:px-3 file:py-1 file:text-white"
    />
    <p className="text-xs text-gray-500 mt-1">
      JPG, PNG o WEBP. Hasta {ARTICULO_IMAGEN_MAX_POR_ARTICULO} imágenes por artículo (máx. 8 MB c/u). Se guardan en el storage de presupuestos.
    </p>
    {imagenesPendientes.length > 0 && (
      <div className="mt-2 flex flex-wrap gap-2">
        {imagenesPendientes.map((img) => (
          <div key={img.id} className="relative">
            <img
              src={img.previewUrl}
              alt={img.file.name}
              className="h-16 w-16 rounded border border-gray-200 object-cover"
            />
            <button
              type="button"
              onClick={() => handleQuitarImagenPendiente(img.id)}
              className="absolute -right-1 -top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-xs font-bold text-white hover:bg-red-700"
              aria-label={`Quitar ${img.file.name}`}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    )}
  </div>

  {/* Botón */}
  <button
    type="button"
    onClick={handleAgregarArticulo}
    className="bg-green-600 text-white px-3 py-1 rounded hover:bg-green-700 mt-2"
  >
    ➕ Agregar Artículo
  </button>
</div>



            </div>
          )}
        </div>

        {/* Lista de artículos agregados */}
        {articulosSeleccionados.length > 0 && (
          <div className="mt-4">
            <h4 className="font-semibold mb-2">Artículos seleccionados:</h4>
            <table className="w-full border">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border p-2">Código</th>
                  <th className="border p-2">Artículo</th>
                  <th className="border p-2">Descripción</th>
                  <th className="border p-2">Presentacion</th>
                  <th className="border p-2">Cod. prov. sug.</th>
                  <th className="border p-2">Existencia</th>
                  <th className="border p-2">Observ</th>
                  <th className="border p-2">Cantidad</th>
                  <th className="border p-2">Imágenes</th>
                  <th className="border p-2">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {articulosSeleccionados.map((a) => (
                  <tr key={a.codint}>
                    <td className="border p-2">{a.codint}</td>
                    <td className="border p-2">{a.articulo}</td>
                    <td className="border p-2">{a.descripcion?.trim() ? a.descripcion : "-"}</td>
                    <td className="border p-2 font-bold text-red-600">
                      {a.presentacion?.trim() ? a.presentacion : "-"}
                    </td>
                    <td className="border p-2">{a.codprovsug?.trim() ? a.codprovsug : "-"}</td>
                    <td className="border p-2">{a.existencia}</td>
                    <td className="border p-2">{a.observacion}</td>
                    <td className="border p-2">{a.cant}</td>
                    <td className="border p-2">
                      {a.imagenesLocales.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {a.imagenesLocales.map((img) => (
                            <img
                              key={img.id}
                              src={img.previewUrl}
                              alt={img.file.name}
                              className="h-10 w-10 rounded border border-gray-200 object-cover"
                            />
                          ))}
                        </div>
                      ) : (
                        <span className="text-gray-400">Sin imágenes</span>
                      )}
                    </td>
                    <td className="border p-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleEliminarArticulo(a.codint)}
                        className="bg-red-600 text-white px-2 py-1 rounded hover:bg-red-700"
                      >
                        ❌ Eliminar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

       <div className="flex justify-center gap-4 mt-6">
            
              <Button type="submit"  disabled={loading} className="w-full bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700" >
                {loading ? "Cargando..." : "Crear pedido"}
              </Button>
    </div>
       
      </form>
    </div>
  );
}
