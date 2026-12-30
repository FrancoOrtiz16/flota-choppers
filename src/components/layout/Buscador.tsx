import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Command,
  CommandInput,
  CommandList,
  CommandItem,
  CommandEmpty,
} from "@/components/ui/command";
import { PedidoForm } from "@/components/pedidos/PedidoForm";

export function Buscador() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  const [pedido, setPedido] = useState<string | null>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setQ(texto.trim()), 250);
    return () => clearTimeout(timer);
  }, [texto]);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["buscar", q],
    enabled: open && q.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("buscar_operacion", { _texto: q });
      if (error) throw error;
      return data;
    },
  });
  return (
    <>
      <button
        className="flex items-center gap-2 rounded-xl border bg-muted/60 px-3 py-2 text-sm text-muted-foreground sm:min-w-64"
        onClick={() => setOpen(true)}
        aria-label="Buscar en Choppi"
      >
        <Search size={16} />
        <span className="hidden sm:inline">Buscar en Choppi</span>
        <kbd className="ml-auto hidden text-xs sm:block">Ctrl K</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="p-3">
          <DialogTitle className="px-2 pt-2">Buscar en Choppi</DialogTitle>
          <Command shouldFilter={false}>
            <CommandInput
              maxLength={80}
              value={texto}
              onValueChange={setTexto}
              placeholder="Nombre, cédula, pedido, comercio o deuda"
            />
            <CommandList>
              <CommandEmpty>
                {texto.trim().length < 2
                  ? "Escribe al menos dos caracteres"
                  : q !== texto.trim() || isLoading
                    ? "Buscando…"
                    : isError
                      ? "No se pudo completar la búsqueda"
                      : "Sin coincidencias"}
              </CommandEmpty>
              {q === texto.trim() &&
                data?.map((r) => (
                  <CommandItem
                    key={r.tipo + r.id + r.titulo}
                    value={r.tipo + r.id + r.titulo}
                    onSelect={() => {
                      setOpen(false);
                      setTexto("");
                      if (r.tipo === "Pedido") setPedido(r.id);
                      else if (r.tipo === "Comercio")
                        void navigate({ to: "/comercios/$id", params: { id: r.id } });
                      else
                        void navigate({
                          to: "/flota/$id",
                          params: { id: r.id },
                          search: r.tipo === "Deuda" ? { deuda: r.titulo } : {},
                        });
                    }}
                  >
                    <span className="w-20 shrink-0 text-xs text-muted-foreground">{r.tipo}</span>
                    <span>
                      {r.titulo}
                      <small className="block text-muted-foreground">{r.detalle}</small>
                    </span>
                  </CommandItem>
                ))}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
      {pedido && <PedidoForm pedidoId={pedido} abierto onCerrar={() => setPedido(null)} />}
    </>
  );
}
