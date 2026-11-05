import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { postulacionSchema, postulacionVacia, type Postulacion, type PostulacionBorrador } from "@/lib/postulacion";

export function PostulacionForm({ onSubmit, guardando, publico = false }: { onSubmit: (data: Postulacion) => Promise<unknown>; guardando: boolean; publico?: boolean }) {
  const [form, setForm] = useState<PostulacionBorrador>(postulacionVacia);
  const [error, setError] = useState("");
  const cambiar = (campo: keyof PostulacionBorrador, valor: string) => setForm((f) => ({ ...f, [campo]: valor }));
  return <form className="space-y-5" onSubmit={async (e) => {
    e.preventDefault(); setError("");
    const validado = postulacionSchema.safeParse(form);
    if (!validado.success) { setError(validado.error.issues[0]?.message ?? "Revisa los datos"); return; }
    try { await onSubmit(validado.data); } catch (err) { setError(err instanceof Error ? err.message : "No se pudo guardar"); }
  }}>
    <div className="space-y-2"><Label htmlFor="p-nombre">Nombre completo *</Label><Input id="p-nombre" autoComplete="name" required minLength={2} maxLength={120} value={form.nombre} onChange={(e) => cambiar("nombre", e.target.value)} /></div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="p-telefono">Celular / WhatsApp *</Label><Input id="p-telefono" type="tel" autoComplete="tel" required maxLength={20} placeholder="0412 1234567" value={form.telefono} onChange={(e) => cambiar("telefono", e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="p-cedula">Cédula *</Label><Input id="p-cedula" required maxLength={14} placeholder="V12345678" value={form.cedula} onChange={(e) => cambiar("cedula", e.target.value)} /></div>
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="p-nacimiento">Fecha de nacimiento *</Label><Input id="p-nacimiento" type="date" required min="1940-01-01" value={form.fecha_nacimiento} onChange={(e) => cambiar("fecha_nacimiento", e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="p-correo">Correo *</Label><Input id="p-correo" type="email" autoComplete="email" required maxLength={255} value={form.correo} onChange={(e) => cambiar("correo", e.target.value)} /></div>
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="p-zona">Zona *</Label><Select value={form.zona} onValueChange={(v) => cambiar("zona", v)}><SelectTrigger id="p-zona"><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{["Caracas", "Guarenas-Guatire", "Otra zona"].map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><Label htmlFor="p-vehiculo">Vehículo *</Label><Select value={form.vehiculo} onValueChange={(v) => cambiar("vehiculo", v)}><SelectTrigger id="p-vehiculo"><SelectValue placeholder="Selecciona" /></SelectTrigger><SelectContent>{["Moto", "Carro", "Ambos"].map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></div>
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="p-marca">Marca del vehículo *</Label><Input id="p-marca" required maxLength={60} placeholder="Ej. Bera, Toyota" value={form.vehiculo_marca} onChange={(e) => cambiar("vehiculo_marca", e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="p-modelo">Modelo del vehículo *</Label><Input id="p-modelo" required maxLength={60} placeholder="Ej. SBR, Corolla" value={form.vehiculo_modelo} onChange={(e) => cambiar("vehiculo_modelo", e.target.value)} /></div>
    </div>
    <div className="space-y-2"><Label htmlFor="p-direccion">Sector / dirección *</Label><Input id="p-direccion" autoComplete="street-address" required maxLength={300} value={form.direccion} onChange={(e) => cambiar("direccion", e.target.value)} /></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" disabled={guardando} className="w-full"><Send className="mr-2 size-4" />{guardando ? "Enviando…" : publico ? "Enviar postulación" : "Guardar propuesta"}</Button>
  </form>;
}
