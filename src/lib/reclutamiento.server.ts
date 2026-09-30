// Descarga la hoja configurada en Reclutamiento y la vuelca en la base de datos.
// Solo servidor: la usan el botón «Sincronizar» (cliente con la sesión del usuario, bajo RLS) y el cron (service_role).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { MAX_BYTES, enlaceDescarga, interpretarHoja } from "@/lib/reclutamiento-excel";

export type ResultadoSincronizacion =
  | { estado: "ok"; filas: number; nuevos: number; actualizados: number; retirados: number; sinNombre: number }
  | { estado: "omitida"; motivo: string }
  | { estado: "error"; mensaje: string };

// Evita descargar la hoja en cada visita: basta con una vez cada pocos minutos.
const MINUTOS_VIGENCIA = 2;

async function descargar(url: string): Promise<Uint8Array> {
  const res = await fetch(enlaceDescarga(url), { redirect: "follow", signal: AbortSignal.timeout(20_000), headers: { accept: "*/*" } });
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    throw new Error("No se pudo abrir la hoja. Compártela como «Cualquier persona con el enlace puede ver».");
  }
  if (!res.ok) throw new Error(`La hoja respondió con error ${res.status}.`);
  const largo = Number(res.headers.get("content-length") ?? 0);
  if (largo > MAX_BYTES) throw new Error("La hoja supera los 10 MB.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) throw new Error("La hoja supera los 10 MB.");
  return bytes;
}

export async function sincronizarDesdeFuente(
  db: SupabaseClient<Database>,
  opciones: { soloSiVencida?: boolean; ignorarPausa?: boolean } = {},
): Promise<ResultadoSincronizacion> {
  const { data: fuente, error } = await db.from("reclutamiento_fuente").select("*").eq("id", 1).maybeSingle();
  if (error) return { estado: "error", mensaje: error.message };
  if (!fuente?.url.trim()) return { estado: "omitida", motivo: "Aún no hay una hoja conectada." };
  if (!fuente.activa && !opciones.ignorarPausa) return { estado: "omitida", motivo: "La sincronización automática está pausada." };
  if (opciones.soloSiVencida && fuente.ultima_sincronizacion
      && Date.now() - new Date(fuente.ultima_sincronizacion).getTime() < MINUTOS_VIGENCIA * 60_000) {
    return { estado: "omitida", motivo: "Sincronizada hace menos de 2 minutos." };
  }

  try {
    const lectura = interpretarHoja(await descargar(fuente.url));
    if (!lectura.filas.length) throw new Error("La hoja no tiene filas con nombre de candidato.");
    const { data, error: rpcError } = await db.rpc("sincronizar_candidatos", { _filas: lectura.filas as never });
    if (rpcError) throw new Error(rpcError.message);
    const r = data as { filas: number; nuevos: number; actualizados: number; retirados: number };
    return { estado: "ok", ...r, sinNombre: lectura.sinNombre };
  } catch (e) {
    const mensaje = e instanceof Error ? (e.name === "TimeoutError" ? "La hoja tardó demasiado en responder." : e.message) : "Error desconocido";
    await db.rpc("registrar_error_sincronizacion", { _mensaje: mensaje });
    return { estado: "error", mensaje };
  }
}
