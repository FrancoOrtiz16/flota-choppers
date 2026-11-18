// Interpreta un JSON de pedidos (de cualquier sistema) y lo convierte en filas listas para importar_pedidos_json.
// Acepta: una lista de pedidos, un objeto que contiene la lista (p. ej. { "data": [...] }), un solo pedido o
// JSON por líneas. Los datos anidados se aplanan (chopper.cedula, tiempos.entregado) y los historiales de estados
// ([{ "estado": "entregado", "fecha": "…" }]) se convierten en las marcas de tiempo de cada etapa.
import { extraerProductos, noEncontrados, type LineaProducto } from "@/lib/productos-pedido";

export type TipoCampo = "texto" | "fecha" | "entero" | "numero" | "booleano" | "programacion" | "estado";
export type DefCampo = { campo: string; nombre: string; tipo: TipoCampo; grupo: string; alias: string[]; ayuda?: string };

const n = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Alias ya normalizados (sin tildes, espacios ni guiones). Se comparan con la ruta completa y con el último tramo.
export const CAMPOS: DefCampo[] = [
  { campo: "codigo_pedido", nombre: "Código del pedido", tipo: "texto", grupo: "Pedido", alias: ["codigopedido", "codigo", "ordercode", "orderid", "ordernumber", "numeropedido", "numerodepedido", "idpedido", "pedidoid", "pedido", "order", "referencia", "reference", "id"] },
  { campo: "id_chopper_sistema", nombre: "ID del chopper en el sistema", tipo: "texto", grupo: "Chopper", alias: ["idchoppersistema", "idchopper", "chopperid", "idsistema", "driverid", "riderid", "courierid", "shopperid", "idrepartidor", "repartidorid", "deliverymanid"] },
  { campo: "cedula_chopper", nombre: "Cédula del chopper", tipo: "texto", grupo: "Chopper", alias: ["cedulachopper", "choppercedula", "drivercedula", "ridercedula", "repartidorcedula", "cedula", "ci", "dni", "driverdocument", "chopperdocumento", "documento"] },
  { campo: "telefono_chopper", nombre: "Teléfono del chopper", tipo: "texto", grupo: "Chopper", alias: ["telefonochopper", "choppertelefono", "chopperphone", "chopperwhatsapp", "driverphone", "riderphone", "repartidortelefono", "whatsappchopper", "whatsapp"], ayuda: "Solo se usa para encontrar al chopper." },
  { campo: "nombre_chopper", nombre: "Nombre del chopper", tipo: "texto", grupo: "Chopper", alias: ["nombrechopper", "choppernombre", "choppername", "chopper", "drivername", "ridername", "shoppername", "couriername", "repartidor", "nombrerepartidor", "repartidornombre"], ayuda: "Último recurso: solo si hay un único chopper con ese nombre." },
  { campo: "comercio", nombre: "Comercio", tipo: "texto", grupo: "Pedido", alias: ["comercio", "comercionombre", "nombrecomercio", "store", "storename", "tienda", "tiendanombre", "merchant", "merchantname", "branch", "branchname", "sucursal", "restaurant"] },
  { campo: "tipo_programacion", nombre: "Tipo (inmediato / programado)", tipo: "programacion", grupo: "Pedido", alias: ["tipoprogramacion", "programacion", "deliverytype", "tipoentrega", "scheduled", "isscheduled", "programado", "tipodepedido", "tipo", "type"] },
  { campo: "programado_para", nombre: "Hora programada de entrega", tipo: "fecha", grupo: "Pedido", alias: ["programadopara", "fechaprogramada", "horaprogramada", "scheduledfor", "scheduledat", "scheduledtime", "scheduleddate", "deliverywindowstart", "ventanaentrega", "ventanadeentrega", "entregaprogramada"], ayuda: "Si el pedido trae hora programada, se toma como programado aunque no haya un campo «tipo»." },
  { campo: "creado_at", nombre: "Creado", tipo: "fecha", grupo: "Tiempos", alias: ["creadoat", "creado", "fechacreacion", "fechadecreacion", "createdat", "created", "orderedat", "fechapedido", "placedat", "fecha"] },
  { campo: "primera_asignacion_at", nombre: "Primera asignación (si se reasignó)", tipo: "fecha", grupo: "Tiempos", alias: ["primeraasignacionat", "primeraasignacion", "asignacioninicial", "asignadoinicial", "primerasignado", "firstassignedat", "firstassigned", "firstassignmentat", "originalassignedat"], ayuda: "Solo si el pedido pasó por otro chopper: hora en que se asignó por primera vez." },
  { campo: "asignado_at", nombre: "Asignado al chopper que entregó", tipo: "fecha", grupo: "Tiempos", alias: ["asignadoat", "asignado", "fechaasignacion", "assignedat", "assigned", "acceptedat", "aceptadoat", "driverassignedat", "ultimaasignacionat", "ultimaasignacion", "reasignadoat", "reassignedat", "lastassignedat"], ayuda: "Si hubo reasignación, la hora en que lo recibió el chopper final (la última asignación)." },
  { campo: "picking_at", nombre: "Llegó al comercio / inicia selección", tipo: "fecha", grupo: "Tiempos", alias: ["pickingat", "picking", "llegadacomercioat", "llegadacomercio", "llegadaalcomercio", "arrivedatstore", "arrivedstoreat", "storearrivalat", "atstoreat", "inicioseleccion"] },
  { campo: "inicio_picking_at", nombre: "Inició el picking (1.er producto confirmado)", tipo: "fecha", grupo: "Tiempos", alias: ["iniciopickingat", "iniciopicking", "iniciodelpicking", "inicioelpicking", "pickingstartedat", "startedpickingat", "pickingstart", "firstitemat", "firstproductat", "firstitempickedat", "primerproductoat", "primerproducto", "primerproductoconfirmado"], ayuda: "Hora en que se confirmó el primer producto del pedido." },
  { campo: "ultimo_producto_at", nombre: "Último producto confirmado", tipo: "fecha", grupo: "Tiempos", alias: ["ultimoproductoat", "ultimoproducto", "ultimoproductoconfirmado", "lastitemat", "lastproductat", "lastitempickedat", "pickinglastitemat"], ayuda: "Fin real de la selección. Si es posterior al checkout, se usa el checkout." },
  { campo: "checkout_at", nombre: "Terminó selección / caja", tipo: "fecha", grupo: "Tiempos", alias: ["checkoutat", "checkout", "finseleccion", "pickingfinishedat", "pickingcompletedat", "pickedat", "cajaat", "readyat"] },
  { campo: "en_camino_at", nombre: "En camino al cliente", tipo: "fecha", grupo: "Tiempos", alias: ["encaminoat", "encamino", "onthewayat", "ontheway", "dispatchedat", "pickedupat", "intransitat", "salidaat", "enrutaat", "departedat"] },
  { campo: "entregado_at", nombre: "Entregado", tipo: "fecha", grupo: "Tiempos", alias: ["entregadoat", "entregado", "fechaentrega", "fechadeentrega", "deliveredat", "delivered", "completedat", "finalizadoat", "entregaat"] },
  { campo: "cantidad_productos_pedidos", nombre: "Productos pedidos", tipo: "entero", grupo: "Productos", alias: ["cantidadproductospedidos", "productospedidos", "itemscount", "totalitems", "itemsordered", "orderedproducts", "cantidadproductos", "numitems", "itemscantidad", "productoscantidad"] },
  { campo: "cantidad_productos_surtidos", nombre: "Productos surtidos", tipo: "entero", grupo: "Productos", alias: ["cantidadproductossurtidos", "productossurtidos", "itemsfound", "pickeditems", "itemspicked", "foundproducts", "surtidos"] },
  { campo: "productos_eliminados", nombre: "Productos eliminados", tipo: "entero", grupo: "Productos", alias: ["productoseliminados", "removeditems", "itemsremoved", "eliminados", "itemsnotfound", "notfound"] },
  { campo: "reemplazos_ofrecidos", nombre: "Reemplazos ofrecidos", tipo: "entero", grupo: "Productos", alias: ["reemplazosofrecidos", "replacementsoffered", "substitutionsoffered", "sustitucionesofrecidas"] },
  { campo: "reemplazos_aceptados", nombre: "Reemplazos aceptados", tipo: "entero", grupo: "Productos", alias: ["reemplazosaceptados", "replacementsaccepted", "substitutionsaccepted", "sustitucionesaceptadas"] },
  { campo: "reemplazos_rechazados", nombre: "Reemplazos rechazados", tipo: "entero", grupo: "Productos", alias: ["reemplazosrechazados", "replacementsrejected", "substitutionsrejected", "sustitucionesrechazadas"] },
  { campo: "bolsas", nombre: "Bolsas Choppi usadas", tipo: "entero", grupo: "Productos", alias: ["bolsaschoppi", "bolsas", "cantidadbolsas", "bolsasusadas", "bolsaschopper", "bags", "bagsused", "choppibags"], ayuda: "Se descuentan del stock del chopper en el producto marcado como bolsa (Stock → Productos), en lugar del consumo fijo." },
  { campo: "distancia_km", nombre: "Distancia (km)", tipo: "numero", grupo: "Entrega", alias: ["distanciakm", "distancia", "distancekm", "distance", "km", "kilometros", "distancem", "distancemeters", "distanciametros", "metros"], ayuda: "Si la clave indica metros (distance_m, metros), se convierte a km." },
  { campo: "calificacion_cliente", nombre: "Calificación (1 a 5)", tipo: "entero", grupo: "Cliente", alias: ["calificacioncliente", "calificacion", "rating", "customerrating", "estrellas", "stars", "score"] },
  { campo: "comentario_cliente", nombre: "Comentario del cliente", tipo: "texto", grupo: "Cliente", alias: ["comentariocliente", "comentario", "comment", "customercomment", "review"] },
  { campo: "comentarios_predefinidos", nombre: "Comentarios predefinidos", tipo: "texto", grupo: "Cliente", alias: ["comentariospredefinidos", "predefinedcomments", "ratingtags", "tags", "etiquetascalificacion", "ratingreasons"], ayuda: "Varios se guardan separados por « | »." },
  { campo: "vehiculo_pedido", nombre: "Vehículo usado en el pedido", tipo: "texto", grupo: "Chopper", alias: ["vehiculopedido", "vehiculo", "vehicle", "vehicletype", "tipovehiculo", "vehiculousado"], ayuda: "Moto o Carro. Importa para los choppers «Ambos»." },
  { campo: "cliente_id", nombre: "ID del cliente", tipo: "texto", grupo: "Cola del mismo cliente", alias: ["clienteid", "idcliente", "customerid", "userid", "idusuario", "clientid", "buyerid"], ayuda: "Con el mismo chopper, los pedidos encadenados de un cliente forman un lote (pedidos en cola)." },
  { campo: "lote_id", nombre: "Lote (si el sistema lo trae)", tipo: "texto", grupo: "Cola del mismo cliente", alias: ["loteid", "lote", "batchid", "batch", "grupoid"], ayuda: "Si no viene, el lote se detecta solo." },
  { campo: "posicion_en_lote", nombre: "Posición en el lote", tipo: "entero", grupo: "Cola del mismo cliente", alias: ["posicionenlote", "posicionlote", "batchposition", "positioninbatch"] },
  { campo: "pedidos_en_lote", nombre: "Pedidos en el lote", tipo: "entero", grupo: "Cola del mismo cliente", alias: ["pedidosenlote", "pedidoslote", "batchsize", "ordersinbatch"] },
  { campo: "cancelado", nombre: "Cancelado (sí / no)", tipo: "booleano", grupo: "Cancelación", alias: ["cancelado", "cancelled", "canceled", "iscancelled", "iscanceled"] },
  { campo: "reasignaciones", nombre: "Veces reasignado", tipo: "entero", grupo: "Reasignación", alias: ["reasignaciones", "cantidadreasignaciones", "numreasignaciones", "vecesreasignado", "reassignments", "reassignmentcount", "reassigncount", "reasignado"], ayuda: "0 si nunca cambió de chopper." },
  { campo: "id_chopper_anterior", nombre: "ID del chopper anterior", tipo: "texto", grupo: "Reasignación", alias: ["idchopperanterior", "chopperanteriorid", "chopperanterioridsistema", "idsistemachopperanterior", "previouschopperid", "previousdriverid", "previousriderid"], ayuda: "Quién tenía el pedido antes. Se busca solo por ID del sistema o cédula." },
  { campo: "cedula_chopper_anterior", nombre: "Cédula del chopper anterior", tipo: "texto", grupo: "Reasignación", alias: ["cedulachopperanterior", "chopperanteriorcedula", "previouschoppercedula", "previousdrivercedula", "previousdriverdocument"] },
  { campo: "estado", nombre: "Estado del pedido", tipo: "estado", grupo: "Cancelación", alias: ["estadoorigen", "estado", "status", "orderstatus", "estatus", "estadopedido"], ayuda: "Si dice «cancelado», el pedido se marca como cancelado." },
  { campo: "motivo_cancelacion", nombre: "Motivo de cancelación", tipo: "texto", grupo: "Cancelación", alias: ["motivocancelacion", "cancelreason", "cancellationreason", "motivocancelado", "razoncancelacion"] },
];
// Marcas de cada etapa del pedido, en orden.
export const CAMPOS_FECHA = ["creado_at", "primera_asignacion_at", "asignado_at", "picking_at", "inicio_picking_at", "checkout_at", "en_camino_at", "entregado_at"];

