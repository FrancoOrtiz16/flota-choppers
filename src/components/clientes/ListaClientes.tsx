import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Papa from "papaparse";
import { Copy, Download, ListPlus, MessageCircle, Search, Trash2, Upload, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { MOTIVOS, enlaceEncuesta, useClientesInvestigacion, variablesEncuesta, type ClienteEstado } from "@/lib/investigacion-clientes";
import { entraEnCola } from "@/components/clientes/ColaWhatsApp";
import { numeroWhatsApp } from "@/lib/whatsapp";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import { ImportarClientes } from "@/components/clientes/ImportarClientes";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const TODOS = "__todos";
const ESTADOS = ["Sin contactar", "Contactado", "Respondió"] as const;
const POR_PAGINA = 100;
const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const fecha = (v: string | null) => (v ? new Date(v.length === 10 ? `${v}T12:00:00` : v).toLocaleDateString("es-VE") : "—");
const colorEstado = { "Sin contactar": "outline", Contactado: "secondary", Respondió: "default" } as const;

export function ListaClientes({ alPonerEnCola }: { alPonerEnCola: (ids: string[]) => void }) {
  const qc = useQueryClient();
  const enviarWhatsApp = useEnviarWhatsApp();
  const { data: clientes, isLoading, error } = useClientesInvestigacion();
  const [busca, setBusca] = useState("");
  const [estado, setEstado] = useState<string>(TODOS);
  const [compras, setCompras] = useState<"sin" | "todos">("sin");
  const [motivo, setMotivo] = useState<string>(TODOS);
  const [intencion, setIntencion] = useState<string>(TODOS);
  const [conWhatsApp, setConWhatsApp] = useState<"todos" | "si" | "no">("todos");
  const [limite, setLimite] = useState(POR_PAGINA);
  const [importar, setImportar] = useState(false);
  const [detalle, setDetalle] = useState<ClienteEstado | null>(null);
  const [borrar, setBorrar] = useState<ClienteEstado | null>(null);

  const filas = useMemo(() => {
    const t = sinAcentos(busca.trim());
    return (clientes ?? []).filter((c) =>
      (compras === "todos" || c.sin_compras)
      && (estado === TODOS || c.estado === estado)
      && (motivo === TODOS || c.motivo === motivo)
      && (intencion === TODOS || (intencion === "alta" ? (c.intencion ?? 0) >= 4 : c.intencion != null && c.intencion <= 2))
      && (conWhatsApp === "todos" || !!numeroWhatsApp(c.telefono) === (conWhatsApp === "si"))
      && (!t || sinAcentos([c.nombre, c.telefono, c.email, c.zona, c.id_externo].filter(Boolean).join(" ")).includes(t)));
  }, [clientes, busca, estado, compras, motivo, intencion, conWhatsApp]);
  const paraCola = useMemo(() => filas.filter(entraEnCola).map((c) => c.id), [filas]);

  const invalidar = () => qc.invalidateQueries({ queryKey: ["investigacion-clientes"] });
  const contactado = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("marcar_cliente_contactado", { _id: id });
      if (error) throw error;
    },
    onSuccess: invalidar,
    onError: (e: Error) => toast.error(`No se registró el contacto: ${e.message}`),
  });
  const eliminar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("clientes_investigacion").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Cliente eliminado"); setBorrar(null); invalidar(); },
    onError: (e: Error) => toast.error(`No se pudo eliminar: ${e.message}`),
  });

  const whatsapp = (c: ClienteEstado) => enviarWhatsApp({
    telefono: c.telefono,
    destinatario: c.nombre || "Cliente",
    plantilla: "encuesta_cliente",
    variables: variablesEncuesta(c),
    alEnviar: () => contactado.mutate(c.id),
  });
  const copiar = async (c: ClienteEstado) => {
    try { await navigator.clipboard.writeText(enlaceEncuesta(c.token_encuesta)); toast.success("Enlace de la encuesta copiado."); } catch { toast.error("No se pudo copiar el enlace."); }
  };
  const descargar = () => {
    const csv = Papa.unparse(filas.map((c) => ({
      id: c.id_externo ?? "", nombre: c.nombre, telefono: c.telefono ?? "", email: c.email ?? "", zona: c.zona ?? "",
      registrado: c.registrado_at ?? "", pedidos: c.pedidos ?? "", estado: c.estado, veces_contactado: c.contactos,
      ultimo_contacto: c.contactado_at ?? "", motivo: c.motivo ?? "", que_falta: (c.faltantes ?? []).join(" | "),
      intencion_1a5: c.intencion ?? "", comentario: c.comentario ?? "", respondido: c.respondido_at ?? "", enlace_encuesta: enlaceEncuesta(c.token_encuesta),
    })));
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `investigacion-clientes-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (error) return <p className="text-sm text-state-error">No se pudo cargar la lista: {error.message}</p>;

  return (
    <div className="space-y-4">
      {!clientes?.length ? (
        <EstadoVacio icono={Users} titulo="Carga tus clientes" descripcion="Sube el JSON o el CSV con los clientes de la app (nombre, teléfono, ID, pedidos…). Si vuelves a subirlo, se actualizan los que ya existen." accion="Cargar JSON o CSV" onAccion={() => setImportar(true)} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={busca} onChange={(e) => { setBusca(e.target.value); setLimite(POR_PAGINA); }} placeholder="Buscar por nombre, teléfono, correo, zona o ID" className="pl-8" aria-label="Buscar cliente" />
            </div>
            <Select value={compras} onValueChange={(v) => { setCompras(v as "sin" | "todos"); setLimite(POR_PAGINA); }}>
              <SelectTrigger className="w-40" aria-label="Compras"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="sin">Sin compras</SelectItem><SelectItem value="todos">Todos</SelectItem></SelectContent>
            </Select>
            <Select value={estado} onValueChange={(v) => { setEstado(v); setLimite(POR_PAGINA); }}>
              <SelectTrigger className="w-40" aria-label="Estado"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={TODOS}>Todos los estados</SelectItem>{ESTADOS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={motivo} onValueChange={(v) => { setMotivo(v); setLimite(POR_PAGINA); }}>
              <SelectTrigger className="w-52" aria-label="Motivo"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={TODOS}>Todos los motivos</SelectItem>{MOTIVOS.map((m) => <SelectItem key={m.motivo} value={m.motivo}>{m.motivo}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={intencion} onValueChange={(v) => { setIntencion(v); setLimite(POR_PAGINA); }}>
              <SelectTrigger className="w-44" aria-label="Intención de compra"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={TODOS}>Cualquier intención</SelectItem><SelectItem value="alta">Intención alta (4-5)</SelectItem><SelectItem value="baja">Intención baja (1-2)</SelectItem></SelectContent>
            </Select>
            <Select value={conWhatsApp} onValueChange={(v) => { setConWhatsApp(v as "todos" | "si" | "no"); setLimite(POR_PAGINA); }}>
              <SelectTrigger className="w-44" aria-label="WhatsApp"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todos">Con y sin WhatsApp</SelectItem><SelectItem value="si">Con WhatsApp</SelectItem><SelectItem value="no">Sin WhatsApp</SelectItem></SelectContent>
            </Select>
            <Button variant="outline" onClick={() => alPonerEnCola(paraCola)} disabled={!paraCola.length} title="Agrega a la cola de envío los clientes filtrados con WhatsApp que no han respondido"><ListPlus className="mr-1 size-4" />Poner en cola ({paraCola.length.toLocaleString("es-VE")})</Button>
            <Button variant="outline" onClick={descargar} disabled={!filas.length}><Download className="mr-1 size-4" />Descargar CSV</Button>
            <Button onClick={() => setImportar(true)}><Upload className="mr-1 size-4" />Cargar JSON o CSV</Button>
          </div>
          <p className="text-xs text-muted-foreground">{filas.length.toLocaleString("es-VE")} de {clientes.length.toLocaleString("es-VE")} clientes. Al tocar «WhatsApp» se abre el mensaje con el enlace personal de la encuesta y el cliente queda como contactado.</p>

          <Card className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead className="hidden md:table-cell">Zona</TableHead>
                  <TableHead className="hidden lg:table-cell">Registro</TableHead>
                  <TableHead className="text-right">Pedidos</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="hidden md:table-cell">Motivo</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filas.slice(0, limite).map((c) => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => setDetalle(c)}>
                    <TableCell>
                      <p className="font-medium">{c.nombre || "Sin nombre"}</p>
                      <p className="text-xs text-muted-foreground">{c.telefono ? `+${c.telefono}` : "Sin teléfono"}{c.id_externo && ` · ID ${c.id_externo}`}</p>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{c.zona ?? "—"}</TableCell>
                    <TableCell className="hidden lg:table-cell">{fecha(c.registrado_at)}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.pedidos ?? "—"}</TableCell>
                    <TableCell>
                      <Badge variant={colorEstado[c.estado]}>{c.estado}</Badge>
                      {c.contactos > 1 && c.estado !== "Respondió" && <span className="ml-1 text-xs text-muted-foreground">×{c.contactos}</span>}
                    </TableCell>
                    <TableCell className="hidden max-w-52 truncate md:table-cell">{c.motivo ?? "—"}</TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="outline" disabled={!numeroWhatsApp(c.telefono)} onClick={() => whatsapp(c)} title={numeroWhatsApp(c.telefono) ? "Escribirle con el enlace de la encuesta" : "Sin teléfono válido"}><MessageCircle className="mr-1 size-3.5" />WhatsApp</Button>
                        <Button size="icon" variant="ghost" className="size-8" onClick={() => void copiar(c)} aria-label="Copiar enlace de la encuesta" title="Copiar enlace de la encuesta"><Copy className="size-3.5" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {!filas.length && <TableRow><TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">Ningún cliente coincide con los filtros.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Card>
          {filas.length > limite && <div className="text-center"><Button variant="outline" onClick={() => setLimite((l) => l + POR_PAGINA)}>Mostrar {Math.min(POR_PAGINA, filas.length - limite)} más</Button></div>}
        </>
      )}

      <ImportarClientes abierto={importar} onCerrar={() => setImportar(false)} />

      <Dialog open={!!detalle} onOpenChange={(o) => !o && setDetalle(null)}>
        <DialogContent className="sm:max-w-lg">
          {detalle && (
            <>
              <DialogHeader>
                <DialogTitle>{detalle.nombre || "Cliente sin nombre"}</DialogTitle>
                <DialogDescription>{[detalle.telefono && `+${detalle.telefono}`, detalle.email, detalle.zona].filter(Boolean).join(" · ") || "Sin datos de contacto"}</DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <Dato k="ID en la app" v={detalle.id_externo ?? "—"} />
                <Dato k="Pedidos" v={String(detalle.pedidos ?? "—")} />
                <Dato k="Registro" v={fecha(detalle.registrado_at)} />
                <Dato k="Última compra" v={fecha(detalle.ultima_compra_at)} />
                <Dato k="Estado" v={detalle.estado} />
                <Dato k="Contactado" v={detalle.contactos ? `${detalle.contactos} ${detalle.contactos === 1 ? "vez" : "veces"} · ${fecha(detalle.contactado_at)}` : "No"} />
              </dl>
              {detalle.motivo ? (
                <div className="space-y-2 rounded-lg border p-3 text-sm">
                  <p className="font-medium">Respuesta · {fecha(detalle.respondido_at)}</p>
                  <p><span className="text-muted-foreground">Motivo: </span>{detalle.motivo}</p>
                  <p><span className="text-muted-foreground">Le falta: </span>{(detalle.faltantes ?? []).join(", ")}</p>
                  <p><span className="text-muted-foreground">Intención de compra: </span>{detalle.intencion}/5</p>
                  {detalle.comentario && <p className="whitespace-pre-wrap"><span className="text-muted-foreground">Comentario: </span>{detalle.comentario}</p>}
                </div>
              ) : <p className="text-sm text-muted-foreground">Todavía no respondió la encuesta.</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={!numeroWhatsApp(detalle.telefono)} onClick={() => { whatsapp(detalle); setDetalle(null); }}><MessageCircle className="mr-1 size-4" />WhatsApp</Button>
                <Button size="sm" variant="outline" onClick={() => void copiar(detalle)}><Copy className="mr-1 size-4" />Copiar enlace</Button>
                <Button size="sm" variant="ghost" className="ml-auto text-state-error" onClick={() => { setBorrar(detalle); setDetalle(null); }}><Trash2 className="mr-1 size-4" />Eliminar</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!borrar} onOpenChange={(o) => !o && setBorrar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar a {borrar?.nombre || "este cliente"}?</AlertDialogTitle>
            <AlertDialogDescription>Se borra el cliente y su respuesta de la encuesta; su enlace deja de funcionar. No se puede deshacer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={eliminar.isPending} onClick={(e) => { e.preventDefault(); if (borrar) eliminar.mutate(borrar.id); }}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Dato({ k, v }: { k: string; v: string }) {
  return <div><dt className="text-xs text-muted-foreground">{k}</dt><dd>{v}</dd></div>;
}
