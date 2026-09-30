// Envía a la base solo las filas de la hoja que son nuevas o cambiaron desde la última sincronización.
// Se usa en el servidor (sincronización automática) y en el navegador (carga manual del archivo).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { FilaCandidato } from "@/lib/reclutamiento-excel";

export type ResumenEnvio = { filas: number; nuevos: number; actualizados: number; retirados: number; ultimaFecha: string | null };

const PAGINA = 1000;
// Filas por llamada: mantiene cada petición pequeña aunque la primera sincronización traiga miles.
const LOTE = 400;

async function huella(fila: FilaCandidato): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(fila)));
  return [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function huellasGuardadas(db: SupabaseClient<Database>): Promise<Map<string, string | null>> {
  const mapa = new Map<string, string | null>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db.from("candidatos").select("clave, hash_excel").order("clave").range(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    for (const c of data) mapa.set(c.clave, c.hash_excel);
    if (data.length < PAGINA) return mapa;
  }
}

export async function enviarFilas(db: SupabaseClient<Database>, filas: FilaCandidato[]): Promise<ResumenEnvio> {
  // Si una persona aparece varias veces, vale su fila más abajo en la hoja (la más reciente).
  const porClave = new Map<string, FilaCandidato>();
  for (const f of filas) {
    const previa = porClave.get(f.clave);
    if (!previa || f.fila_excel > previa.fila_excel) porClave.set(f.clave, f);
  }
  const unicas = [...porClave.values()];
  const claves = unicas.map((f) => f.clave);
  const ultimaFecha = unicas.reduce<string | null>((max, f) => (f.fecha_registro && (!max || f.fecha_registro > max) ? f.fecha_registro : max), null);

  const [guardadas, conHuella] = await Promise.all([
    huellasGuardadas(db),
    Promise.all(unicas.map(async (f) => ({ ...f, hash: await huella(f) }))),
  ]);
  const cambiadas = conHuella.filter((f) => guardadas.get(f.clave) !== f.hash);

  const total: ResumenEnvio = { filas: claves.length, nuevos: 0, actualizados: 0, retirados: 0, ultimaFecha };
  // Siempre al menos una llamada: aunque nada cambie, actualiza «fuera del Excel» y la hora de la última revisión.
  for (let i = 0; i === 0 || i < cambiadas.length; i += LOTE) {
    const { data, error } = await db.rpc("sincronizar_candidatos", {
      _filas: cambiadas.slice(i, i + LOTE) as never, _claves: claves, ...(ultimaFecha ? { _ultima_fecha: ultimaFecha } : {}),
    });
    if (error) throw new Error(error.message);
    const r = data as { nuevos: number; actualizados: number; retirados: number };
    total.nuevos += r.nuevos; total.actualizados += r.actualizados; total.retirados += r.retirados;
  }
  return total;
}