// Estado de un historial → etapa. El orden importa: «no entregado» no debe leerse como «entregado».
const ETAPA_DE_ESTADO: [RegExp, string][] = [
  [/cancel|anulad|rechaz/, "cancelado_at"],
  // Antes que «entregado»: «no entregado» o «entrega fallida» no son una entrega.
  [/noentreg|sinentreg|fallid|fail|devuel|return|retorn|reembols|refund|perdid|incomplet/, "fallido_at"],
  [/entreg|deliver|complet|finaliz/, "entregado_at"],
  [/camino|ontheway|dispatch|pickedup|transit|ruta|salio|enviado/, "en_camino_at"],
  [/checkout|caja|pago|pagado|ready|listo|finseleccion|pickingfinished|pickingcompleted/, "checkout_at"],
  // Antes que «picking»: el primer producto confirmado es el inicio real del picking, no la llegada.
  [/iniciopicking|iniciodelpicking|pickingstart|primerproducto|firstitem|firstproduct/, "inicio_picking_at"],
  [/picking|arriv|llego|llegada|comercio|seleccion|store/, "picking_at"],
  [/asign|assign|accept|acept|tomado/, "asignado_at"],
  [/cread|creat|nuevo|new|placed|recibid|pendiente/, "creado_at"],
];
const CLAVES_ESTADO = ["estado", "status", "evento", "event", "etapa", "stage", "tipo", "type", "name", "nombre"];
const CLAVES_FECHA_EVENTO = ["fecha", "date", "at", "time", "timestamp", "hora", "createdat", "fechahora", "datetime", "ts"];

