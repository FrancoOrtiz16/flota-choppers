import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// Plantillas de mensajes de WhatsApp. El texto lo edita Administración en Configuración;
// aquí se define dónde se usa cada una y qué variables admite (con un ejemplo para la vista previa).
export const PLANTILLAS = [
  {
    clave: "contacto_chopper", titulo: "Contactar a un chopper", donde: "Flota y ficha del chopper",
    variables: { nombre: "María Pérez", codigo: "MC-012" },
  },
  {
    clave: "tiempos_chopper", titulo: "Enlace de tiempos y pedidos", donde: "Flota → perfil del chopper → Pedidos y tiempos → Enlace para el chopper",
    variables: { nombre: "María Pérez", enlace: "https://…/mis-tiempos/…" },
  },
  {
    clave: "cobro_deuda", titulo: "Cobro de deuda", donde: "Cobranza (Por cobrar y Deudas) y ficha del chopper → Cobrar por WhatsApp",
    variables: { nombre: "María Pérez", codigo: "D-004", concepto: "Bolso", cuotas_pendientes: "3", saldo: "$15,00", proxima_cuota: "25/11/2026" },
  },
  {
    clave: "feedback", titulo: "Feedback de desempeño", donde: "Feedback → Generar feedback (el texto se puede ajustar antes de enviar)",
    variables: {
      nombre: "María Pérez", desde: "01/09/2026", hasta: "30/09/2026", pedidos: "124",
      detalle: "Entrega al cliente: 18,2 min en promedio para 3,1 km; lo esperado era 19,0 min.", comentarios: "Comentario recibido: ¡Muy amable!",
    },
  },
  {
    clave: "contacto_candidato", titulo: "Contactar a un candidato", donde: "Reclutamiento → ficha del candidato",
    variables: { nombre: "José Rodríguez", zona: "Caracas", etapa: "Entrevista" },
  },
  {
    clave: "entrevista_candidato", titulo: "Invitación a la entrevista", donde: "Reclutamiento → lista o ficha del candidato (al citarlo a la entrevista, también desde Propuesta)",
    variables: { nombre: "José Rodríguez", zona: "Caracas", fecha: "lunes 6 de octubre", hora: "10:00 a. m." },
  },
  {
    clave: "reagendar_entrevista_candidato", titulo: "Entrevista reagendada", donde: "Reclutamiento → al darle nueva fecha a un candidato en «Reagendar entrevista» o cambiar la hora de su entrevista",
    variables: { nombre: "José Rodríguez", zona: "Caracas", fecha: "jueves 9 de octubre", hora: "11:00 a. m." },
  },
  {
    clave: "capacitacion_candidato", titulo: "Invitación a la capacitación", donde: "Reclutamiento → ficha del candidato (cuando tiene fecha de capacitación)",
    variables: { nombre: "José Rodríguez", zona: "Caracas", fecha: "martes 7 de octubre", hora: "9:00 a. m." },
  },
  {
    clave: "entrega_documentos", titulo: "Enlace para entregar documentos", donde: "Reclutamiento → ficha de un candidato aprobado",
    variables: { nombre: "José Rodríguez", faltan: "RIF, RCV", enlace: "https://…/entrega/…" },
  },
  {
    clave: "contacto_proveedor", titulo: "Contactar a un proveedor", donde: "Uniformes → Proveedores",
    variables: { contacto: "Carlos", proveedor: "Textiles Caracas" },
  },
  {
    clave: "reponer_stock", titulo: "Avisar stock bajo", donde: "Stock → Stock por chopper y ficha del chopper (cuando le queda poco)",
    variables: { nombre: "María Pérez", producto: "Bolsa", disponible: "4", tope: "30", faltan: "26" },
  },
  {
    clave: "encuesta_cliente", titulo: "Encuesta a clientes sin compras", donde: "Investigación de clientes → Clientes → WhatsApp y Cola de envío",
    variables: { nombre: "Ana", enlace: "https://…/encuesta-cliente/…" },
  },
] as const;
export type ClavePlantilla = (typeof PLANTILLAS)[number]["clave"];

// Respaldo mientras cargan las plantillas (mismo texto que la migración inicial).
export const PLANTILLA_FEEDBACK_BASE = "Hola {nombre},\n\nEste es tu resumen del {desde} al {hasta}. Entregaste {pedidos} pedidos.\n\n{detalle}\n\n{comentarios}\n\nSigue cuidando los tiempos en cada paso y mantén la comunicación con el cliente. ¡Gracias por tu trabajo!\n\n{firma}";

// Disponibles en todas las plantillas.
export const VARIABLES_EMPRESA = ["empresa", "firma"] as const;

export type AjustesWhatsApp = { empresa: string; firma: string };
export type ConfigWhatsApp = { ajustes: AjustesWhatsApp; plantillas: Record<string, string> };

export function useConfigWhatsApp(habilitado = true) {
  return useQuery({
    queryKey: ["whatsapp", "config"],
    enabled: habilitado,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<ConfigWhatsApp> => {
      const [ajustes, plantillas] = await Promise.all([
        supabase.from("whatsapp_ajustes").select("empresa, firma").eq("id", 1).maybeSingle(),
        supabase.from("whatsapp_plantillas").select("clave, texto"),
      ]);
      if (ajustes.error) throw ajustes.error;
      if (plantillas.error) throw plantillas.error;
      return {
        ajustes: ajustes.data ?? { empresa: "Choppi", firma: "" },
        plantillas: Object.fromEntries((plantillas.data ?? []).map((p) => [p.clave, p.texto])),
      };
    },
  });
}

// Reemplaza {variable} por su valor (un dato que falta se muestra como «—»; un texto vacío, vacío).
// Las variables desconocidas quedan a la vista para que se note el error.
// Una firma vacía no deja líneas en blanco al final.
export function armarMensaje(plantilla: string, variables: Record<string, string | number | null | undefined>, ajustes?: AjustesWhatsApp) {
  const valores: Record<string, string> = { empresa: ajustes?.empresa ?? "", firma: ajustes?.firma ?? "" };
  for (const [k, v] of Object.entries(variables)) valores[k] = v == null ? "—" : String(v);
  return plantilla
    .replace(/\{(\w+)\}/g, (todo, nombre: string) => (nombre in valores ? (valores[nombre] ?? "") : todo))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function variablesDesconocidas(plantilla: string, clave: string): string[] {
  const def = PLANTILLAS.find((p) => p.clave === clave);
  const validas = new Set<string>([...VARIABLES_EMPRESA, ...Object.keys(def?.variables ?? {})]);
  return [...new Set([...plantilla.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? ""))].filter((v) => !validas.has(v));
}

// Número en formato internacional sin «+». Los venezolanos (0414…, 414…) se convierten a 58414…
export function numeroWhatsApp(telefono: string | null | undefined): string | null {
  let d = (telefono ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = "58" + d.slice(1);
  else if (d.length === 10 && d.startsWith("4")) d = "58" + d;
  return d.length >= 10 ? d : null;
}

export type ModoWhatsApp = "app" | "web";
export const enlaceWhatsApp = (modo: ModoWhatsApp, numero: string, texto: string) => {
  const q = `phone=${numero}${texto ? `&text=${encodeURIComponent(texto)}` : ""}`;
  return modo === "app" ? `whatsapp://send?${q}` : `https://web.whatsapp.com/send?${q}`;
};
