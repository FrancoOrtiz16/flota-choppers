// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// Identificador único de cada publicación. Cliente y servidor se compilan juntos con el mismo valor;
// el cliente lo compara con el del servidor para detectar que quedó desactualizado.
const APP_VERSION = (process.env["CHOPPI_APP_VERSION"] ??= new Date().toISOString());

export default defineConfig({
  vite: {
    define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
