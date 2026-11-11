// Buscador de casos del Bot Soporte Choppi — versión TypeScript para Supabase Edge Functions (Deno).
// Es la traducción exacta del buscador léxico de Python (TF-IDF de n-gramas de caracteres 3–5,
// igual que scikit-learn con analyzer="char_wb", sublinear_tf=True, smooth_idf=True, norma L2).

export type Caso = {
  id: string;
  titulo: string;
  ejemplos: string[];
  activo?: boolean;
  [k: string]: unknown;
};

export type Chopper = { id: string; nombre: string; codigo?: string | null; tipo?: string };

export type Resultado = { caso: Caso; score: number; ejemplo: string };
export type Busqueda = { resultados: Resultado[]; confianza: "alta" | "media" | "baja" };

export const UMBRALES = { alto: 0.5, bajo: 0.36, margen: 0.06 };

// Nombres que también son palabras comunes o comercios (no se usan solos para detectar choppers)
const AMBIGUOS = new Set([
  "rosa", "luz", "angel", "cruz", "paz", "sol", "mar", "flor", "pastor", "santos", "leal", "blanco",
  "moreno", "rey", "victoria", "dolores", "mercedes", "cielo", "alba", "reina", "esperanza", "fe",
  "trinidad", "amparo", "pilar", "consuelo", "santa", "mercato", "jesus", "maria", "jose",
]);