type Plano = Record<string, unknown>;
// productos: la lista de productos del pedido (formato «productos_detalle»), o null si no trae.
export type Registro = { plano: Plano; indice: number; productos?: LineaProducto[] | null };

function aplanar(valor: unknown, ruta: string, destino: Plano) {
  if (valor === null || valor === undefined) return;
  if (Array.isArray(valor)) {
    if (!valor.length) return;
    if (valor.every((v) => v === null || typeof v !== "object")) { destino[ruta] = valor.join(", "); return; }
    const objetos = valor.filter((v): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v));
    // Historial de estados: cada elemento trae un estado y una fecha.
    const evento = (o: Record<string, unknown>) => {
      const ks = Object.keys(o);
      const kEstado = ks.find((k) => CLAVES_ESTADO.includes(n(k)) && typeof o[k] === "string");
      const kFecha = ks.find((k) => CLAVES_FECHA_EVENTO.includes(n(k)) || /(^|_)at$|fecha|date|time/i.test(k));
      return kEstado && kFecha ? { estado: String(o[kEstado]), fecha: o[kFecha] } : null;
    };
    const eventos = objetos.map(evento);
    if (objetos.length && eventos.every(Boolean)) {
      let asignaciones = 0;
      for (const e of eventos) {
        const est = n(e!.estado);
        const etapa = ETAPA_DE_ESTADO.find(([re]) => re.test(est))?.[1];
        // Si un estado se repite, vale la primera vez que ocurrió; salvo la asignación: si se repite es una
        // reasignación, y cuenta la última (la del chopper que entregó). La primera queda aparte.
        if (etapa === "asignado_at") {
          if (!asignaciones++) destino[`${ruta} → primera_asignacion_at`] = e!.fecha;
          destino[`${ruta} → asignado_at`] = e!.fecha;
        } else if (etapa && destino[`${ruta} → ${etapa}`] === undefined) destino[`${ruta} → ${etapa}`] = e!.fecha;
      }
      if (asignaciones) destino[`${ruta} → reasignaciones`] = asignaciones - 1;
      destino[`${ruta} → último estado`] = eventos[eventos.length - 1]!.estado;
      return;
    }
    if (objetos.length === 1) aplanar(objetos[0], ruta, destino);
    else destino[`${ruta} (cantidad)`] = valor.length;
    return;
  }
  if (typeof valor === "object") {
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) aplanar(v, ruta ? `${ruta}.${k}` : k, destino);
    return;
  }
  destino[ruta] = valor;
}

