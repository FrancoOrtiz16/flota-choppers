import { Rocket } from "lucide-react";
import { EstadoVacio } from "@/components/EstadoVacio";

export function Proximamente({ fase, detalle }: { fase: string; detalle: string }) {
  return <EstadoVacio icono={Rocket} titulo={`Disponible en la ${fase}`} descripcion={detalle} />;
}
