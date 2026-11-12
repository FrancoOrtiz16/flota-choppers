import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { respuestaClienteSchema } from "@/lib/investigacion-clientes";
import { clienteAnonimo } from "@/lib/zona-operativa.functions";

// Sin sesión: el enlace personal (/encuesta-cliente/<token>) es la autorización. Con la clave pública (anon) la base
// solo deja leer el primer nombre del cliente de ese enlace y guardar su respuesta validada (sin acceso a las tablas).
const NO_VALIDO = "Este enlace no es válido o ya no está activo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const leerEncuestaCliente = createServerFn({ method: "POST" })
  .inputValidator((v) => z.object({ token: z.string().max(100) }).parse(v))
  .handler(async ({ data }) => {
    if (!UUID.test(data.token)) throw new Error(NO_VALIDO);
    const { data: e, error } = await clienteAnonimo().rpc("leer_encuesta_cliente", { _token: data.token });
    if (error) throw new Error("No se pudo abrir la encuesta. Intenta de nuevo en unos minutos.");
    if (!e) throw new Error(NO_VALIDO);
    return z.object({ nombre: z.string(), respondida: z.boolean() }).parse(e);
  });

export const responderEncuestaCliente = createServerFn({ method: "POST" })
  .inputValidator((v) => respuestaClienteSchema.parse(v))
  .handler(async ({ data }) => {
    const { data: r, error } = await clienteAnonimo().rpc("responder_encuesta_cliente", {
      _token: data.token, _motivo: data.motivo, _faltantes: data.faltantes, _intencion: data.intencion, _comentario: data.comentario,
    });
    if (error) {
      if (error.message.includes("encuesta_no_valida")) throw new Error(NO_VALIDO);
      throw new Error("No se pudo guardar tu respuesta. Intenta de nuevo en unos minutos.");
    }
    return z.object({ nombre: z.string() }).parse(r);
  });
