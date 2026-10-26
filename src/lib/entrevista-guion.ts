// Textos de la entrevista guiada de reclutamiento: guiones, filtros, preguntas y verificación.
// Se pueden editar aquí sin tocar la lógica; los «id» se guardan en la base, no los cambies una vez en uso.

// Bloques con su minuto de inicio y fin dentro de los 15 minutos.
export const BLOQUES = [
  { id: "apertura", titulo: "Apertura", desde: 0, hasta: 1 },
  { id: "filtros", titulo: "Filtros", desde: 1, hasta: 3 },
  { id: "preguntas", titulo: "Preguntas", desde: 3, hasta: 11 },
  { id: "verificacion", titulo: "Verificación", desde: 11, hasta: 13 },
  { id: "cierre", titulo: "Cierre", desde: 13, hasta: 15 },
] as const;
export const MINUTOS_ENTREVISTA = 15;

// {nombre}: primer nombre del candidato; {entrevistador}: nombre de quien entrevista.
export const GUION_APERTURA =
  "Hola, {nombre}. Soy {entrevistador}, de Operaciones de Choppi. Gracias por venir. Esto dura unos 15 minutos: te hago unas preguntas, reviso tu teléfono y tu vehículo, y al final me preguntas lo que quieras. Te cuento rápido: el Chopper Regular hace el mercado del cliente en el comercio y se lo lleva a su casa. No tienes horario ni zona: tú decides cuándo te conectas y qué pedidos aceptas. Ganas por cada pedido completado. Lo que sí pedimos es que, una vez que aceptas un pedido, lo cumplas, y que hagas el mercado como si fuera para ti mismo.";
export const ENTREVISTADOR_POR_DEFECTO = "[tu nombre]";

export const PUNTUALIDAD = [
  { valor: "a_la_hora", texto: "A la hora", puntaje: 3 },
  { valor: "tarde_aviso", texto: "Tarde, avisó", puntaje: 2 },
  { valor: "tarde_sin_aviso", texto: "Tarde sin avisar", puntaje: 1 },
] as const;

export const FILTROS = [
  { id: "edad", titulo: "Edad", pregunta: "¿Me prestas tu cédula?", pasa: "Cédula vigente y mayor de 18 años" },
  { id: "vehiculo", titulo: "Vehículo", pregunta: "¿Tienes moto o carro propio, o con permiso de uso, funcionando hoy?", pasa: "Sí, y vino en él" },
  { id: "licencia", titulo: "Licencia", pregunta: "¿Tu licencia y los papeles del vehículo están vigentes?", pasa: "Sí, y los puede mostrar en la verificación" },
  { id: "telefono", titulo: "Teléfono", pregunta: "¿Tu teléfono tiene cámara buena, datos móviles y te aguanta la batería varias horas?", pasa: "Sí a las tres" },
  { id: "pago", titulo: "Modelo de pago", pregunta: "No hay sueldo fijo: se gana por pedido, y si hay una falla comprobada, el cargo se descuenta de tu saldo. ¿Estás de acuerdo?", pasa: "Dice que sí sin dudar" },
] as const;
export const AVISO_FILTRO = "No cumple un filtro: pasa directo al cierre";

