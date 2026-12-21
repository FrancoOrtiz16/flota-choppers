import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Debt = Database["public"]["Views"]["debts_resumen"]["Row"];
export type Order = Database["public"]["Views"]["orders_tiempos"]["Row"];
export const useChoppers = () => useQuery({ queryKey: ["choppers", "all"], queryFn: async () => { const {data,error}=await supabase.from("choppers_resumen").select("*").order("nombre"); if(error) throw error; return data; } });
export const useDebts = () => useQuery({ queryKey: ["debts"], queryFn: async () => { const {data,error}=await supabase.from("debts_resumen").select("*").order("created_at",{ascending:false}); if(error) throw error; return data; } });
export const usePayments = () => useQuery({ queryKey: ["payments"], queryFn: async () => { const {data,error}=await supabase.from("movimientos_abonos").select("*").order("fecha",{ascending:false}).order("created_at", { ascending: false }).order("id", { ascending: false }); if(error) throw error; return data; } });
export const useOrders = () => useQuery({ queryKey: ["orders"], queryFn: async () => { const {data,error}=await supabase.from("orders_tiempos").select("*").eq("es_prueba",false).order("creado_at",{ascending:false}).limit(1000); if(error) throw error; return data; } });
export const useModeloEntrega = () => useQuery({ queryKey: ["modelo_entrega"], queryFn: async () => { const {data,error}=await supabase.from("modelo_entrega").select("*"); if(error) throw error; return data; } });
// Estado de la entrega al cliente frente a lo esperado por distancia (vista orders_tiempos). Reemplaza el máximo fijo cuando existe.
// Puntualidad de programados (orders_tiempos.estado_puntualidad), con los límites de Configuración.
export const COLOR_PUNTUALIDAD: Record<string,string> = { "A tiempo":"text-state-activo", "Tarde leve":"text-state-inactivo", "Tarde":"font-bold text-state-error" };
export const colorEntrega: Record<string,string> = { "A tiempo":"text-state-activo", "Aceptable":"text-state-inactivo", "Retraso":"font-bold text-state-error", "Revisar datos":"italic text-muted-foreground" };
export const STAGES = [
 {key:"espera_asignacion",name:"Espera de asignación"},{key:"llegada_comercio",name:"Llegada al comercio"},{key:"seleccion_productos",name:"Selección de productos"},{key:"caja_pago",name:"Caja / pago"},{key:"entrega_cliente",name:"Entrega al cliente"}
] as const;
// Estándar del minuto por producto (time_standards.etapa), configurable junto a las etapas.
export const ESTANDAR_POR_PRODUCTO = { key: "min_por_producto", name: "Tiempo por producto" } as const;
// Semáforo frente al estándar: hasta la meta, verde; entre la meta y el máximo, amarillo (cerca, con margen de mejora);
// por encima del máximo, rojo. Sin máximo, el rojo empieza en meta +25 %; sin meta, solo se marca lo que pasa el máximo.
export function colorTiempo(valor: number | null | undefined, estandar?: { meta_min: number | null; maximo_min: number | null } | null) {
  if (valor == null || !estandar) return "";
  const meta = estandar.meta_min == null ? null : Number(estandar.meta_min);
  const max = estandar.maximo_min != null ? Number(estandar.maximo_min) : meta != null ? meta * 1.25 : null;
  if (max != null && valor > max) return "font-bold text-state-error";
  if (meta == null) return "";
  return valor <= meta ? "text-state-activo" : "text-state-inactivo";
}
// Selección de productos: depende del tamaño del pedido, así que se juzga por el minuto por producto (mismo color que «Min / producto»).
// Solo si el pedido no trae cantidad de productos se usa el estándar fijo de la etapa.
export function colorSeleccion(minPorProducto: number | null | undefined, seleccion: number | null | undefined, porProducto?: Parameters<typeof colorTiempo>[1], etapa?: Parameters<typeof colorTiempo>[1]) {
  return minPorProducto != null ? colorTiempo(minPorProducto, porProducto) : colorTiempo(seleccion, etapa);
}
// Entrega frente a lo esperado para su distancia (modelo_entrega): hasta lo esperado, verde; hasta esperado × margen, amarillo; más, rojo.
export function colorEntregaDistancia(real: number | null | undefined, esperado: number | null | undefined, margen: number | null | undefined) {
  if (real == null || esperado == null || esperado <= 0) return "";
  if (real <= esperado) return "text-state-activo";
  return real <= esperado * (margen ?? 1.3) ? "text-state-inactivo" : "font-bold text-state-error";
}
export const average = (values:(number|null|undefined)[]) => { const valid=values.filter((v):v is number=>v!=null&&Number.isFinite(v)); return valid.length ? valid.reduce((a,b)=>a+b,0)/valid.length : null; };
export function downloadCsv(filename:string, rows:Record<string,unknown>[]) { if(!rows.length) return; const keys=Object.keys(rows[0] ?? {}); const esc=(v:unknown)=>{ let s=String(v??""); if(/^[=+\-@\t\r]/.test(s)) s="'"+s; return `"${s.replaceAll('"','""')}"`; }; const text='\uFEFF'+[keys.map(esc).join(','),...rows.map(r=>keys.map(k=>esc(r[k])).join(','))].join('\r\n'); const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})); const a=document.createElement('a'); a.href=url; a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000); }
export const isoToday=()=>new Date().toLocaleDateString("en-CA",{timeZone:"America/Caracas"});
// Fase 4: catálogos de Bolsos y Deudas (mismos valores que los CHECK de debts y payments).
export const CONCEPTO_KIT = "Kit de equipamiento";
export const CONCEPTOS_DEUDA = ["Bolso","Camisa","Chaqueta","Adelanto","Daño a mercancía","Merma de stock","Otro"] as const;
// El bolso (mochila de reparto) es solo de motos; los carros tienen el resto de conceptos y no llevan estado del bolso.
export const conceptosPara = (vehiculo: string | null | undefined) => vehiculo === "Carro" ? CONCEPTOS_DEUDA.filter((c) => c !== "Bolso") : CONCEPTOS_DEUDA;
export const ESTADOS_BOLSO = ["Tiene bolso nuevo","Tiene bolso viejo","Tiene bolso propio","Dar bolso nuevo","Devolver bolso viejo","Bolso devuelto"] as const;
export const METODOS_PAGO = ["Pago Móvil","Transferencia","Zelle","Binance","Efectivo","Descuento de pago"] as const;
export const ESTADOS_DEUDA = ["Pendiente","Pagado","Saldada por devolución","Retirado con deuda","Sin plan de pago"] as const;
export const estadoDeudaClase: Record<string,string> = { "Pendiente":"bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30", "Pagado":"bg-state-activo/15 text-state-activo border-state-activo/30", "Saldada por devolución":"bg-state-activo/15 text-state-activo border-state-activo/30", "Retirado con deuda":"bg-state-error/15 text-state-error border-state-error/30", "Sin plan de pago":"bg-state-retirado/15 text-state-retirado border-state-retirado/30" };
// Filtro predeterminado de la pantalla de deudas: solo las que todavía deben algo.
export const FILTRO_DEUDAS_ACTIVAS = "Deudas activas";
export const deudaActiva = (d: Debt) => d.estado_deuda !== "Pagado" && d.estado_deuda !== "Saldada por devolución" && Number(d.saldo) > 0;
export function traducirErrorDeuda(msg: string) {
  if (/El abono supera|Las cuotas previas|Solo administración|Solo se admiten deudas|Solo se puede anular/.test(msg)) return msg + ".";
  if (msg.includes("payments_void_reason")) return "Indica el motivo de la anulación.";
  if (msg.includes("row-level security")) return "No tienes permiso para esta acción.";
  return "No se pudo guardar. Revisa los datos e intenta de nuevo.";
}
