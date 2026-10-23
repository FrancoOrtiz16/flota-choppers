import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { postulacionSchema, postulacionVacia, type Postulacion } from "@/lib/postulacion";

export function PostulacionForm({ onSubmit, guardando, publico = false }: { onSubmit: (data: Postulacion) => Promise<unknown>; guardando: boolean; publico?: boolean }) {
  const [form, setForm] = useState(postulacionVacia);
  const [error, setError] = useState("");
  const cambiar = (campo: keyof Postulacion, valor: string) => setForm((f) => ({ ...f, [campo]: valor }));
  return <form className="space-y-5" onSubmit={async (e) => {
    e.preventDefault(); setError("");
    const validado = postulacionSchema.safeParse(form);
    if (!validado.success) { setError(validado.error.issues[0]?.message ?? "Revisa los datos"); return; }
    try { await onSubmit(validado.data); } catch (err) { setError(err instanceof Error ? err.message : "No se pudo guardar"); }
  }}>
    <div className="space-y-2"><Label htmlFor="p-nombre">Nombre completo *</Label><Input id="p-nombre" autoComplete="name" required minLength={2} maxLength={120} value={form.nombre} onChange={(e) => cambiar("nombre", e.target.value)} /></div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="p-telefono">Celular / WhatsApp *</Label><Input id="p-telefono" type="tel" autoComplete="tel" required maxLength={20} placeholder="0412 1234567" value={form.telefono} onChange={(e) => cambiar("telefono", e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="p-cedula">Cédula (opcional)</Label><Input id="p-cedula" maxLength={12} placeholder="V12345678" value={form.cedula} onChange={(e) => cambiar("cedula", e.target.value)} /></div>
    </div>
    <div className="space-y-2"><Label htmlFor="p-correo">Correo (opcional)</Label><Input id="p-correo" type="email" autoComplete="email" maxLength={255} value={form.correo} onChange={(e) => cambiar("correo", e.target.value)} /></div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="p-zona">Zona (opcional)</Label><Select value={form.zona || "sin"} onValueChange={(v) => cambiar("zona", v === "sin" ? "" : v)}><SelectTrigger id="p-zona"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="sin">Sin indicar</SelectItem>{["Caracas", "Guarenas-Guatire", "Otra zona"].map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><Label htmlFor="p-vehiculo">Vehículo (opcional)</Label><Select value={form.vehiculo || "sin"} onValueChange={(v) => cambiar("vehiculo", v === "sin" ? "" : v)}><SelectTrigger id="p-vehiculo"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="sin">Sin indicar</SelectItem>{["Moto", "Carro", "Ambos", "Sin vehículo"].map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></div>
    </div>
    <div className="space-y-2"><Label htmlFor="p-direccion">Sector / dirección (opcional)</Label><Input id="p-direccion" autoComplete="street-address" maxLength={300} value={form.direccion} onChange={(e) => cambiar("direccion", e.target.value)} /></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" disabled={guardando} className="w-full"><Send className="mr-2 size-4" />{guardando ? "Enviando…" : publico ? "Enviar postulación" : "Guardar propuesta"}</Button>
  </form>;
}