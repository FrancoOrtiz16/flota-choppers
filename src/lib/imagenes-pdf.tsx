import { Document, Image, Page, StyleSheet, pdf } from "@react-pdf/renderer";

// Convierte una foto en su propio PDF de una página A4 (cada foto queda por separado, no se unen).
// Antes se reduce a 2000 px y se pasa a JPEG: una foto de teléfono queda en pocos cientos de KB.
const LADO_MAX = 2000;
const estilos = StyleSheet.create({ pagina: { padding: 24, alignItems: "center", justifyContent: "center" }, imagen: { objectFit: "contain", maxWidth: "100%", maxHeight: "100%" } });

async function aJpeg(archivo: File): Promise<string> {
  const bitmap = await createImageBitmap(archivo).catch(() => {
    throw new Error(`No se pudo leer la imagen «${archivo.name}». Usa una foto JPG o PNG.`);
  });
  const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  const ctx = canvas.getContext("2d")!;
  // Fondo blanco: un PNG transparente no queda negro en el JPEG.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

export async function imagenAPdf(archivo: File, titulo: string): Promise<Blob> {
  const foto = await aJpeg(archivo);
  const doc = (
    <Document title={titulo} author="Choppi">
      <Page size="A4" style={estilos.pagina}><Image src={foto} style={estilos.imagen} /></Page>
    </Document>
  );
  return pdf(doc).toBlob();
}
