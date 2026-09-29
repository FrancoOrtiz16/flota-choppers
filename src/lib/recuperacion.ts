// Detecta el enlace de "Olvidé mi contraseña" apenas carga la página, antes de que el cliente de Supabase
// procese y borre el token de la URL. Mientras la marca exista, la app obliga a crear la contraseña nueva.
const CLAVE = "choppi-recuperacion";

function leerHash(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.hash.replace(/^#/, ""));
}

export function marcarRecuperacion() {
  try {
    sessionStorage.setItem(CLAVE, "1");
  } catch {}
}

export function limpiarRecuperacion() {
  try {
    sessionStorage.removeItem(CLAVE);
  } catch {}
}

export function enRecuperacion(): boolean {
  try {
    return sessionStorage.getItem(CLAVE) === "1";
  } catch {
    return false;
  }
}

/** Error que Supabase devuelve en la URL cuando el enlace venció o ya se usó. */
export const errorEnlace: string | null = (() => {
  const h = leerHash();
  const codigo = h.get("error_code");
  if (!codigo && !h.get("error")) return null;
  return codigo === "otp_expired"
    ? "El enlace venció o ya fue usado. Pide uno nuevo desde \"Olvidé mi contraseña\"."
    : (h.get("error_description")?.replace(/\+/g, " ") ?? "El enlace no es válido.");
})();

if (leerHash().get("type") === "recovery") marcarRecuperacion();
