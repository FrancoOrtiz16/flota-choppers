import { useState } from "react";
import { Plus, X } from "lucide-react";
import { agregarFrase } from "@/lib/bot-casos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Lista de frases que se agregan y quitan una por una (ejemplos, escaleras). Cada frase se puede corregir en su lugar.
export function ListaEditable({ id, etiqueta, ayuda, valores, onChange, numerada }: {
  id: string; etiqueta: string; ayuda?: string; valores: string[]; onChange: (v: string[]) => void; numerada?: boolean;
}) {
  const [nueva, setNueva] = useState("");
  const [aviso, setAviso] = useState("");
  const agregar = () => {
    const lista = agregarFrase(valores, nueva);
    if (!lista) { setAviso(nueva.trim() ? "Esa frase ya está en la lista." : ""); return; }
    onChange(lista);
    setNueva("");
    setAviso("");
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{etiqueta} <span className="font-normal text-muted-foreground">({valores.length})</span></legend>
      {ayuda && <p className="text-xs text-muted-foreground">{ayuda}</p>}
      {valores.length > 0 && (
        <ol className="space-y-1">
          {valores.map((v, i) => (
            <li key={i} className="flex items-center gap-2">
              {numerada && <span className="w-5 text-right text-xs tabular-nums text-muted-foreground">{i + 1}.</span>}
              <Input aria-label={`${etiqueta} ${i + 1}`} value={v} onChange={(e) => onChange(valores.map((x, j) => (j === i ? e.target.value : x)))} />
              <Button type="button" variant="ghost" size="icon" aria-label={`Quitar «${v}»`} onClick={() => onChange(valores.filter((_, j) => j !== i))}><X className="size-4" /></Button>
            </li>
          ))}
        </ol>
      )}
      <div className="flex gap-2">
        <Input id={id} aria-label={`Nueva frase: ${etiqueta}`} placeholder="Nueva frase…" value={nueva} onChange={(e) => { setNueva(e.target.value); setAviso(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregar(); } }} />
        <Button type="button" variant="outline" onClick={agregar} disabled={!nueva.trim()}><Plus className="mr-1 size-4" />Agregar</Button>
      </div>
      {aviso && <p className="text-xs text-state-inactivo">{aviso}</p>}
    </fieldset>
  );
}
