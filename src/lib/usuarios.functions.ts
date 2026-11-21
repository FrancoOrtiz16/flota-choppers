import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ROLES } from "@/lib/roles";

const crearSchema = z.object({
  nombre: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  rol: z.enum(ROLES),
});

async function verificarAdmin(supabase: { rpc: (fn: string, args: unknown) => Promise<{ data: unknown }> }, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (data !== true) throw new Error("Solo un administrador puede gestionar usuarios");
}

export const crearUsuario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => crearSchema.parse(input))
  .handler(async ({ data, context }) => {
    await verificarAdmin(context.supabase as never, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: creado, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { nombre: data.nombre, debe_cambiar_password: true },
    });
    if (error || !creado.user) throw new Error(error?.message ?? "No se pudo crear el usuario");

    const uid = creado.user.id;
    await supabaseAdmin.from("profiles").upsert({ id: uid, nombre: data.nombre, email: data.email });
    await supabaseAdmin.from("user_roles").insert({ user_id: uid, role: data.rol });

    await supabaseAdmin.from("audit_log").insert({
      user_id: context.userId,
      user_email: (context.claims as { email?: string })?.email ?? null,
      accion: "crear",
      tabla: "usuarios",
      registro_id: uid,
      valor_nuevo: { nombre: data.nombre, email: data.email, rol: data.rol },
    });

    return { id: uid };
  });

export const cambiarRol = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ userId: z.string().uuid(), rol: z.enum(ROLES) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await verificarAdmin(context.supabase as never, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.rol !== "admin") {
      const { count } = await supabaseAdmin
        .from("user_roles")
        .select("*", { count: "exact", head: true })
        .eq("role", "admin");
      const { data: eraAdmin } = await supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", data.userId)
        .eq("role", "admin")
        .maybeSingle();
      if (eraAdmin && (count ?? 0) <= 1) {
        throw new Error("No puedes quitar el último administrador");
      }
    }

    const { data: anterior } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", data.userId);

    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    const { error } = await supabaseAdmin.from("user_roles").insert({ user_id: data.userId, role: data.rol });
    if (error) throw new Error(error.message);

    await supabaseAdmin.from("audit_log").insert({
      user_id: context.userId,
      user_email: (context.claims as { email?: string })?.email ?? null,
      accion: "editar",
      tabla: "usuarios",
      registro_id: data.userId,
      valor_anterior: { roles: anterior },
      valor_nuevo: { rol: data.rol },
    });

    return { ok: true };
  });

export const cambiarEstadoUsuario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ userId: z.string().uuid(), activo: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await verificarAdmin(context.supabase as never, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!data.activo && data.userId === context.userId) {
      throw new Error("No puedes desactivar tu propio usuario");
    }

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ activo: data.activo })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);

    await supabaseAdmin.from("audit_log").insert({
      user_id: context.userId,
      user_email: (context.claims as { email?: string })?.email ?? null,
      accion: "editar",
      tabla: "usuarios",
      registro_id: data.userId,
      valor_nuevo: { activo: data.activo },
    });

    return { ok: true };
  });
