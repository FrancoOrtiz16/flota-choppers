import { ThemeToggle } from "@/lib/theme";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { enRecuperacion, errorEnlace, limpiarRecuperacion } from "@/lib/recuperacion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Iniciar sesión — Choppi Operations" },
      { name: "description", content: "Acceso al panel interno de gestión de flota de Choppi." },
      { property: "og:title", content: "Iniciar sesión — Choppi Operations" },
      { property: "og:description", content: "Acceso al panel interno de gestión de flota de Choppi." },
    ],
  }),
  component: AuthPage,
});

const esquema = z.object({
  email: z.string().email("Escribe un correo válido"),
  password: z.string().min(6, "La contraseña debe tener al menos 6 caracteres"),
});

type Formulario = z.infer<typeof esquema>;

function AuthPage() {
  const navigate = useNavigate();
  const { session, cargando } = useAuth();
  const [enviando, setEnviando] = useState(false);
  const [recuperando, setRecuperando] = useState(false);

  const form = useForm<Formulario>({
    resolver: zodResolver(esquema),
    defaultValues: { email: "", password: "" },
  });

  useEffect(() => {
    if (session) navigate({ to: enRecuperacion() ? "/restablecer" : "/", replace: true });
    // Sin sesión en el login, el enlace de recuperación no sirvió: no dejar la marca pendiente.
    else if (!cargando) limpiarRecuperacion();
  }, [session, cargando, navigate]);

  useEffect(() => {
    if (errorEnlace) toast.error(errorEnlace, { id: "error-enlace" });
  }, []);

  async function onSubmit(valores: Formulario) {
    setEnviando(true);
    const { error } = await supabase.auth.signInWithPassword(valores);
    setEnviando(false);
    if (error) {
      toast.error(
        error.message.includes("Invalid login")
          ? "Correo o contraseña incorrectos"
          : "No pudimos iniciar sesión: " + error.message,
      );
      return;
    }
    toast.success("Bienvenido");
  }

  async function recuperar() {
    const email = form.getValues("email");
    if (!email) {
      toast.error("Escribe tu correo para enviarte el enlace de recuperación");
      return;
    }
    setRecuperando(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + "/restablecer",
    });
    setRecuperando(false);
    if (error) toast.error("No pudimos enviar el correo: " + error.message);
    else toast.success("Te enviamos un correo para restablecer tu contraseña");
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <ThemeToggle className="absolute right-3 top-3" />
      <Card className="w-full max-w-sm shadow-[var(--shadow-elevated)]">
        <CardHeader className="text-center">
          <img src="/logo.png" alt="Choppi" className="mx-auto mb-2 size-14 rounded-xl" />
          <CardTitle className="text-2xl">Choppi Operations</CardTitle>
          <CardDescription>Panel interno de gestión de flota</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Correo</Label>
              <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
              {form.formState.errors.email && (
                <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                {...form.register("password")}
              />
              {form.formState.errors.password && (
                <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>
              )}
            </div>
            <Button type="submit" className="w-full" disabled={enviando}>
              {enviando ? "Entrando…" : "Iniciar sesión"}
            </Button>
            <Button
              type="button"
              variant="link"
              className="w-full"
              onClick={recuperar}
              disabled={recuperando}
            >
              Olvidé mi contraseña
            </Button>
          </form>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            No hay registro público. Solo un administrador puede crear usuarios.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
