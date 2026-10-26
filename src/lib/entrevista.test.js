import { describe, expect, test } from "bun:test";
import { esEtapaConvocadoEntrevista, etapaEntrevistado, evaluar, primerNombre, respuestasVacias } from "./entrevista";

// Entrevista completa: filtros en Sí, verificación completa y el mismo puntaje en los 8 criterios.
function completa(puntaje) {
  const r = respuestasVacias();
  r.puntualidad = puntaje === 3 ? "a_la_hora" : puntaje === 2 ? "tarde_aviso" : "tarde_sin_aviso";
  r.filtros = { edad: true, vehiculo: true, licencia: true, telefono: true, pago: true };
  for (const id of ["cuidado", "no_decidir", "honestidad", "cumplir", "trato", "disponibilidad"]) r.preguntas[id] = { puntaje };
  r.comunicacion = puntaje;
  r.verificacion_vista = true;
  for (const id of ["tel_foto", "tel_datos", "tel_bateria", "veh_visto", "veh_mismo", "veh_estado", "doc_cedula", "doc_licencia", "doc_circulacion", "doc_rcv", "doc_rif", "doc_foto"]) r.verificacion[id] = true;
  return r;
}

describe("Entrevista guiada", () => {
  test("suma 8 criterios sobre 24 y sugiere según los umbrales", () => {
    expect(evaluar(completa(3))).toMatchObject({ total: 24, sugerida: "apto", noApto: [] });
    expect(evaluar(completa(2))).toMatchObject({ total: 16, sugerida: "en_duda" });
    const r = completa(3);
    r.preguntas.trato = { puntaje: 1 };
    r.preguntas.cuidado = { puntaje: 1 };
    r.comunicacion = 2;
    expect(evaluar(r)).toMatchObject({ total: 19, sugerida: "apto" });
    r.comunicacion = 1;
    expect(evaluar(r)).toMatchObject({ total: 18, sugerida: "en_duda" });
    expect(evaluar(completa(1))).toMatchObject({ total: 8, sugerida: "no_apto" });
  });
  test("un 1 en Honestidad o en Cumplir o avisar es No apto aunque el total sea alto", () => {
    const r = completa(3);
    r.preguntas.honestidad = { puntaje: 1 };
    expect(evaluar(r)).toMatchObject({ total: 22, sugerida: "no_apto" });
  });
  test("un filtro en No es No apto y no lista la verificación que no se hizo", () => {
    const r = respuestasVacias();
    r.filtros = { vehiculo: false };
    const ev = evaluar(r);
    expect(ev.sugerida).toBe("no_apto");
    expect(ev.filtroFallido).toBe(true);
    expect(ev.noApto).toEqual(["No cumple el filtro Vehículo"]);
  });
  test("en la verificación lo no mostrado cuenta como No; RCV, RIF y foto quedan pendientes", () => {
    const r = completa(3);
    r.verificacion.doc_rcv = false;
    expect(evaluar(r)).toMatchObject({ sugerida: "apto", pendientes: ["RCV"] });
    r.verificacion.doc_licencia = false;
    expect(evaluar(r).sugerida).toBe("no_apto");
  });
  test("las casillas de No apto automático mandan sobre el puntaje", () => {
    const r = completa(3);
    r.no_apto.mintio = true;
    expect(evaluar(r).sugerida).toBe("no_apto");
  });
  test("sin todos los criterios puntuados no hay sugerencia", () => {
    const r = completa(3);
    r.comunicacion = null;
    expect(evaluar(r)).toMatchObject({ sugerida: null, faltan: ["Comunicación"] });
  });
  test("reconoce las etapas y el primer nombre", () => {
    expect(esEtapaConvocadoEntrevista("Convocado a entrevista")).toBe(true);
    expect(esEtapaConvocadoEntrevista("Entrevistado")).toBe(false);
    expect(esEtapaConvocadoEntrevista("Convocado a Capacitación")).toBe(false);
    expect(etapaEntrevistado(["Propuesta", "Convocado a entrevista", "Entrevistado", "Aprobado"])).toBe("Entrevistado");
    expect(primerNombre("  MARÍA JOSÉ PÉREZ")).toBe("María");
  });
});