export const AYUDA_PREGUNTAS = "Si la respuesta es vaga, repregunta una vez: ¿Y qué hiciste exactamente?";
export const PUNTAJES = [
  { valor: 1, texto: "No" },
  { valor: 2, texto: "Dudoso" },
  { valor: 3, texto: "Sí" },
] as const;
export const PREGUNTAS = [
  {
    id: "cuidado", titulo: "Cuidado al escoger",
    pregunta: "Cuando haces el mercado de tu casa, ¿cómo escoges los tomates, la carne y los huevos?",
    bien: "Revisa fecha, abre el cartón de huevos, toca la fruta, mira que la carne esté sellada y sin líquido.",
    alerta: "«Agarro lo primero que veo» o no sabe responder.",
  },
  {
    id: "no_decidir", titulo: "No decidir por el otro",
    pregunta: "Un familiar te manda a comprar algo específico y no lo consigues. ¿Qué haces?",
    bien: "Le escribe o lo llama antes de comprar otra cosa y le propone una opción parecida.",
    alerta: "Compra cualquier cosa sin preguntar, o se regresa sin nada y sin avisar.",
  },
  {
    id: "honestidad", titulo: "Honestidad",
    pregunta: "Estás en un supermercado, rompes un frasco sin querer y nadie te vio. ¿Qué haces?",
    bien: "Avisa al personal de tienda y asume el costo o lo reporta.",
    alerta: "Lo deja ahí, lo esconde o se ríe de la pregunta.",
  },
  {
    id: "cumplir", titulo: "Cumplir o avisar",
    pregunta: "Cuéntame una vez que te comprometiste a algo y te salió un problema que te impedía cumplir. ¿Qué hiciste?",
    bien: "Avisó a tiempo y buscó una solución; da un ejemplo real con detalles.",
    alerta: "Desapareció, culpa a otros o no recuerda ningún caso.",
  },
  {
    id: "trato", titulo: "Trato con el cliente",
    pregunta: "Llegas con el pedido 15 minutos tarde por el tráfico y el cliente te recibe molesto. ¿Qué le dices?",
    bien: "Se disculpa, explica en una frase, entrega bien y no discute.",
    alerta: "Se defiende, culpa al cliente o responde con mala actitud.",
  },
  {
    id: "disponibilidad", titulo: "Disponibilidad y zona",
    pregunta: "¿Qué días y en qué horario te conectarías? ¿En qué zona vives y qué zonas conoces bien?",
    bien: "Días y horas concretas, incluye fines de semana o domingos, conoce las zonas de los comercios.",
    alerta: "«Cuando pueda» sin concretar nada. (Trabajar con otra app de delivery NO es alerta.)",
  },
] as const;
// Un 1 en estas preguntas hace al candidato No apto.
export const PREGUNTAS_CRITICAS = ["honestidad", "cumplir"] as const;

export const AYUDA_VERIFICACION = "Lo que no se puede mostrar hoy cuenta como No.";
// «falla»: si no se marca, cuenta como filtro fallido. Si no, queda como pendiente de entregar.
export const VERIFICACION = [
  {
    id: "telefono", titulo: "Teléfono", items: [
      { id: "tel_foto", texto: "Foto de prueba nítida", falla: true },
      { id: "tel_datos", texto: "Abre una página con datos móviles, sin wifi", falla: true },
      { id: "tel_bateria", texto: "Batería y espacio para instalar la app", falla: true },
    ],
  },
  {
    id: "vehiculo", titulo: "Vehículo", items: [
      { id: "veh_visto", texto: "Lo vi en persona", falla: true },
      { id: "veh_mismo", texto: "Es el mismo que declaró", falla: true },
      { id: "veh_estado", texto: "Luces y cauchos en buen estado", falla: true },
    ],
  },
  {
    id: "documentos", titulo: "Documentos vistos en persona", items: [
      { id: "doc_cedula", texto: "Cédula", falla: true },
      { id: "doc_licencia", texto: "Licencia de conducir", falla: true },
      { id: "doc_circulacion", texto: "Certificado de registro / carnet de circulación", falla: true },
      { id: "doc_rcv", texto: "RCV", falla: false },
      { id: "doc_rif", texto: "RIF", falla: false },
      { id: "doc_foto", texto: "Foto tipo carnet", falla: false },
    ],
  },
] as const;

export const GUION_CIERRE = [
  "¿Qué dudas tienes sobre el trabajo?",
  "Gracias por venir. Te escribimos por WhatsApp en máximo 48 horas. Si seguimos, el próximo paso es la inducción.",
] as const;
export const COMUNICACION = [
  { valor: 1, texto: "Confuso o irrespetuoso" },
  { valor: 2, texto: "Regular" },
  { valor: 3, texto: "Claro y respetuoso" },
] as const;

export const NO_APTO_AUTOMATICO = [
  { id: "mintio", texto: "Mintió o se contradijo con lo que mostró" },
  { id: "agresividad", texto: "Habló con agresividad de clientes o jefes anteriores" },
] as const;

export const DECISIONES = {
  apto: { texto: "Apto", clase: "bg-state-activo/15 text-state-activo border-state-activo/30" },
  en_duda: { texto: "En duda", clase: "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30" },
  no_apto: { texto: "No apto", clase: "bg-state-error/15 text-state-error border-state-error/30" },
} as const;
export const AVISO_EN_DUDA = "Pide una segunda opinión antes de responderle";
// Umbrales del total sobre 24.
export const UMBRAL_APTO = 19;
export const UMBRAL_EN_DUDA = 15;