// Busca la lista de pedidos dentro del JSON: la lista de objetos más larga (hasta 4 niveles).
function buscarLista(v: unknown, prof = 0): Record<string, unknown>[] | null {
  if (Array.isArray(v)) {
    const objs = v.filter((x) => x && typeof x === "object" && !Array.isArray(x)) as Record<string, unknown>[];
    return objs.length ? objs : null;
  }
  if (!v || typeof v !== "object" || prof > 3) return null;
  let mejor: Record<string, unknown>[] | null = null;
  for (const x of Object.values(v as Record<string, unknown>)) {
    const l = buscarLista(x, prof + 1);
    if (l && (!mejor || l.length > mejor.length)) mejor = l;
  }
  return mejor;
}

export function leerJson(texto: string): Registro[] {
  const t = texto.trim().replace(/^\uFEFF/, "");
  if (!t) throw new Error("Pega el JSON o sube un archivo .json.");
  let datos: unknown;
  try {
    datos = JSON.parse(t);
  } catch {
    // JSON por líneas: un pedido por línea.
    const lineas = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    try { datos = lineas.map((l) => JSON.parse(l)); } catch { throw new Error("El texto no es un JSON válido. Revisa comas, comillas y llaves."); }
  }
  let lista = buscarLista(datos);
  if (!lista && datos && typeof datos === "object") lista = [datos as Record<string, unknown>];
  if (!lista?.length) throw new Error("No se encontraron pedidos en el JSON.");
  return lista.map((o, indice) => { const plano: Plano = {}; aplanar(o, "", plano); return { plano, indice, productos: extraerProductos(o) }; });
}

export type ClaveJson = { clave: string; ejemplos: string[]; presentes: number };
export function clavesDisponibles(registros: Registro[]): ClaveJson[] {
  const mapa = new Map<string, ClaveJson>();
  for (const r of registros) {
    for (const [k, v] of Object.entries(r.plano)) {
      const c = mapa.get(k) ?? { clave: k, ejemplos: [], presentes: 0 };
      c.presentes++;
      if (c.ejemplos.length < 3 && v !== "" && !c.ejemplos.includes(String(v))) c.ejemplos.push(String(v).slice(0, 60));
      mapa.set(k, c);
    }
  }
  return [...mapa.values()];
}

export type Mapeo = Record<string, string | null>;

