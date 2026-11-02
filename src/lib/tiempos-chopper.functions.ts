import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Sin sesión: quien abre /mis-tiempos/<token> es el chopper. El token (uuid aleatorio) es la autorización;
// el formato lo revisa el servidor para mostrar un mensaje claro si el enlace llegó mal copiado.
export const obtenerTiemposChopper = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: z.string().max(100) }).parse(input))
  .handler(async ({ data }) => {
    const { obtenerTiempos } = await import("@/lib/tiempos-chopper.server");
    return obtenerTiempos(data.token);
  });
