import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "admin" | "soporte";

export type Perfil = {
  id: string;
  nombre: string;
  email: string;
  activo: boolean;
  ultimo_acceso: string | null;
};

type AuthValue = {
  session: Session | null;
  user: User | null;
  perfil: Perfil | null;
  rol: AppRole | null;
  cargando: boolean;
  esAdmin: boolean;
  refrescar: () => Promise<void>;
};

const AuthContext = createContext<AuthValue>({
  session: null,
  user: null,
  perfil: null,
  rol: null,
  cargando: true,
  esAdmin: false,
  refrescar: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [rol, setRol] = useState<AppRole | null>(null);
  const [cargando, setCargando] = useState(true);

  const cargarDatos = async (userId: string) => {
    const [{ data: perfilData }, { data: rolesData }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId),
    ]);
    setPerfil((perfilData as Perfil | null) ?? null);
    const roles = (rolesData ?? []).map((r) => r.role as AppRole);
    setRol(roles.includes("admin") ? "admin" : (roles[0] ?? null));
  };

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, nuevaSesion) => {
      setSession(nuevaSesion);
      if (!nuevaSesion) {
        setPerfil(null);
        setRol(null);
        setCargando(false);
        return;
      }
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "USER_UPDATED") {
        const uid = nuevaSesion.user.id;
        setTimeout(() => {
          void supabase
            .rpc("ensure_profile", { _nombre: (nuevaSesion.user.user_metadata?.["nombre"] as string) ?? null })
            .then(() => cargarDatos(uid))
            .then(() => setCargando(false));
        }, 0);
      } else {
        setCargando(false);
      }
    });

    void supabase.auth.getSession().then(({ data }) => {
      if (!data.session) setCargando(false);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const refrescar = async () => {
    if (session?.user.id) await cargarDatos(session.user.id);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        perfil,
        rol,
        cargando,
        esAdmin: rol === "admin",
        refrescar,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