// Propone qué clave del JSON corresponde a cada campo. Prioridad: ruta completa exacta, luego último tramo,
// luego etapas deducidas de un historial de estados. Cada clave se usa para un solo campo.
export function proponerMapeo(claves: ClaveJson[]): Mapeo {
  const usadas = new Set<string>();
  const mapeo: Mapeo = {};
  const ultimo = (k: string) => n(k.split(/[.→]/).pop() ?? k);
  for (const def of CAMPOS) {
    const candidatos: [number, string][] = [];
    for (const { clave } of claves) {
      if (usadas.has(clave)) continue;
      const completa = n(clave), fin = ultimo(clave);
      const i = def.alias.indexOf(completa);
      const j = def.alias.indexOf(fin);
      // Un «.id» anidado (cliente.id, comercio.id) no es el código del pedido; «pedido.id» sí (coincide completo).
      if (def.campo === "codigo_pedido" && i < 0 && fin === "id") continue;
      if (def.campo === "cedula_chopper" && j >= 0 && i < 0 && /cliente|customer|client|user/.test(completa)) continue;
      // chopper_anterior.cedula no es la cédula del chopper que entregó.
      if (!def.campo.endsWith("_anterior") && j >= 0 && i < 0 && /anterior|previous|previo/.test(completa)) continue;
      if (i >= 0) candidatos.push([i, clave]);
      else if (j >= 0) candidatos.push([100 + j, clave]);
      else if ((def.tipo === "fecha" || def.campo === "reasignaciones") && clave.endsWith(`→ ${def.campo}`)) candidatos.push([200, clave]);
      else if (def.campo === "estado" && clave.endsWith("→ último estado")) candidatos.push([200, clave]);
    }
    candidatos.sort((a, b) => a[0] - b[0]);
    const elegido = candidatos[0]?.[1] ?? null;
    mapeo[def.campo] = elegido;
    if (elegido) usadas.add(elegido);
  }
  // La cancelación también puede venir del historial de estados.
  if (!mapeo["cancelado"]) mapeo["cancelado"] = claves.find((c) => c.clave.endsWith("→ cancelado_at"))?.clave ?? null;
  return mapeo;
}

// ---------- Conversión de valores ----------
const FECHA_TEXTO = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?\s*m\.?)?)?$/i;
export type OrdenFecha = "dia-mes" | "mes-dia";

export function ordenDeFechas(valores: unknown[]): OrdenFecha {
  let mesDia = false;
  for (const v of valores) {
    const m = typeof v === "string" ? FECHA_TEXTO.exec(v.trim()) : null;
    if (!m) continue;
    if (Number(m[1]) > 12) return "dia-mes";
    if (Number(m[2]) > 12) mesDia = true;
  }
  return mesDia ? "mes-dia" : "dia-mes";
}

// Devuelve la fecha en ISO (UTC). Con zona horaria se respeta tal cual; sin zona se interpreta en hora de Caracas (UTC−4).
export function aFecha(v: unknown, orden: OrdenFecha = "dia-mes"): string | null | undefined {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") {
    if (v > 1e12) return new Date(v).toISOString();
    if (v > 1e9) return new Date(v * 1000).toISOString();
    return undefined;
  }
  const t = String(v).trim();
  if (/^\d{10}(\d{3})?$/.test(t)) return aFecha(Number(t), orden);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(t);
  if (iso) {
    const conZona = !!iso[7];
    const base = t.replace(" ", "T");
    const d = new Date(conZona ? base : `${base.length === 10 ? `${base}T00:00:00` : base}-04:00`);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  }
  const m = FECHA_TEXTO.exec(t);
  if (m) {
    const [, p1 = "", p2 = "", a0 = "", h = "0", mi = "0", s = "0"] = m;
    const [d, mes] = orden === "mes-dia" ? [p2, p1] : [p1, p2];
    const anio = a0.length === 2 ? `20${a0}` : a0;
    let hora = Number(h);
    const ampm = m[7]?.toLowerCase().replace(/[^ap]/g, "");
    if (ampm === "p" && hora < 12) hora += 12;
    if (ampm === "a" && hora === 12) hora = 0;
    const r = new Date(`${anio}-${mes.padStart(2, "0")}-${d.padStart(2, "0")}T${String(hora).padStart(2, "0")}:${mi}:${s.padStart(2, "0")}-04:00`);
    return Number.isNaN(r.getTime()) ? undefined : r.toISOString();
  }
  const libre = new Date(t);
  return Number.isNaN(libre.getTime()) ? undefined : libre.toISOString();
}

const aNumero = (v: unknown): number | null | undefined => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  const t = String(v).trim().replace(/\s/g, "");
  const normal = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(",", ".");
  const x = Number(normal.replace(/[^\d.-]/g, ""));
  return normal.match(/\d/) && Number.isFinite(x) ? x : undefined;
};
const aBooleano = (v: unknown): boolean | null | undefined => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  const t = n(String(v));
  if (["si", "yes", "true", "1", "verdadero", "cancelado", "cancelled", "canceled"].includes(t)) return true;
  if (["no", "false", "0", "falso"].includes(t)) return false;
  return undefined;
};

export type PedidoJson = {
  orden: number; codigo_pedido: string;
  id_chopper_sistema: string | null; cedula_chopper: string | null; telefono_chopper: string | null; nombre_chopper: string | null;
  comercio: string | null; tipo_programacion: "asap" | "programmed" | null;
  // Fecha y hora de entrega que pidió el cliente (programados).
  programado_para: string | null;
  creado_at: string | null; primera_asignacion_at: string | null; asignado_at: string | null; picking_at: string | null; inicio_picking_at: string | null; ultimo_producto_at: string | null; checkout_at: string | null; en_camino_at: string | null; entregado_at: string | null;
  cantidad_productos_pedidos: number | null; cantidad_productos_surtidos: number | null; productos_eliminados: number | null;
  reemplazos_ofrecidos: number | null; reemplazos_aceptados: number | null; reemplazos_rechazados: number | null; bolsas: number | null;
  distancia_km: number | null; calificacion_cliente: number | null; comentario_cliente: string | null; comentarios_predefinidos: string | null; vehiculo_pedido: "Moto" | "Carro" | null;
  cancelado: boolean | null; motivo_cancelacion: string | null;
  reasignaciones: number | null; id_chopper_anterior: string | null; cedula_chopper_anterior: string | null;
  // Estado tal como lo informa el sistema de origen (p. ej. «completed», «fallido»).
  estado: string | null;
  cliente_id: string | null; lote_id: string | null; posicion_en_lote: number | null; pedidos_en_lote: number | null;
  // Solo si el JSON trae la lista: la base reemplaza los productos guardados del pedido por estos.
  productos_detalle?: LineaProducto[];
};
export type Fila = { pedido: PedidoJson; avisos: string[]; errores: string[] };

