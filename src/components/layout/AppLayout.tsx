import { Buscador } from "./Buscador";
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
  History,
  DatabaseZap,
  Store,
  ShieldAlert,
  Bot,
  Menu,
  LogOut,
  ChevronLeft,
  ChevronDown,
  Bike,
  SearchCheck,
  Gauge,
} from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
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
import { ThemeToggle } from "@/lib/theme";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";

// descripcion: subtítulo del encabezado de la página (si la página no trae uno propio).
type NavItem = {
  to: string;
  label: string;
  icon: typeof Users2;
  soloAdmin?: boolean;
  descripcion?: string;
};
type NavGrupo = { id: string; label: string; items: NavItem[] };

// Menú agrupado por área. Cada grupo es un acordeón: se abre solo el del módulo actual.
const INICIO: NavItem = {
  to: "/",
  label: "Inicio",
  icon: LayoutDashboard,
  descripcion: "Panel ejecutivo: indicadores clave, tendencias y alertas de toda la operación.",
};
// Única página del rol fill_rate; el personal la ve en «Desempeño».
const FILL_RATE: NavItem = {
  to: RUTA_FILL_RATE,
  label: "Fill rate",
  icon: Gauge,
  descripcion:
    "Fill rate de los comercios: evolución, comercios bajo el mínimo, productos no encontrados y pedidos con faltantes.",
};
const GRUPOS: NavGrupo[] = [
  {
    id: "Choppers",
    label: "Choppers",
    items: [
      {
        to: "/flota",
        label: "Choppers",
        icon: Bike,
        descripcion: "Choppers, su estado, horario y desempeño de la semana.",
      },
      {
        to: "/turnos",
        label: "Turnos",
        icon: CalendarClock,
        soloAdmin: true,
        descripcion: "Horarios semanales y cobertura frente a la demanda.",
      },
      {
        to: "/asistencia",
        label: "Asistencia",
        icon: CalendarCheck,
        soloAdmin: true,
        descripcion: "Asistencia de los choppers fijos a sus turnos.",
      },
      {
        to: "/reclutamiento",
        label: "Reclutamiento",
        icon: UserPlus,
        soloAdmin: true,
        descripcion: "Candidatos, entrevistas y capacitación.",
      },
      {
        to: "/documentos",
        label: "Documentos",
        icon: FileText,
        soloAdmin: true,
        descripcion: "Modelos de documentos y documentos generados de los choppers.",
      },
    ],
  },
  {
    id: "Operación",
    label: "Operación",
    items: [
      {
        to: "/tiempos",
        label: "Cargar pedidos",
        icon: Timer,
        descripcion: "Carga de pedidos desde JSON con sus tiempos por etapa y productos.",
      },
      {
        to: "/mapas",
        label: "Mapas",
        icon: Map,
        descripcion: "Cobertura por zona y zonas operativas de los choppers.",
      },
      {
        to: "/comercios",
        label: "Comercios",
        icon: Store,
        descripcion: "Calidad por comercio: fill rate, tiempos, faltantes y fichas operativas.",
      },
      {
        to: "/investigacion-clientes",
        label: "Investigación de clientes",
        icon: SearchCheck,
        descripcion: "Encuestas a clientes y mejoras sugeridas.",
      },
      {
        to: "/bot-casos",
        label: "Casos del bot",
        icon: Bot,
        descripcion: "Respuestas del bot de Slack y sus pruebas.",
      },
    ],
  },
  {
    id: "Desempeño",
    label: "Desempeño",
    items: [
      {
        to: "/feedback",
        label: "Rendimiento",
        icon: MessageSquareText,
        descripcion: "Detalle de pedidos, tiempos por etapa y feedback a los choppers.",
      },
      FILL_RATE,
      {
        to: "/incidencias",
        label: "Incidencias",
        icon: ShieldAlert,
        descripcion: "Faltas y sucesos de los choppers con su consecuencia sugerida.",
      },
    ],
  },
  {
    id: "Finanzas",
    label: "Finanzas",
    items: [
      {
        to: "/deudas",
        label: "Cobranza",
        icon: Wallet,
        descripcion: "Deudas de los choppers, cuotas por cobrar y pagos.",
      },
    ],
  },
  {
    id: "Inventario",
    label: "Inventario",
    items: [
      {
        to: "/stock",
        label: "Bolsas y stock",
        icon: Package,
        descripcion: "Consulta saldos, registra entregas y ajusta la reposición de cada chopper.",
      },
      {
        to: "/uniformes",
        label: "Uniformes y bolsos",
        icon: Shirt,
        soloAdmin: true,
        descripcion: "Stock en sede, entregas y proveedores de camisas, chaquetas y bolsos.",
      },
    ],
  },
  {
    id: "Reportes",
    label: "Reportes",
    items: [
      {
        to: "/reunion",
        label: "Reunión semanal",
        icon: Users2,
        descripcion: "Informe de la semana para la reunión, con enlace para compartir.",
      },
      {
        to: "/estado-datos",
        label: "Revisar datos",
        icon: DatabaseZap,
        descripcion: "Cargas de pedidos y pedidos con datos por revisar.",
      },
    ],
  },
  {
    id: "Administración",
    label: "Administración",
    items: [
      {
        to: "/usuarios",
        label: "Usuarios",
        icon: UserCog,
        soloAdmin: true,
        descripcion: "Personas con acceso al panel y su rol.",
      },
      {
        to: "/configuracion",
        label: "Configuración",
        icon: Settings,
        soloAdmin: true,
        descripcion: "Estándares, umbrales, mensajes y avisos del panel.",
      },
      {
        to: "/historial",
        label: "Historial",
        icon: History,
        soloAdmin: true,
        descripcion: "Registro de cambios hechos en el panel.",
      },
    ],
  },
];

