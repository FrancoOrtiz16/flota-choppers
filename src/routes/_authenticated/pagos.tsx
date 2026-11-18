import { Navigate, createFileRoute } from "@tanstack/react-router";

// Los pagos viven ahora en Cobranza → Pagos; la dirección vieja sigue funcionando.
export const Route = createFileRoute("/_authenticated/pagos")({ component: () => <Navigate to="/deudas" search={{ tab: "pagos" }} replace /> });
