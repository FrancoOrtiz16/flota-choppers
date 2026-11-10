// Comercios: la ficha la crea la base para cada comercio de los pedidos o el staff a mano; las métricas las calcula metricas_comercios.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Comercio = Database["public"]["Tables"]["comercios"]["Row"];
export type MetricaComercio = Database["public"]["Functions"]["metricas_comercios"]["Returns"][number];
export const ZONAS_COMERCIO = ["Caracas", "Guarenas-Guatire"] as const;
// Con menos pedidos con fill rate en el rango, el % no alcanza para alertar ni para el ranking.
export const MIN_PEDIDOS_FILL = 3;

export const useComercios = () => useQuery({
  queryKey: ["comercios"],
  queryFn: async () => {
    const { data, error } = await supabase.from("comercios").select("*").order("nombre");
    if (error) throw error;
    return data;
  },
});

export const useMetricasComercios = (desde: string, hasta: string) => useQuery({
  queryKey: ["comercios", "metricas", desde, hasta],
  enabled: !!desde && !!hasta && desde <= hasta,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("metricas_comercios", { _desde: desde, _hasta: hasta });
    if (error) throw error;
    return data ?? [];
  },
});

// Ficha por nombre exacto del pedido (para mostrar sus notas en el diálogo del pedido).
export const useComercioPorNombre = (nombre: string) => useQuery({
  queryKey: ["comercios", "nombre", nombre],
  enabled: nombre.trim().length > 0,
  queryFn: async () => {
    const { data, error } = await supabase.from("comercios").select("*").eq("nombre", nombre.trim()).maybeSingle();
    if (error) throw error;
    return data;
  },
});

// % de las tardanzas del comercio justificadas por cola en caja o falta de stock (lo que depende del comercio).
export const pctJustificadasComercio = (m: Pick<MetricaComercio, "tardanzas" | "justificadas_cola" | "justificadas_stock">) =>
  m.tardanzas ? ((m.justificadas_cola + m.justificadas_stock) / m.tardanzas) * 100 : null;

// Nombre para comparar: sin mayúsculas, acentos ni espacios repetidos («Plaza's  Valle arriba» ≈ «Plaza's Valle Arriba»).
const clave = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

// Nombres pegados (uno por línea) frente a las fichas que ya existen: los nuevos se agregan tal cual (sin espacios
// al borde, como el trigger de los pedidos); los idénticos se saltan; los que solo difieren en mayúsculas, acentos o
// espacios se agregan, pero se avisan por si son el mismo comercio escrito distinto.
export function nombresComercios(texto: string, existentes: Pick<Comercio, "nombre">[]) {
  const exactos = new Set(existentes.map((c) => c.nombre));
  const porClave = new Map(existentes.map((c) => [clave(c.nombre), c.nombre]));
  const nuevos: string[] = [], repetidos: string[] = [], parecidos: { nuevo: string; existente: string }[] = [];
  for (const nombre of new Set(texto.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l !== "Sin comercio"))) {
    if (exactos.has(nombre)) { repetidos.push(nombre); continue; }
    nuevos.push(nombre);
    const existente = porClave.get(clave(nombre));
    if (existente) parecidos.push({ nuevo: nombre, existente });
  }
  return { nuevos, repetidos, parecidos };
}