const esActivo = (to: string, pathname: string) =>
  to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(to + "/");

function NavLinks({ onNavigate, colapsada }: { onNavigate?: () => void; colapsada?: boolean }) {
  const { esAdmin, rol } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const soloFillRate = rol === "fill_rate";
  const grupos = soloFillRate
    ? []
    : GRUPOS.map((g) => ({ ...g, items: g.items.filter((i) => !i.soloAdmin || esAdmin) })).filter(
        (g) => g.items.length > 0,
      );
  const rutas = grupos.flatMap((g) => g.items);
  const principales = [
    { label: "Trabajo diario", links: ["/flota", "/deudas", "/stock", "/incidencias"] },
    { label: "Pedidos", links: ["/tiempos", "/estado-datos", "/feedback", "/fill-rate"] },
  ];
  const otros = grupos
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => !principales.some((b) => b.links.includes(i.to))),
    }))
    .filter((g) => g.items.length);
  const enlace = (i: NavItem) => {
    const Icono = i.icon;
    const activo = esActivo(i.to, pathname);
    return (
      <Link
        key={i.to}
        to={i.to}
        onClick={onNavigate}
        title={i.label}
        aria-label={i.label}
        aria-current={activo ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-sidebar-accent",
          colapsada && "justify-center px-1",
          activo ? "bg-primary/15 font-bold text-foreground" : "text-sidebar-foreground",
        )}
      >
        <Icono className={cn("size-[18px] shrink-0", activo && "text-primary")} />
        {!colapsada && <span>{i.label}</span>}
      </Link>
    );
  };
  return (
    <nav className="space-y-4 px-3 py-2" aria-label="Menú principal">
      {enlace(soloFillRate ? FILL_RATE : INICIO)}
      {!soloFillRate &&
        principales.map((b) => (
          <div key={b.label} className="space-y-0.5">
            {!colapsada && (
              <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-[.13em] text-muted-foreground">
                {b.label}
              </p>
            )}
            {b.links.map((url) => {
              const i = rutas.find((x) => x.to === url);
              return i ? enlace(i) : null;
            })}
          </div>
        ))}
      {otros.length > 0 && (
        <div className="border-t pt-3">
          {otros.map((g) => {
            const nombre =
              (
                {
                  Choppers: "Personal",
                  Operación: "Zonas y clientes",
                  Inventario: "Uniformes",
                  Reportes: "Reportes",
                } as Record<string, string>
              )[g.label] ?? g.label;
            const Icono = g.items[0]!.icon;
            if (colapsada || g.items.length === 1)
              return <div key={g.id}>{g.items.map(enlace)}</div>;
            return (
              <Collapsible key={g.id} defaultOpen={g.items.some((i) => esActivo(i.to, pathname))}>
                <CollapsibleTrigger className="group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-sidebar-accent">
                  <Icono className="size-[18px]" />
                  {nombre}
                  <ChevronDown className="ml-auto size-4 text-muted-foreground group-data-[state=open]:rotate-180" />
                </CollapsibleTrigger>
                <CollapsibleContent className="ml-4 border-l pl-1">
                  {g.items.map(enlace)}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>
      )}
    </nav>
  );
}

function Logo({ compacta }: { compacta?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-5 py-5 text-sidebar-foreground">
      <img src="/logo.png" alt="Choppi" className="size-8 shrink-0 rounded-lg" />
      {!compacta && (
        <span className="text-lg font-extrabold tracking-tight">
          Choppi{" "}
          <span className="text-xs font-medium tracking-normal text-muted-foreground">
            Operations
          </span>
        </span>
      )}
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

  async function cerrarSesion() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="ops flex min-h-screen w-full bg-background">
      {/* Sidebar escritorio */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-r border-sidebar-border bg-sidebar transition-all md:flex md:flex-col",
          colapsada ? "w-16" : "w-64",
        )}
      >
        <Logo compacta={colapsada} />
        <NavLinks colapsada={colapsada} />
        <div className="mt-auto p-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-center text-sidebar-foreground"
            onClick={() => setColapsada((v) => !v)}
            aria-label={colapsada ? "Expandir menú" : "Colapsar menú"}
          >
            <ChevronLeft className={cn("size-4 transition-transform", colapsada && "rotate-180")} />
          </Button>
        </div>
      </aside>

      {/* Sidebar móvil */}
      <Sheet open={abierto} onOpenChange={setAbierto}>
        <SheetContent
          side="left"
          className="w-64 overflow-y-auto text-sidebar-foreground bg-sidebar p-0"
        >
          <Logo />
          <NavLinks onNavigate={() => setAbierto(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b bg-card/95 backdrop-blur px-4 py-3">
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
              <nav
                aria-label="Ruta"
                className="hidden truncate text-sm font-medium text-muted-foreground md:block"
              >
                {breadcrumbs.filter(Boolean).join("   /   ")}
              </nav>
            )}
            <p className="truncate text-sm font-semibold md:hidden">{titulo}</p>
          </div>

          {rol !== "fill_rate" && <Buscador />}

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
                <div className="truncate text-xs font-normal text-muted-foreground">
                  {perfil?.email}
                </div>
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

        <main className="mx-auto w-full max-w-[1680px] min-w-0 flex-1 p-4 md:p-6 xl:p-8">
          {/* Encabezado común de todas las páginas: título, descripción y acciones. */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">{titulo}</h1>
              {subtitulo && (
                <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">{subtitulo}</p>
              )}
            </div>
            {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