export function convertir(registros: Registro[], mapeo: Mapeo): Fila[] {
  const ordenes = Object.fromEntries(CAMPOS_FECHA.map((c) => [c, ordenDeFechas(registros.map((r) => (mapeo[c] ? r.plano[mapeo[c]!] : null)))]));
  const ordenUltimo = ordenDeFechas(registros.map((r) => (mapeo["ultimo_producto_at"] ? r.plano[mapeo["ultimo_producto_at"]!] : null)));
  const ordenProgramado = mapeo["programado_para"] ? ordenDeFechas(registros.map((r) => r.plano[mapeo["programado_para"]!])) : "dia-mes";
  const enMetros = !!mapeo["distancia_km"] && /metro|meters|(^|[._])m$|distancem$/i.test(mapeo["distancia_km"]!);

  return registros.map(({ plano, indice, productos }) => {
    const avisos: string[] = [];
    const errores: string[] = [];
    const bruto = (campo: string) => (mapeo[campo] ? plano[mapeo[campo]!] : undefined);
    const texto = (campo: string) => { const v = bruto(campo); return v === undefined || v === null || String(v).trim() === "" ? null : String(v).trim(); };
    const fecha = (campo: string, nombre: string) => {
      const v = bruto(campo);
      const r = aFecha(v, ordenes[campo]);
      if (r === undefined) { avisos.push(`«${nombre}» no es una fecha válida (${String(v).slice(0, 30)}); se omite.`); return null; }
      return r;
    };
    const entero = (campo: string, nombre: string, min = 0, max = Number.MAX_SAFE_INTEGER) => {
      const v = aNumero(bruto(campo));
      if (v === undefined) { avisos.push(`«${nombre}» no es un número; se omite.`); return null; }
      if (v === null) return null;
      const e = Math.round(v);
      if (e < min || e > max) { avisos.push(`«${nombre}» fuera de rango (${e}); se omite.`); return null; }
      return e;
    };

    const codigo = texto("codigo_pedido");
    if (!codigo) errores.push("Sin código de pedido: no se puede cargar.");

    const tipoBruto = bruto("tipo_programacion");
    let tipo: PedidoJson["tipo_programacion"] = null;
    if (typeof tipoBruto === "boolean") tipo = tipoBruto ? "programmed" : "asap";
    else if (tipoBruto != null && String(tipoBruto).trim()) {
      const t = n(String(tipoBruto));
      tipo = /program|schedul|agend|reserv|true|^si$/.test(t) ? "programmed" : "asap";
    }

    let km = aNumero(bruto("distancia_km"));
    if (km === undefined) { avisos.push("La distancia no es un número; se omite."); km = null; }
    if (km != null && enMetros) km = km / 1000;
    if (km != null && km < 0) { avisos.push("Distancia negativa; se omite."); km = null; }

    // Sin un campo «tipo», un pedido con hora programada de entrega es programado.
    const programado = mapeo["programado_para"] ? aFecha(bruto("programado_para"), ordenProgramado) : null;
    if (programado === undefined) avisos.push("«Hora programada de entrega» no es una fecha válida; se omite.");
    if (!tipo && programado) tipo = "programmed";

    let cancelado = aBooleano(bruto("cancelado"));
    // Si la clave de «cancelado» es una fecha del historial, basta con que exista.
    if (cancelado === undefined && mapeo["cancelado"]?.endsWith("→ cancelado_at")) cancelado = true;
    if (cancelado === undefined) { avisos.push("«Cancelado» no se entiende como sí o no; se omite."); cancelado = null; }
    const estado = texto("estado");
    if (estado && /cancel|anulad|rechaz/.test(n(estado))) cancelado = true;

    const vehBruto = texto("vehiculo_pedido");
    const veh = vehBruto ? n(vehBruto) : "";
    const vehiculo: PedidoJson["vehiculo_pedido"] = /moto|bike|motorcycle/.test(veh) ? "Moto" : /carro|car|auto/.test(veh) ? "Carro" : null;
    if (vehBruto && !vehiculo) avisos.push(`«Vehículo» no se entiende como Moto o Carro (${vehBruto.slice(0, 20)}); se omite.`);
    const ultimo = aFecha(bruto("ultimo_producto_at"), ordenUltimo);
    if (ultimo === undefined) avisos.push("«Último producto confirmado» no es una fecha válida; se omite.");
    // Varios comentarios predefinidos (separados por barra o punto y coma) se guardan separados por « | ».
    const predef = texto("comentarios_predefinidos")?.split(/\s*[|;]\s*/).filter(Boolean).join(" | ") || null;

    const pedido: PedidoJson = {
      orden: indice, codigo_pedido: codigo ?? "",
      id_chopper_sistema: texto("id_chopper_sistema"), cedula_chopper: texto("cedula_chopper"),
      telefono_chopper: texto("telefono_chopper"), nombre_chopper: texto("nombre_chopper"),
      comercio: texto("comercio"), tipo_programacion: tipo, programado_para: programado ?? null,
      creado_at: fecha("creado_at", "Creado"), primera_asignacion_at: fecha("primera_asignacion_at", "Primera asignación"), asignado_at: fecha("asignado_at", "Asignado"), picking_at: fecha("picking_at", "Llegó al comercio"), inicio_picking_at: fecha("inicio_picking_at", "Inició el picking"),
      ultimo_producto_at: ultimo ?? null,
      checkout_at: fecha("checkout_at", "Terminó selección"), en_camino_at: fecha("en_camino_at", "En camino"), entregado_at: fecha("entregado_at", "Entregado"),
      cantidad_productos_pedidos: entero("cantidad_productos_pedidos", "Productos pedidos"),
      cantidad_productos_surtidos: entero("cantidad_productos_surtidos", "Productos surtidos"),
      productos_eliminados: entero("productos_eliminados", "Productos eliminados"),
      reemplazos_ofrecidos: entero("reemplazos_ofrecidos", "Reemplazos ofrecidos"),
      reemplazos_aceptados: entero("reemplazos_aceptados", "Reemplazos aceptados"),
      reemplazos_rechazados: entero("reemplazos_rechazados", "Reemplazos rechazados"),
      bolsas: entero("bolsas", "Bolsas Choppi usadas", 0, 100),
      distancia_km: km, calificacion_cliente: entero("calificacion_cliente", "Calificación", 1, 5),
      comentario_cliente: texto("comentario_cliente"), comentarios_predefinidos: predef, vehiculo_pedido: vehiculo, cancelado, motivo_cancelacion: texto("motivo_cancelacion"),
      // «reasignado: true/false» también vale (1 o 0 reasignaciones).
      reasignaciones: typeof bruto("reasignaciones") === "boolean" ? Number(bruto("reasignaciones")) : entero("reasignaciones", "Veces reasignado", 0, 50),
      id_chopper_anterior: texto("id_chopper_anterior"), cedula_chopper_anterior: texto("cedula_chopper_anterior"),
      estado,
      cliente_id: texto("cliente_id"), lote_id: texto("lote_id"),
      posicion_en_lote: entero("posicion_en_lote", "Posición en el lote", 1, 50), pedidos_en_lote: entero("pedidos_en_lote", "Pedidos en el lote", 1, 50),
    };

    // Con la lista de productos, los totales que no vengan en el JSON salen de ella (base del fill rate).
    if (productos?.length) {
      pedido.productos_detalle = productos;
      pedido.cantidad_productos_pedidos ??= productos.length;
      pedido.cantidad_productos_surtidos ??= productos.length - noEncontrados(productos);
      pedido.productos_eliminados ??= noEncontrados(productos);
    }

    // Las marcas deben ir en orden; si no, los tiempos por etapa saldrían negativos.
    // En un pedido reasignado, el chopper anterior pudo llegar al comercio antes de la última asignación: eso no es un error.
    const reasignado = !!pedido.reasignaciones || (!!pedido.primera_asignacion_at && !!pedido.asignado_at && pedido.primera_asignacion_at < pedido.asignado_at);
    const previas = reasignado && pedido.asignado_at ? CAMPOS_FECHA.filter((c) => c !== "asignado_at" && CAMPOS_FECHA.indexOf(c) > CAMPOS_FECHA.indexOf("asignado_at") && (pedido[c as keyof PedidoJson] as string | null ?? "9") < pedido.asignado_at!) : [];
    if (previas.length) avisos.push(`Reasignado después de «${CAMPOS.find((d) => d.campo === previas[0])?.nombre}»: esa etapa la hizo el chopper anterior y no cuenta para ninguno.`);
    const secuencia = CAMPOS_FECHA.filter((c) => !(reasignado && c === "asignado_at")).map((c) => [c, pedido[c as keyof PedidoJson] as string | null] as const).filter(([, v]) => v);
    for (let i = 1; i < secuencia.length; i++) {
      if (secuencia[i]![1]! < secuencia[i - 1]![1]!) {
        const nom = (c: string) => CAMPOS.find((d) => d.campo === c)?.nombre ?? c;
        avisos.push(`«${nom(secuencia[i]![0])}» es anterior a «${nom(secuencia[i - 1]![0])}»: revisa las horas.`);
        break;
      }
    }
    if (pedido.cantidad_productos_surtidos != null && pedido.cantidad_productos_pedidos != null && pedido.cantidad_productos_surtidos > pedido.cantidad_productos_pedidos)
      avisos.push(`Surtidos (${pedido.cantidad_productos_surtidos}) > pedidos (${pedido.cantidad_productos_pedidos}).`);
    if (!pedido.cancelado && !pedido.inicio_picking_at && (pedido.picking_at || pedido.checkout_at))
      avisos.push("Sin «Inició el picking»: la selección se medirá desde la llegada al comercio (estimada).");
    if (!pedido.comercio) avisos.push("Sin comercio: si el pedido es nuevo se guarda como «Sin comercio».");
    if (!pedido.id_chopper_sistema && !pedido.cedula_chopper && !pedido.telefono_chopper && !pedido.nombre_chopper) avisos.push("No trae datos del chopper.");
    return { pedido, avisos, errores };
  });
}

