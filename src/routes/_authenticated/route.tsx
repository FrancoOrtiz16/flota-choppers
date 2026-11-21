import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { enRecuperacion } from "@/lib/recuperacion";
import { RUTA_FILL_RATE, rolPrincipal, type AppRole } from "@/lib/roles";

// Rol del usuario, guardado un minuto para no consultarlo en cada navegación.
let rolGuardado: { uid: string; rol: AppRole | null; hasta: number } | null = null;
async function rolDe(uid: string) {
  if (rolGuardado?.uid === uid && rolGuardado.hasta > Date.now()) return rolGuardado.rol;
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", uid);
  const rol = rolPrincipal((data ?? []).map((r) => r.role));
  rolGuardado = { uid, rol, hasta: Date.now() + 60_000 };
  return rol;
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    // Sesión abierta con el enlace de recuperación o contraseña temporal: primero debe crear una nueva.
    if (enRecuperacion() || data.user.user_metadata?.["debe_cambiar_password"] === true) throw redirect({ to: "/restablecer" });
    // El rol fill_rate solo tiene su página (la base tampoco le deja leer el resto).
    if ((await rolDe(data.user.id)) === "fill_rate" && location.pathname !== RUTA_FILL_RATE) throw redirect({ to: RUTA_FILL_RATE as "/" });
    return { user: data.user };
  },
  component: () => <Outlet />,
});
