import { createServerFn } from "@tanstack/react-start";

declare const __APP_VERSION__: string;

// Versión que tiene publicada el servidor en este momento. POST para que nunca quede en caché.
export const obtenerVersionPublicada = createServerFn({ method: "POST" }).handler(async () => ({ version: __APP_VERSION__ }));
