import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useServerFn } from "@tanstack/react-start";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { restablecerConEnlace } from "@/lib/cuenta.functions";
import { enRecuperacion, errorEnlace, limpiarRecuperacion } from "@/lib/recuperacion";
import { ThemeToggle } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/restablecer")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Nueva contraseña — Choppi Operations" },
      { name: "description", content: "Crea una contraseña nueva para tu cuenta de Choppi Operations." },
    ],
  }),
  component: Restablecer,
});

const esquema = z
  .object({
    actual: z.string(),
    password: z.string().min(8, "Usa al menos 8 caracteres"),
    confirmar: z.string(),
  })
  .refine((v) => v.password === v.confirmar, { path: ["confirmar"], message: "Las contraseñas no coinciden" });
type Formulario = z.infer<typeof esquema>;

function Restablecer() {
  const navigate = useNavigate();
  const { session, user, cargando } = useAuth();
  const [guardando, setGuardando] = useState(false);
  const form = useForm<Formulario>({ resolver: zodResolver(esquema), defaultValues: { actual: "", password: "", confirmar: "" } });
  const restablecer = useServerFn(restablecerConEnlace);

  const temporal = user?.user_metadata?.["debe_cambiar_password"] === true && !enRecuperacion();

  useEffect(() => {
    if (errorEnlace) toast.error(errorEnlace, { id: "error-enlace" });
  }, []);

  async function onSubmit(v: Formulario) {
    // Supabase exige la contraseña actual para cambiarla: con la temporal se pide en el formulario;
    // con el enlace del correo no se conoce, así que la guarda el servidor tras validar el enlace.
    if (temporal && !v.actual) {
      form.setError("actual", { message: "Escribe la contraseña temporal que te dieron" });
      return;
    }
    setGuardando(true);
    let mensaje: string | null = null;
    if (temporal) {
      const { error } = await supabase.auth.updateUser({
        password: v.password,
        current_password: v.actual,
        data: { debe_cambiar_password: false },
      });
      mensaje = error?.message ?? null;
    } else {
      try {
        await restablecer({ data: { password: v.password } });
        await supabase.auth.refreshSession();
      } catch (e) {
        mensaje = (e as Error).message;
      }
    }
    setGuardando(false);
    if (mensaje) {
      const m = mensaje.toLowerCase();
      toast.error(
        m.includes("different from the old")
          ? "La contraseña nueva debe ser distinta de la anterior."
          : m.includes("current password") || m.includes("invalid credentials")
            ? "La contraseña temporal no es correcta."
            : m.includes("weak") || m.includes("pwned") || m.includes("characters")
              ? "La contraseña es muy débil o muy común. Usa una más larga con letras y números."
              : m.includes("enlace")
                ? mensaje
                : "No pudimos guardar la contraseña: " + mensaje,
      );
      return;
    }
    limpiarRecuperacion();
    toast.success("Contraseña actualizada");
    navigate({ to: "/", replace: true });
  }

  async function cancelar() {
    limpiarRecuperacion();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <ThemeToggle className="absolute right-3 top-3" />
      <Card className="w-full max-w-sm shadow-[var(--shadow-elevated)]">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <KeyRound className="size-6" aria-hidden />
          </div>
          <CardTitle className="text-2xl">{temporal ? "Cambia tu contraseña temporal" : "Crea tu nueva contraseña"}</CardTitle>
          {user?.email && <CardDescription>{user.email}</CardDescription>}
        </CardHeader>
        <CardContent>
          {cargando ? (
            <div className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
          ) : !session ? (
            <div className="space-y-4 text-center">
              <p className="text-sm text-muted-foreground">{errorEnlace ?? "El enlace no es válido o ya venció. Pide uno nuevo desde la pantalla de inicio de sesión."}</p>
              <Button asChild className="w-full"><Link to="/auth">Volver a iniciar sesión</Link></Button>
            </div>
          ) : (
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              {temporal && (
                <div className="space-y-2">
                  <Label htmlFor="actual">Contraseña temporal</Label>
                  <Input id="actual" type="password" autoComplete="current-password" autoFocus {...form.register("actual")} />
                  {form.formState.errors.actual && <p className="text-xs text-destructive">{form.formState.errors.actual.message}</p>}
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="password">Contraseña nueva</Label>
                <Input id="password" type="password" autoComplete="new-password" autoFocus={!temporal} {...form.register("password")} />
                {form.formState.errors.password && <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmar">Repite la contraseña</Label>
                <Input id="confirmar" type="password" autoComplete="new-password" {...form.register("confirmar")} />
                {form.formState.errors.confirmar && <p className="text-xs text-destructive">{form.formState.errors.confirmar.message}</p>}
              </div>
              <Button type="submit" className="w-full" disabled={guardando}>{guardando ? "Guardando…" : "Guardar contraseña"}</Button>
              <Button type="button" variant="link" className="w-full" onClick={cancelar}>Cancelar y salir</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
