import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type CorreoPlantilla = Database["public"]["Tables"]["correo_plantillas"]["Row"];
export type CorreoEnvio = Database["public"]["Tables"]["correo_envios"]["Row"];
export type AdjuntoCorreo = { path: string; nombre: string; bytes?: number };

export const MAX_ADJUNTOS_MB = 25;
export const CORREO_REMITENTE = "soporte@choppiapp.com";

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
export const esCorreo = (t: string) => EMAIL.test(t.trim());
// «a@x.com, b@y.com; c@z.com» → ["a@x.com", "b@y.com", "c@z.com"]
export const separarCorreos = (texto: string) =>
  texto
    .split(/[\s,;]+/)
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);

// Reemplaza {nombre}, {cedula}… con los datos de la persona; las llaves sin dato quedan tal cual para verlas.
export const rellenarLlaves = (texto: string, valores: Record<string, string>) =>
  texto.replace(/\{([a-z0-9_-]+)\}/gi, (llave, campo: string) => valores[campo] || llave);

export const tamano = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function usePlantillasCorreo(enabled = true) {
  return useQuery({
    queryKey: ["correo_plantillas"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("correo_plantillas").select("*").order("nombre");
      if (error) throw error;
      return data;
    },
  });
}

// Historial de correos enviados (los más recientes primero).
export function useCorreosEnviados() {
  return useQuery({
    queryKey: ["correo_envios"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("correo_envios")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });
}
