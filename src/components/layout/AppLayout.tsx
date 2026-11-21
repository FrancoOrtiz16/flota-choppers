import { useState, type ReactNode } from "react";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Users2,
  Map,
  Package,
  Shirt,
  FileText,
  Wallet,
  MessageSquareText,
  Timer,
  CalendarCheck,
  CalendarClock,
  UserCog,
  UserPlus,
  Settings,
  History, DatabaseZap, Store, ShieldAlert, Bot,
  Menu,
  LogOut,
  Search,
  ChevronLeft,
  ChevronDown,
  Bike,
  SearchCheck,
  Gauge,
} from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { NOMBRE_ROL, RUTA_FILL_RATE } from "@/lib/roles";
import { semanaPasada } from "@/lib/feedback";
import { useConteoPendientes } from "@/lib/tardanzas";
import { ThemeToggle } from "@/lib/theme";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";

// descripcion: subtítulo del encabezado de la página (si la página no trae uno propio).
type NavItem = { to: string; label: string; icon: typeof Users2; soloAdmin?: boolean; descripcion?: string };
type NavGrupo = { id: string; label: string; items: NavItem[] };

// Menú agrupado por área. Cada grupo es un acordeón: se abre solo el del módulo actual (y los que el usuario deje abiertos).
const INICIO: NavItem = { to: "/", label: "Resumen", icon: LayoutDashboard, descripcion: "Panel ejecutivo: indicadores clave, tendencias y alertas de toda la operación." };
// Única página del rol fill_rate; el personal la ve en «Día a día».
const FILL_RATE: NavItem = { to: RUTA_FILL_RATE, label: "Fill rate", icon: Gauge, descripcion: "Fill rate de los comercios: evolución, comercios bajo el mínimo, productos no encontrados y pedidos con faltantes." };
const GRUPOS: NavGrupo[] = [
  { id: "operacion", label: "Día a día", items: [
    { to: "/flota", label: "Flota", icon: Bike, descripcion: "Choppers, su estado, horario y desempeño de la semana." },
    { to: "/turnos", label: "Turnos", icon: CalendarClock, soloAdmin: true, descripcion: "Horarios semanales y cobertura frente a la demanda." },
    { to: "/asistencia", label: "Asistencia", icon: CalendarCheck, soloAdmin: true, descripcion: "Asistencia de los choppers fijos a sus turnos." },
    { to: "/mapas", label: "Mapas", icon: Map, descripcion: "Cobertura por zona y zonas operativas de los choppers." },
    { to: "/comercios", label: "Comercios", icon: Store, descripcion: "Calidad por comercio: fill rate, tiempos, faltantes y fichas operativas." },
    FILL_RATE,
  ] },
  { id: "seguimiento", label: "Pedidos y desempeño", items: [
    { to: "/tiempos", label: "Tiempos (cargar pedidos)", icon: Timer, descripcion: "Carga de pedidos desde JSON con sus tiempos por etapa y productos." },
    { to: "/feedback", label: "Feedback", icon: MessageSquareText, descripcion: "Detalle de pedidos, tardanzas por justificar y feedback a los choppers." },
    { to: "/reunion", label: "Reunión semanal", icon: Users2, descripcion: "Informe de la semana para la reunión, con enlace para compartir." },
    { to: "/estado-datos", label: "Estado de los datos", icon: DatabaseZap, descripcion: "Cargas de pedidos y pedidos con datos por revisar." },
  ] },
  { id: "inventario", label: "Cobranza e inventario", items: [
    { to: "/deudas", label: "Cobranza", icon: Wallet, descripcion: "Deudas de los choppers, cuotas por cobrar y pagos." },
    { to: "/uniformes", label: "Uniformes y bolsos", icon: Shirt, soloAdmin: true, descripcion: "Stock en sede, entregas y proveedores de camisas, chaquetas y bolsos." },
    { to: "/stock", label: "Stock", icon: Package, descripcion: "Inventario de la sede, soporte y choppers, con conciliación." },
  ] },
  { id: "calidad", label: "Calidad y clientes", items: [
    { to: "/incidencias", label: "Incidencias", icon: ShieldAlert, descripcion: "Faltas y sucesos de los choppers con su consecuencia sugerida." },
    { to: "/bot-casos", label: "Casos del bot", icon: Bot, descripcion: "Respuestas del bot de Slack y sus pruebas." },
    { to: "/investigacion-clientes", label: "Investigación de clientes", icon: SearchCheck, descripcion: "Encuestas a clientes y mejoras sugeridas." },
  ] },
  { id: "personal", label: "Personal", items: [
    { to: "/reclutamiento", label: "Reclutamiento", icon: UserPlus, soloAdmin: true, descripcion: "Candidatos, entrevistas y capacitación." },
    { to: "/documentos", label: "Documentos", icon: FileText, soloAdmin: true, descripcion: "Modelos de documentos y documentos generados de los choppers." },
  ] },
  { id: "admin", label: "Administración", items: [
    { to: "/usuarios", label: "Usuarios", icon: UserCog, soloAdmin: true, descripcion: "Personas con acceso al panel y su rol." },
    { to: "/configuracion", label: "Configuración", icon: Settings, soloAdmin: true, descripcion: "Estándares, umbrales, mensajes y avisos del panel." },
    { to: "/historial", label: "Historial", icon: History, soloAdmin: true, descripcion: "Registro de cambios hechos en el panel." },
  ] },
];