// Excel guarda fechas como número de días desde 1899-12-30, sin zona horaria: se interpretan en hora de Caracas (UTC−4).
export function fechaDeSerialExcel(serie: number): string | null {
  if (!Number.isFinite(serie) || serie <= 0 || serie > 100_000) return null;
  return new Date(Math.round((serie - 25569) * 86_400_000) + 4 * 3_600_000).toISOString();
}

// Minutos entre dos marcas (para la vista previa).
export const minutosEntre = (a: string | null, b: string | null) => (a && b ? Math.round((new Date(b).getTime() - new Date(a).getTime()) / 6000) / 10 : null);

// Busca el chopper igual que la base de datos, para mostrar en la vista previa a quién se asignará cada pedido.
export type ChopperBusqueda = { id: string | null; nombre: string | null; codigo: string | null; id_sistema: string | null; cedula: string | null; whatsapp: string | null };
export function buscarChopper(p: PedidoJson, choppers: ChopperBusqueda[]): { chopper: ChopperBusqueda; via: string } | null {
  const tel = (t: string | null) => {
    const d = (t ?? "").replace(/\D/g, "");
    return /^58\d{10}$/.test(d) ? `0${d.slice(2)}` : /^4\d{9}$/.test(d) ? `0${d}` : d;
  };
  const porId = p.id_chopper_sistema && choppers.find((c) => c.id_sistema && c.id_sistema === p.id_chopper_sistema);
  if (porId) return { chopper: porId, via: "ID del sistema" };
  const ced = (p.cedula_chopper ?? "").replace(/\D/g, "");
  const porCedula = ced && choppers.find((c) => c.cedula === ced);
  if (porCedula) return { chopper: porCedula, via: "Cédula" };
  const t = tel(p.telefono_chopper);
  const porTel = t && choppers.find((c) => c.whatsapp === t);
  if (porTel) return { chopper: porTel, via: "Teléfono" };
  const nom = (p.nombre_chopper ?? "").trim().toLowerCase();
  const porNombre = nom ? choppers.filter((c) => (c.nombre ?? "").trim().toLowerCase() === nom) : [];
  if (porNombre.length === 1) return { chopper: porNombre[0]!, via: "Nombre" };
  return null;
}

