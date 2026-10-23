import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { PostulacionForm } from "@/components/reclutamiento/PostulacionForm";
import { enviarPostulacion } from "@/lib/postulacion.functions";

export const Route = createFileRoute("/postular")({
  head: () => ({ meta: [
    { title: "Postúlate como chopper — Choppi" },
    { name: "description", content: "Envía tu postulación a Choppi con tu nombre y celular. Registro básico de nuevos choppers." },
    { property: "og:title", content: "Postúlate como chopper — Choppi" },
    { property: "og:description", content: "Envía tus datos para postularte al equipo de choppers de Choppi." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: PostularPage,
});

function PostularPage() {
  const [enviado, setEnviado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const enviar = useServerFn(enviarPostulacion);
  return <main className="min-h-screen bg-background px-5 py-8 sm:py-12">
    <div className="mx-auto max-w-xl">
      <header className="mb-8 flex items-center gap-3 border-b pb-5"><img src="/logo.png" alt="Choppi" className="size-12 rounded-lg" /><span className="text-xl font-bold">Choppi</span></header>
      {enviado ? <section className="space-y-4 py-12"><CheckCircle2 className="size-12 text-state-activo" /><h1 className="text-2xl font-bold">Postulación recibida</h1><p className="text-muted-foreground">Gracias por tu interés en Choppi. El equipo de reclutamiento revisará tus datos.</p></section> : <>
        <h1 className="mb-7 text-3xl font-bold">Postúlate como chopper</h1>
        <PostulacionForm publico guardando={guardando} onSubmit={async (data) => { setGuardando(true); try { await enviar({ data }); setEnviado(true); } finally { setGuardando(false); } }} />
      </>}
    </div>
  </main>;
}