export function normalizar(texto: string): string {
  let t = (texto ?? "").replace(/<[@#!][^>]+>/g, " ").toLowerCase();
  t = t.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  t = t.replace(/[^a-z0-9ñ ]+/g, " ");
  return t.replace(/\s+/g, " ").trim();
}

function ngramas(texto: string): Map<string, number> {
  const cuenta = new Map<string, number>();
  for (const palabra of texto.split(" ")) {
    if (!palabra) continue;
    const w = ` ${palabra} `;
    for (let n = 3; n <= 5; n++) {
      let offset = 0;
      const add = (g: string) => cuenta.set(g, (cuenta.get(g) ?? 0) + 1);
      add(w.slice(offset, offset + n));
      while (offset + n < w.length) {
        offset += 1;
        add(w.slice(offset, offset + n));
      }
      if (offset === 0) break; // palabra corta: se cuenta una sola vez (igual que scikit-learn)
    }
  }
  return cuenta;
}

type Vector = Map<string, number>;

export type Indice = {
  casos: Caso[];
  textos: string[];
  dueno: number[];
  idf: Map<string, number>;
  vectores: Vector[];
};

function vectorizar(cuentas: Map<string, number>, idf: Map<string, number>): Vector {
  const v: Vector = new Map();
  let norma = 0;
  for (const [g, tf] of cuentas) {
    const w = idf.get(g);
    if (w === undefined) continue; // n-grama que no existe en el corpus
    const x = (1 + Math.log(tf)) * w;
    v.set(g, x);
    norma += x * x;
  }
  norma = Math.sqrt(norma) || 1;
  for (const [g, x] of v) v.set(g, x / norma);
  return v;
}

export function construirIndice(casos: Caso[]): Indice {
  const activos = casos.filter((c) => c.activo !== false);
  const textos: string[] = [];
  const dueno: number[] = [];
  activos.forEach((c, i) => {
    for (const t of [c.titulo, ...(c.ejemplos ?? [])]) {
      textos.push(String(t));
      dueno.push(i);
    }
  });
  const cuentas = textos.map((t) => ngramas(normalizar(t)));
  const df = new Map<string, number>();
  for (const c of cuentas) for (const g of c.keys()) df.set(g, (df.get(g) ?? 0) + 1);
  const n = textos.length;
  const idf = new Map<string, number>();
  for (const [g, f] of df) idf.set(g, Math.log((1 + n) / (1 + f)) + 1);
  const vectores = cuentas.map((c) => vectorizar(c, idf));
  return { casos: activos, textos, dueno, idf, vectores };
}

export function buscar(indice: Indice, texto: string, k = 3): Busqueda {
  const q = vectorizar(ngramas(normalizar(texto)), indice.idf);
  const mejores = new Map<number, { s: number; j: number }>();
  indice.vectores.forEach((v, j) => {
    let s = 0;
    const [chico, grande] = q.size < v.size ? [q, v] : [v, q];
    for (const [g, x] of chico) {
      const y = grande.get(g);
      if (y !== undefined) s += x * y;
    }
    const i = indice.dueno[j];
    if (i === undefined) return;
    const prev = mejores.get(i);
    if (!prev || s > prev.s) mejores.set(i, { s, j });
  });
  const orden = [...mejores.entries()].sort((a, b) => b[1].s - a[1].s).slice(0, k);
  const resultados: Resultado[] = [];
  for (const [i, { s, j }] of orden) {
    const caso = indice.casos[i];
    if (caso) resultados.push({ caso, score: s, ejemplo: indice.textos[j] ?? "" });
  }
  const top = resultados[0]?.score ?? 0;
  const segundo = resultados[1]?.score ?? 0;
  const confianza = top >= UMBRALES.alto && top - segundo >= UMBRALES.margen
    ? "alta"
    : top >= UMBRALES.bajo ? "media" : "baja";
  return { resultados, confianza };
}

// ---------------------------------------------------------------- choppers
export function detectarChoppers(texto: string, choppers: Chopper[]): Chopper[] {
  const t = ` ${normalizar(texto)} `;
  const compacto = t.replace(/\s+/g, "");
  const porCodigo: Chopper[] = [];
  const porNombre: Chopper[] = [];
  const porPila = new Map<string, Chopper[]>();
  for (const c of choppers) {
    const codigo = normalizar(String(c.codigo ?? ""));
    if (codigo && (t.includes(` ${codigo} `) || compacto.includes(codigo.replace(/ /g, "")))) {
      porCodigo.push(c);
      continue;
    }
    const partes = normalizar(c.nombre).split(" ").filter(Boolean);
    if (!partes.length) continue;
    if (partes.length >= 2 && t.includes(` ${partes[0]} ${partes[1]} `)) {
      porNombre.push(c);
      continue;
    }
    const pila = partes[0];
    if (pila && pila.length >= 3 && !AMBIGUOS.has(pila) && t.includes(` ${pila} `)) {
      porPila.set(pila, [...(porPila.get(pila) ?? []), c]);
    }
  }
  if (porCodigo.length || porNombre.length) return [...porCodigo, ...porNombre];
  return [...porPila.values()].flat();
}

/** Quita nombres y códigos de choppers del texto para que no confundan la búsqueda del caso. */
export function quitarNombres(texto: string, choppers: Chopper[]): string {
  const palabras = new Set<string>();
  for (const c of choppers) {
    if (c.codigo) palabras.add(normalizar(String(c.codigo)));
    for (const p of normalizar(c.nombre).split(" ")) if (p.length >= 3 && !AMBIGUOS.has(p)) palabras.add(p);
  }
  let limpio = normalizar(texto);
  for (const p of [...palabras].sort((a, b) => b.length - a.length)) {
    limpio = limpio.replace(new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"), " ");
  }
  limpio = limpio.replace(/\s+/g, " ").trim();
  return limpio.length >= 4 ? limpio : texto;
}

/** true si el caso aplica al tipo de chopper (Fijos / Regulares / Todos). */
export function aplicaATipo(caso: Caso, tipo: string): boolean {
  const aplica = normalizar(String(caso["aplica_a"] ?? "todos"));
  const t = normalizar(tipo ?? "");
  if (aplica.startsWith("todos") || !t) return true;
  if (aplica.startsWith("fijo")) return t === "fijo";
  if (aplica.startsWith("regular")) return t === "regular";
  return true;
}
