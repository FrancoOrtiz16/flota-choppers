// Roles del panel. admin y soporte son el personal (ven todo lo que permite RLS); fill_rate solo ve la página
// /fill-rate (las funciones fill_rate_* de la base) y la base no le deja leer nada más (is_active_staff lo excluye).
export const ROLES = ["admin", "soporte", "fill_rate"] as const;
export type AppRole = (typeof ROLES)[number];
export const NOMBRE_ROL: Record<AppRole, string> = { admin: "Administrador", soporte: "Soporte", fill_rate: "Fill rate (comercios)" };
// Página a la que se limita el rol fill_rate.
export const RUTA_FILL_RATE = "/fill-rate";
// Con varios roles manda el de más acceso.
export const rolPrincipal = (roles: string[]): AppRole | null =>
  roles.includes("admin") ? "admin" : roles.includes("soporte") ? "soporte" : roles.includes("fill_rate") ? "fill_rate" : null;
