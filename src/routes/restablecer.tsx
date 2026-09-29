import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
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
      { title: "Nueva contraseña — Choppi Flota" },
      { name: "description", content: "Crea una contraseña nueva para tu cuenta de Choppi Flota." },
    ],
  }),
  component: Restablecer,
});

const esquema = z
  .object({
    password: z.string().min(8, "Usa al menos 8 caracteres"),
    confirmar: z.string(),
  })
  .refine((v) => v.password === v.confirmar, { path: ["confirmar"], message: "Las contraseñas no coinciden" });
type Formulario = z.infer<typeof esquema>;

function Restablecer() {
  const navigate = useNavigate();
  const { session, user, cargando } = useAuth();
  const [guardando, setGuardando] = useState(false);
  const form = useForm<Formulario>({ resolver: zodResolver(esquema), defaultValues: { password: "", confirmar: "" } });

  const temporal = user?.user_metadata?.["debe_cambiar_password"] === true && !enRecuperacion();

  useEffect(() => {
    if (errorEnlace) toast.error(errorEnlace, { id: "error-enlace" });
  }, []);

  async function onSubmit(v: Formulario) {
    setGuardando(true);
    const { error } = await supabase.auth.updateUser({ password: v.password, data: { debe_cambiar_password: false } });
    setGuardando(false);
    if (error) {
      toast.error(
        error.message.includes("different from the old")
          ? "La contraseña nueva debe ser distinta de la anterior."
          : error.message.includes("weak") || error.message.includes("characters")
            ? "La contraseña es muy débil. Usa letras y números."
            : "No pudimos guardar la contraseña: " + error.message,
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
              <div className="space-y-2">
                <Label htmlFor="password">Contraseña nueva</Label>
                <Input id="password" type="password" autoComplete="new-password" autoFocus {...form.register("password")} />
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
