import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { enRecuperacion } from "@/lib/recuperacion";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    // Sesión abierta con el enlace de recuperación o contraseña temporal: primero debe crear una nueva.
    if (enRecuperacion() || data.user.user_metadata?.["debe_cambiar_password"] === true) throw redirect({ to: "/restablecer" });
    return { user: data.user };
  },
  component: () => <Outlet />,
});
