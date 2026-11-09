// Mapa de zonas con Leaflet y teselas claras tipo Google (CARTO Voyager). Solo en el navegador: se carga con lazy() desde MapaZonasLazy.
import { useEffect, type ReactNode } from "react";
import { Circle, MapContainer, Popup, Rectangle, TileLayer, ZoomControl, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { ciudadInfo, colorMotivo } from "@/lib/zona-operativa";

export type ZonaMapa = { clave: string; lat: number; lng: number; radio_m: number; motivo: string | null; popup?: ReactNode };

// Límites de la ciudad con un margen: el mapa no se aleja de la zona que se está marcando.
const limites = (ciudad: string): [[number, number], [number, number]] => {
  const c = ciudadInfo(ciudad);
  return [[c.lat[0] - c.margen, c.lng[0] - c.margen], [c.lat[1] + c.margen, c.lng[1] + c.margen]];
};
// Al cambiar de ciudad se cambian primero los límites (si no, el mapa se queda atrapado en los de la ciudad anterior).
function Centrar({ ciudad }: { ciudad: string }) {
  const mapa = useMap();
  useEffect(() => { const c = ciudadInfo(ciudad); mapa.setMaxBounds(limites(ciudad)); mapa.setView(c.centro, c.zoom); }, [ciudad, mapa]);
  return null;
}
function AlTocar({ onTocar }: { onTocar: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onTocar(e.latlng.lat, e.latlng.lng) });
  return null;
}

export default function MapaZonas({ ciudad, zonas, onTocar, seleccion, onElegir, alto = "h-[420px]" }: {
  ciudad: string; zonas: ZonaMapa[]; onTocar?: (lat: number, lng: number) => void;
  seleccion?: string | null; onElegir?: (clave: string) => void; alto?: string;
}) {
  const c = ciudadInfo(ciudad);
  return (
    // isolate: los z-index internos de Leaflet (400+) quedan dentro del mapa y no tapan diálogos ni menús.
    <div className={`${alto} relative isolate z-0 w-full overflow-hidden rounded-lg border`}>
      <MapContainer center={c.centro} zoom={c.zoom} minZoom={11} maxBounds={limites(ciudad)} maxBoundsViscosity={1} zoomControl={false} className="h-full w-full" scrollWheelZoom>
        {/* Estilo claro tipo Google Maps (CARTO Voyager, datos de OpenStreetMap), sin clave. */}
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png" subdomains="abcd" maxZoom={20} />
        <ZoomControl position="bottomright" />
        {/* Borde del área que se puede marcar. */}
        <Rectangle bounds={[[c.lat[0], c.lng[0]], [c.lat[1], c.lng[1]]]} pathOptions={{ color: "#52514e", weight: 1.5, dashArray: "6 6", fill: false, interactive: false }} />
        <Centrar ciudad={ciudad} />
        {onTocar && <AlTocar onTocar={onTocar} />}
        {zonas.map((z) => {
          const color = z.motivo ? colorMotivo(z.motivo) : "#52514e";
          const activa = seleccion === z.clave;
          return (
            <Circle key={z.clave} center={[z.lat, z.lng]} radius={z.radio_m}
              pathOptions={{ color, fillColor: color, fillOpacity: activa ? 0.35 : 0.2, weight: activa ? 4 : 2, dashArray: z.motivo ? undefined : "6 6" }}
              eventHandlers={onElegir ? { click: (e) => { e.originalEvent.stopPropagation(); onElegir(z.clave); } } : {}}>
              {z.popup && <Popup>{z.popup}</Popup>}
            </Circle>
          );
        })}
      </MapContainer>
    </div>
  );
}