const esActivo = (to: string, pathname: string) => (to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(to + "/"));

const CLAVE_GRUPOS = "choppi-menu-grupos";
function leerGrupos(): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(CLAVE_GRUPOS) ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}
function guardarGrupos(ids: string[]) { try { localStorage.setItem(CLAVE_GRUPOS, JSON.stringify(ids)); } catch { /* sin almacenamiento: no pasa nada */ } }

function NavLinks({ onNavigate, colapsada }: { onNavigate?: () => void; colapsada?: boolean }) {
  const { esAdmin, esPersonal, rol } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const soloFillRate = rol === "fill_rate";
  // Feedback: tardanzas de la semana pasada que faltan por justificar antes de la reunión.
  const semana = semanaPasada();
  const { data: pendientes } = useConteoPendientes(semana.desde, semana.hasta, esPersonal);
  const grupos = soloFillRate ? [] : GRUPOS.map((g) => ({ ...g, items: g.items.filter((i) => !i.soloAdmin || esAdmin) })).filter((g) => g.items.length > 0);
  const grupoActual = grupos.find((g) => g.items.some((i) => esActivo(i.to, pathname)))?.id;
  const [abiertos, setAbiertos] = useState<string[]>(() => leerGrupos());
  const alternar = (id: string, abrir: boolean) => setAbiertos((prev) => {
    const sig = abrir ? [...new Set([...prev, id])] : prev.filter((x) => x !== id);
    guardarGrupos(sig);
    return sig;
  });

  const badge = (cuantos: number, enIcono?: boolean) => (
    <span title={`${cuantos} tardanzas de la semana pasada por justificar`} className={cn("rounded-full bg-state-error px-1.5 text-xs font-semibold text-white", enIcono ? "absolute right-1 top-0.5 text-[10px]" : "ml-auto")}>
      {cuantos}<span className="sr-only"> tardanzas por justificar</span>
    </span>
  );

  const enlace = (item: NavItem, anidado?: boolean) => {
    const activo = esActivo(item.to, pathname);
    const Icono = item.icon;
    return (
      <Link
        key={item.to}
        to={item.to}
        onClick={onNavigate}
        title={item.label}
        aria-current={activo ? "page" : undefined}
        className={cn(
          "relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
          "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
          activo && "bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary",
          anidado && !colapsada && "pl-4",
          colapsada && "justify-center px-2",
        )}
      >
        <Icono className="size-4 shrink-0" aria-hidden />
        {!colapsada && <span className="truncate">{item.label}</span>}
        {item.to === "/feedback" && !!pendientes && badge(pendientes, colapsada)}
      </Link>
    );
  };

  // Menú angosto: solo íconos, con una línea entre grupos (el nombre del grupo queda en el «title» de cada ícono).
  if (colapsada) {
    return (
      <nav className="flex flex-col gap-1 p-2" aria-label="Menú principal">
        {enlace(soloFillRate ? FILL_RATE : INICIO)}
        {grupos.map((g) => (
          <div key={g.id} className="flex flex-col gap-1 border-t border-sidebar-border pt-1">{g.items.map((i) => enlace(i))}</div>
        ))}
      </nav>
    );
  }

  return (
    <nav className="flex flex-col gap-1 p-2" aria-label="Menú principal">
      {enlace(soloFillRate ? FILL_RATE : INICIO)}
      {grupos.map((g) => {
        const abierto = abiertos.includes(g.id) || g.id === grupoActual;
        const tieneFeedback = g.items.some((i) => i.to === "/feedback");
        return (
          <Collapsible key={g.id} open={abierto} onOpenChange={(o) => alternar(g.id, o)} className="mt-1">
            <CollapsibleTrigger
              disabled={g.id === grupoActual}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground transition-colors",
                "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground disabled:cursor-default disabled:hover:bg-transparent",
                g.id === grupoActual && "text-primary disabled:hover:text-primary",
              )}
            >
              <span className="flex-1 truncate text-left">{g.label}</span>
              {!abierto && tieneFeedback && !!pendientes && badge(pendientes)}
              <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", !abierto && "-rotate-90")} aria-hidden />
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-1 pt-1">
              {g.items.map((i) => enlace(i, true))}
            </CollapsibleContent>
          </Collapsible>
        );
      })}
    </nav>
  );
}

