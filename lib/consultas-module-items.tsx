import { Package, PackageCheck, ShoppingCart } from "lucide-react";
import type { ComprasModuleItem } from "@/components/panels/compras-module-card";

const consultaArticulosItem: ComprasModuleItem = {
  href: "/auth/consultas/articulos-comprados",
  title: "Consulta por artículos",
  description: "Artículos comprados, entregados y pendientes",
  tone: "articulos",
  icon: <Package className="h-5 w-5" strokeWidth={1.75} aria-hidden />,
};

const consultaIngresosRecepcionesItem: ComprasModuleItem = {
  href: "/auth/consultas/ingresos-recepciones",
  title: "Consultar ingresos y recepciones",
  description: "Ingresos por artículo, con remito, factura y costos",
  tone: "ordenes",
  icon: <PackageCheck className="h-5 w-5" strokeWidth={1.75} aria-hidden />,
};

const consultaOrdenesCompraItem: ComprasModuleItem = {
  href: "/auth/consultas/ordenes-compra",
  title: "Consulta orden de compra",
  description: "Consulta y análisis de órdenes de compra",
  tone: "ordenes",
  icon: <ShoppingCart className="h-5 w-5" strokeWidth={1.75} aria-hidden />,
};

export const consultasModuleItems: ComprasModuleItem[] = [
  consultaArticulosItem,
  consultaIngresosRecepcionesItem,
  consultaOrdenesCompraItem,
];

const consultaIngresosRecepcionesPanolItem: ComprasModuleItem = {
  ...consultaIngresosRecepcionesItem,
  description: "Ingresos por artículo, con remito y factura",
};

export const panolConsultasModuleItems: ComprasModuleItem[] = [
  consultaIngresosRecepcionesPanolItem,
  consultaOrdenesCompraItem,
];
