import { MutationCache, QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient: QueryClient = new QueryClient({
    defaultOptions: {
      // Los datos valen 1 minuto: moverse entre pantallas usa lo ya descargado en lugar de pedirlo todo de nuevo.
      queries: { staleTime: 60_000 },
    },
    mutationCache: new MutationCache({
      // Cualquier cambio guardado marca todo como desactualizado, para que ninguna pantalla muestre saldos viejos
      // (p. ej. un pago registrado en Pagos se ve al instante en Deudas). Solo se recarga lo que está en pantalla.
      // Las revisiones automáticas (meta.invalidaTodo = false) no disparan esta recarga.
      onSuccess: (_datos, _variables, _contexto, mutation) => {
        if (mutation.meta?.["invalidaTodo"] !== false) void queryClient.invalidateQueries();
      },
    }),
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Al pasar el mouse sobre un enlace se descarga esa pantalla antes del clic.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  });

  return router;
};