function Logo({ compacta }: { compacta?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-3 py-4">
      <img src="/logo.png" alt="Choppi" className="size-8 shrink-0 rounded-lg" />
      {!compacta && <span className="text-base font-semibold">Choppi Flota</span>}
    </div>
  );
}

// Descripción del encabezado según el menú (solo en la página exacta, no en sus fichas).
const descripcionDeRuta = (pathname: string) =>
  [INICIO, ...GRUPOS.flatMap((g) => g.items)].find((i) => i.to === pathname)?.descripcion;

export function AppLayout({
  titulo,
  descripcion,
  breadcrumbs,
  acciones,
  children,
}: {
  titulo: string;
  descripcion?: ReactNode;
  breadcrumbs?: string[];
  acciones?: ReactNode;
  children: ReactNode;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const subtitulo = descripcion ?? descripcionDeRuta(pathname);
  const [abierto, setAbierto] = useState(false);
  const [colapsada, setColapsada] = useState(false);
  const { perfil, rol } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busqueda, setBusqueda] = useState("");

  async function cerrarSesion() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  function buscar(e: React.FormEvent) {
    e.preventDefault();
    if (!busqueda.trim()) return;
    navigate({ to: "/flota", search: { q: busqueda.trim() } });
  }

  return (
    <div className="flex min-h-screen w-full bg-background">
      {/* Sidebar escritorio */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-r border-sidebar-border bg-sidebar transition-all md:flex md:flex-col",
          colapsada ? "w-16" : "w-60",
        )}
      >
        <Logo compacta={colapsada} />
        <NavLinks colapsada={colapsada} />
        <div className="mt-auto p-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-center"
            onClick={() => setColapsada((v) => !v)}
            aria-label={colapsada ? "Expandir menú" : "Colapsar menú"}
          >
            <ChevronLeft className={cn("size-4 transition-transform", colapsada && "rotate-180")} />
          </Button>
        </div>
      </aside>

      {/* Sidebar móvil */}
      <Sheet open={abierto} onOpenChange={setAbierto}>
        <SheetContent side="left" className="w-64 bg-sidebar p-0">
          <Logo />
          <NavLinks onNavigate={() => setAbierto(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b bg-card px-4 py-3">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setAbierto(true)}
            aria-label="Abrir menú"
          >
            <Menu className="size-5" />
          </Button>

          <div className="min-w-0 flex-1">
            {breadcrumbs && breadcrumbs.length > 0 && (
              <nav aria-label="Ruta" className="truncate text-xs text-muted-foreground">{breadcrumbs.filter(Boolean).join(" / ")}</nav>
            )}
            <p className="truncate text-sm font-semibold md:hidden">{titulo}</p>
          </div>

          {rol !== "fill_rate" && <form onSubmit={buscar} className="order-last w-full md:order-none md:w-64">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar chopper…"
                aria-label="Buscar chopper por nombre, cédula o ID"
                className="rounded-full bg-muted pl-8"
              />
            </div>
          </form>}

          <ThemeToggle />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-2">
                <span className="max-w-28 truncate">{perfil?.nombre || "Usuario"}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>
                <div className="truncate font-medium">{perfil?.nombre || "Usuario"}</div>
                <div className="truncate text-xs font-normal text-muted-foreground">{perfil?.email}</div>
                <div className="mt-1 text-xs font-normal text-primary">
                  {rol ? NOMBRE_ROL[rol] : "Sin rol"}
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={cerrarSesion}>
                <LogOut className="mr-2 size-4" />
                Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main className="min-w-0 flex-1 p-4 md:p-6">
          {/* Encabezado común de todas las páginas: título, descripción y acciones. */}
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b pb-4">
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-bold tracking-tight">{titulo}</h1>
              {subtitulo && <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">{subtitulo}</p>}
            </div>
            {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
