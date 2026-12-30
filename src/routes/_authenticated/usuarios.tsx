import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { UserCog, Plus } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFechaHora } from "@/lib/format";
import { crearUsuario, cambiarRol, cambiarEstadoUsuario } from "@/lib/usuarios.functions";
import { NOMBRE_ROL, ROLES, type AppRole } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/usuarios")({
  head: () => ({
    meta: [
      { title: "Usuarios — Choppi Operations" },
      { name: "description", content: "Gestión de usuarios y roles del panel interno." },
      { property: "og:title", content: "Usuarios — Choppi Operations" },
      { property: "og:description", content: "Gestión de usuarios y roles del panel interno." },
    ],
  }),
  component: UsuariosPage,
});

const esquema = z.object({
  nombre: z.string().min(2, "Escribe el nombre completo"),
  email: z.string().email("Correo inválido"),
  password: z.string().min(8, "Mínimo 8 caracteres"),
  rol: z.enum(ROLES),
});
type FormUsuario = z.infer<typeof esquema>;

function traducirError(mensaje: string): string {
  const m = mensaje.toLowerCase();
  if (m.includes("weak") || m.includes("pwned")) {
    return "Esa contraseña es muy fácil de adivinar. Usa el botón Generar o escribe una más larga.";
  }
  if (m.includes("already been registered") || m.includes("already registered")) {
    return "Ya existe un usuario con ese correo.";
  }
  if (m.includes("invalid email")) return "El correo no es válido.";
  return mensaje;
}

function generarClave(): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return Array.from(
    { length: 12 },
    () => abc[Math.floor(Math.random() * abc.length)],
  ).join("");
}

type Fila = {
  id: string;
  nombre: string;
  email: string;
  activo: boolean;
  ultimo_acceso: string | null;
  rol: AppRole | null;
};

function UsuariosPage() {
  const { esAdmin, cargando } = useAuth();
  const queryClient = useQueryClient();
  const [abierto, setAbierto] = useState(false);

  const crear = useServerFn(crearUsuario);
  const rolFn = useServerFn(cambiarRol);
  const estadoFn = useServerFn(cambiarEstadoUsuario);

  const { data, isLoading } = useQuery({
    queryKey: ["usuarios"],
    enabled: esAdmin,
    queryFn: async (): Promise<Fila[]> => {
      const [{ data: perfiles, error }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("*").order("created_at", { ascending: true }),
        supabase.from("user_roles").select("user_id, role"),
      ]);
      if (error) throw error;
      return (perfiles ?? []).map((p) => ({
        id: p.id,
        nombre: p.nombre,
        email: p.email,
        activo: p.activo,
        ultimo_acceso: p.ultimo_acceso,
        rol: (roles ?? []).find((r) => r.user_id === p.id)?.role ?? null,
      }));
    },
  });

  const form = useForm<FormUsuario>({
    resolver: zodResolver(esquema),
    defaultValues: { nombre: "", email: "", password: "", rol: "soporte" },
  });

  const mutCrear = useMutation({
    mutationFn: (valores: FormUsuario) => crear({ data: valores }),
    onSuccess: () => {
      toast.success("Usuario creado. Comparte la contraseña temporal de forma segura.");
      setAbierto(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ["usuarios"] });
    },
    onError: (e: Error) => toast.error(traducirError(e.message)),
  });

  const mutRol = useMutation({
    mutationFn: (v: { userId: string; rol: AppRole }) => rolFn({ data: v }),
    onSuccess: () => {
      toast.success("Rol actualizado");
      void queryClient.invalidateQueries({ queryKey: ["usuarios"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const mutEstado = useMutation({
    mutationFn: (v: { userId: string; activo: boolean }) => estadoFn({ data: v }),
    onSuccess: () => {
      toast.success("Estado actualizado");
      void queryClient.invalidateQueries({ queryKey: ["usuarios"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!cargando && !esAdmin) {
    return (
      <AppLayout titulo="Usuarios" breadcrumbs={["Inicio", "Usuarios"]}>
        <EstadoVacio
          icono={UserCog}
          titulo="No tienes acceso a esta sección"
          descripcion="Solo un administrador puede gestionar usuarios."
        />
      </AppLayout>
    );
  }

  return (
    <AppLayout
      titulo="Usuarios"
      breadcrumbs={["Inicio", "Usuarios"]}
      acciones={
        <Button size="sm" onClick={() => setAbierto(true)}>
          <Plus className="mr-1 size-4" /> Crear usuario
        </Button>
      }
    >
      {isLoading || cargando ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <EstadoVacio
          icono={UserCog}
          titulo="Aún no hay usuarios registrados"
          descripcion="Crea el primero para que pueda entrar al panel."
          accion="Crear usuario"
          onAccion={() => setAbierto(true)}
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nombre</TableHead>
                <TableHead>Correo</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Último acceso</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">{u.nombre || "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{u.email}</TableCell>
                  <TableCell>
                    <Select
                      value={u.rol ?? "soporte"}
                      onValueChange={(v) => mutRol.mutate({ userId: u.id, rol: v as AppRole })}
                    >
                      <SelectTrigger className="w-48">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLES.map((r) => <SelectItem key={r} value={r}>{NOMBRE_ROL[r]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        u.activo
                          ? "border-state-activo/40 text-state-activo"
                          : "border-state-inactivo/40 text-state-inactivo"
                      }
                    >
                      {u.activo ? "Activo" : "Inactivo"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{formatFechaHora(u.ultimo_acceso)}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => mutEstado.mutate({ userId: u.id, activo: !u.activo })}
                    >
                      {u.activo ? "Desactivar" : "Activar"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Crear usuario</DialogTitle>
            <DialogDescription>
              Se crea con una contraseña temporal que debes compartirle de forma segura.
            </DialogDescription>
          </DialogHeader>
          <form
            id="form-usuario"
            className="space-y-4"
            onSubmit={form.handleSubmit((v) => mutCrear.mutate(v))}
          >
            <div className="space-y-2">
              <Label htmlFor="nombre">Nombre completo</Label>
              <Input id="nombre" {...form.register("nombre")} />
              {form.formState.errors.nombre && (
                <p className="text-xs text-destructive">{form.formState.errors.nombre.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="email-nuevo">Correo</Label>
              <Input id="email-nuevo" type="email" {...form.register("email")} />
              {form.formState.errors.email && (
                <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="password-nuevo">Contraseña temporal</Label>
              <div className="flex gap-2">
                <Input id="password-nuevo" type="text" {...form.register("password")} />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => form.setValue("password", generarClave(), { shouldValidate: true })}
                >
                  Generar
                </Button>
              </div>
              {form.formState.errors.password && (
                <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="rol">Rol</Label>
              <Select
                value={form.watch("rol")}
                onValueChange={(v) => form.setValue("rol", v as AppRole)}
              >
                <SelectTrigger id="rol">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => <SelectItem key={r} value={r}>{NOMBRE_ROL[r]}</SelectItem>)}
                </SelectContent>
              </Select>
              {form.watch("rol") === "fill_rate" && (
                <p className="text-xs text-muted-foreground">Solo verá la página Fill rate de los comercios; no tiene acceso a choppers, pedidos ni cobranza.</p>
              )}
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="form-usuario" disabled={mutCrear.isPending}>
              {mutCrear.isPending ? "Creando…" : "Crear usuario"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
