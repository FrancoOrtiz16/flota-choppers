import { describe, expect, test } from "bun:test";
import { PDFDocument } from "pdf-lib";
import { leerCamposPdf, rellenarPdf } from "./documentos-pdf";
import { claveCampo } from "./documentos-plantilla";

// PDF rellenable de prueba: campos de texto con los nombres de los datos, uno extra (placa) y una casilla.
async function modelo() {
  const pdf = await PDFDocument.create();
  const pagina = pdf.addPage([600, 400]);
  const form = pdf.getForm();
  ["Nombre", "Cédula", "Fecha corta", "placa"].forEach((n, i) => form.createTextField(n).addToPage(pagina, { x: 50, y: 300 - i * 40, width: 300, height: 24 }));
  form.createCheckBox("acepta").addToPage(pagina, { x: 400, y: 300, width: 20, height: 20 });
  return pdf.save();
}

describe("PDF rellenable", () => {
  test("lee solo los campos de texto y cuenta los demás", async () => {
    const { campos, otros } = await leerCamposPdf(await modelo());
    expect(campos).toEqual(["Nombre", "Cédula", "Fecha corta", "placa"]);
    expect(otros).toBe(1);
  });
  test("los nombres de campo se reconocen como datos automáticos", () => {
    expect(["Nombre", "Cédula", "Fecha corta", "placa", "Año"].map(claveCampo)).toEqual(["nombre", "cedula", "fecha_corta", "placa", "anio"]);
  });
  test("llena con tildes y aplana el formulario", async () => {
    const lleno = await rellenarPdf(await modelo(), { Nombre: "María Peña", "Cédula": "V-12.345.678", "Fecha corta": "09/11/2026", placa: "AB123CD" });
    const final = await PDFDocument.load(lleno);
    expect(final.getForm().getFields().length).toBe(0);
  });
  test("explica los caracteres que el PDF no puede escribir", async () => {
    await expect(rellenarPdf(await modelo(), { Nombre: "María 🚀" })).rejects.toThrow(/carácter/);
  });
});
