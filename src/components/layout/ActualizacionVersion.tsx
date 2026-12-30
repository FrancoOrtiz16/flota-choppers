import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { obtenerVersionPublicada } from "@/lib/version.functions";
import { Button } from "@/components/ui/button";

declare const __APP_VERSION__: string;

const INTERVALO_MS = 2 * 60_000;
const ESPERA_RECARGA_S = 60;
const CLAVE_RECARGA = "choppi-recarga-version";

function recargar() {
  try {
    sessionStorage.setItem(CLAVE_RECARGA, String(Date.now()));
  } catch {}
  window.location.reload();
}

// Evita bucles de recarga si el servidor todavía responde la versión vieja justo después de publicar.
function recargoHacePoco() {
  try {
    return Date.now() - Number(sessionStorage.getItem(CLAVE_RECARGA) ?? 0) < 30_000;
  } catch {
    return false;
  }
}

/**
 * Mantiene a todos los usuarios en la última versión publicada: consulta al servidor cada pocos minutos
 * y al volver a la pestaña; si hay una versión nueva avisa y recarga la página.
 */
export function ActualizacionVersion() {
  const [nueva, setNueva] = useState(false);
  const [segundos, setSegundos] = useState(ESPERA_RECARGA_S);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    let activo = true;

    const revisar = async () => {
      try {
        const { version } = await obtenerVersionPublicada();
        if (activo && version && version !== __APP_VERSION__ && !recargoHacePoco()) setNueva(true);
      } catch {
        // Sin conexión o servidor reiniciando: se reintenta en la próxima revisión.
      }
    };
    const alVolver = () => {
      if (document.visibilityState === "visible") void revisar();
    };
    // Tras publicar, los archivos de la versión anterior dejan de existir; si falla su carga, recarga.
    const alFallarCarga = (e: Event) => {
      e.preventDefault();
      if (!recargoHacePoco()) recargar();
    };

    void revisar();
    const intervalo = window.setInterval(revisar, INTERVALO_MS);
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    window.addEventListener("vite:preloadError", alFallarCarga);
    return () => {
      activo = false;
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
      window.removeEventListener("vite:preloadError", alFallarCarga);
    };
  }, []);

  useEffect(() => {
    if (!nueva) return;
    // Si la pestaña no está a la vista, no hay nada que el usuario pierda: recarga de inmediato.
    if (document.visibilityState === "hidden") return recargar();
    const t = window.setInterval(() => setSegundos((s) => s - 1), 1000);
    const alOcultar = () => document.visibilityState === "hidden" && recargar();
    document.addEventListener("visibilitychange", alOcultar);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", alOcultar);
    };
  }, [nueva]);

  useEffect(() => {
    if (nueva && segundos <= 0) recargar();
  }, [nueva, segundos]);

  if (!nueva) return null;
  return (
    <div role="alert" className="fixed inset-x-0 bottom-0 z-[100] flex justify-center p-4">
      <div className="flex max-w-xl flex-wrap items-center gap-3 rounded-xl border bg-card shadow-card p-4 text-card-foreground shadow-lg">
        <RefreshCw className="size-5 shrink-0 text-primary" aria-hidden />
        <p className="flex-1 text-sm">
          <b>Hay una nueva versión de Choppi Operations.</b> La página se actualizará en {Math.max(segundos, 0)} s. Guarda lo que estés editando.
        </p>
        <Button size="sm" onClick={recargar}>Actualizar ahora</Button>
      </div>
    </div>
  );
}
