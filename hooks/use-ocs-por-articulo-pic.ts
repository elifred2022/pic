"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  fetchOcsListaPic,
  fetchOcsPorIndicePic,
  type OcArticuloPic,
  type OrigenPicOrden,
} from "@/lib/oc-por-articulo-pic";

export function useOcsPorArticuloPic(
  origen: OrigenPicOrden,
  pedidoId: string | number | null | undefined
) {
  const [porIndice, setPorIndice] = useState<Map<number, OcArticuloPic[]>>(new Map());
  const id = pedidoId == null || pedidoId === "" ? null : String(pedidoId);

  useEffect(() => {
    if (!id) {
      setPorIndice(new Map());
      return;
    }

    const supabase = createClient();
    let cancelado = false;
    void fetchOcsPorIndicePic(supabase, origen, id)
      .then((mapa) => {
        if (!cancelado) setPorIndice(mapa);
      })
      .catch((err) => {
        console.error("Error cargando órdenes del PIC:", err);
        if (!cancelado) setPorIndice(new Map());
      });

    return () => {
      cancelado = true;
    };
  }, [origen, id]);

  return porIndice;
}

export function useOcsListaPic(origen: OrigenPicOrden) {
  const [porPedido, setPorPedido] = useState<Map<string, Map<number, OcArticuloPic[]>>>(
    () => new Map()
  );

  useEffect(() => {
    const supabase = createClient();
    let cancelado = false;
    void fetchOcsListaPic(supabase, origen)
      .then((mapa) => {
        if (!cancelado) setPorPedido(mapa);
      })
      .catch((err) => {
        console.error("Error cargando órdenes de la lista de PIC:", err);
        if (!cancelado) setPorPedido(new Map());
      });

    return () => {
      cancelado = true;
    };
  }, [origen]);

  return porPedido;
}
