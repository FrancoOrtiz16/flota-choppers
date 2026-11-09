// Plantillas PDF rellenables (AcroForm) con pdf-lib, en el navegador: sin servicios externos de conversión.

// pdf-lib solo se descarga al subir un modelo o generar un PDF.
const cargarPdfLib = () => import("pdf-lib");

async function abrirPdf(bytes: ArrayBuffer | Uint8Array) {
  const { PDFDocument } = await cargarPdfLib();
  try {
    return await PDFDocument.load(bytes);
  } catch (e) {
    if ((e as Error).name === "EncryptedPDFError" || /encrypt/i.test((e as Error).message))
      throw new Error("El PDF está protegido con contraseña: quita la protección y vuelve a subirlo.");
    throw new Error("No se pudo leer el PDF. Revisa que el archivo no esté dañado.");
  }
}

// Lee los campos de formulario (AcroForm) de un PDF. Solo los de texto son variables; casillas, botones y firmas
// quedan como están en el modelo.
export async function leerCamposPdf(archivo: ArrayBuffer | Uint8Array) {
  const { PDFTextField } = await cargarPdfLib();
  const form = (await abrirPdf(archivo)).getForm();
  const todos = form.getFields();
  const texto = todos.filter((f) => f instanceof PDFTextField).map((f) => f.getName());
  return { campos: [...new Set(texto)], otros: todos.length - texto.length };
}

// Llena una copia del modelo y aplana el formulario: el PDF final ya no se puede editar.
export async function rellenarPdf(modelo: ArrayBuffer | Uint8Array, valores: Record<string, string>): Promise<Uint8Array> {
  const { PDFTextField, StandardFonts } = await cargarPdfLib();
  const pdf = await abrirPdf(modelo);
  const form = pdf.getForm();
  form.deleteXFA();
  for (const campo of form.getFields()) {
    if (!(campo instanceof PDFTextField)) continue;
    const valor = valores[campo.getName()] ?? "";
    const max = campo.getMaxLength();
    if (max !== undefined && valor.length > max)
      throw new Error(`«${campo.getName()}» admite como máximo ${max} caracteres.`);
    campo.setText(valor);
  }
  try {
    form.updateFieldAppearances(await pdf.embedFont(StandardFonts.Helvetica));
  } catch (e) {
    if (/cannot encode|WinAnsi/i.test((e as Error).message))
      throw new Error("Algún dato tiene un carácter que el PDF no puede escribir (por ejemplo un emoji). Quítalo e intenta de nuevo.");
    throw e;
  }
  form.flatten();
  return pdf.save();
}