export const EJEMPLO_JSON = `[
  {
    "codigo_pedido": "P-10458",
    "chopper": { "id_sistema": "8841", "cedula": "V-24.567.890", "nombre": "María Pérez" },
    "comercio": "Automercado Chacao",
    "tipo": "asap",
    "tiempos": {
      "creado": "2026-09-30T14:02:10-04:00",
      "asignado": "2026-09-30T14:03:45-04:00",
      "llegada_comercio": "2026-09-30T14:15:20-04:00",
      "checkout": "2026-09-30T14:31:02-04:00",
      "en_camino": "2026-09-30T14:36:40-04:00",
      "entregado": "2026-09-30T14:52:05-04:00"
    },
    "productos": { "pedidos": 3, "surtidos": 2, "eliminados": 1 },
    "productos_detalle": [
      { "sku": "7591002000011", "nombre": "Harina PAN 1 kg", "cantidad_pedida": 2, "cantidad_surtida": 2, "estado": "Encontrado" },
      { "sku": "7591016850012", "nombre": "Leche completa 1 L", "cantidad_pedida": 1, "cantidad_surtida": 0, "estado": "No encontrado" },
      { "sku": "7590011205158", "nombre": "Pan de sándwich", "cantidad_pedida": 1, "cantidad_surtida": 1, "estado": "Reemplazado", "reemplazo": "Pan integral" }
    ],
    "distancia_km": 3.4,
    "calificacion": 5,
    "comentario": "Muy amable"
  },
  {
    "codigo_pedido": "P-10459",
    "chopper": { "id_sistema": "8841", "cedula": "V-24.567.890", "nombre": "María Pérez" },
    "chopper_anterior": { "id_sistema": "7710", "cedula": "V-19.876.543" },
    "comercio": "Farmatodo Los Palos Grandes",
    "tipo": "asap",
    "reasignaciones": 1,
    "tiempos": {
      "creado": "2026-09-30T15:00:05-04:00",
      "primera_asignacion": "2026-09-30T15:01:30-04:00",
      "asignado": "2026-09-30T15:12:10-04:00",
      "llegada_comercio": "2026-09-30T15:24:00-04:00",
      "checkout": "2026-09-30T15:35:40-04:00",
      "en_camino": "2026-09-30T15:39:00-04:00",
      "entregado": "2026-09-30T15:55:20-04:00"
    },
    "productos": { "pedidos": 6, "surtidos": 6, "eliminados": 0 },
    "distancia_km": 2.1
  }
]`;
