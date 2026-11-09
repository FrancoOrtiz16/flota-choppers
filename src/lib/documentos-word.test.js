import { afterEach, describe, expect, test } from "bun:test";
import PizZip from "pizzip";
import { detectarCampos, rellenarDocx } from "./documentos-word";
import { docxAPdf } from "./documentos.server";

// Word mínimo con dos llaves.
function docx() {
  const zip = new PizZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/document.xml", '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Yo, {nombre}, cédula {cedula}.</w:t></w:r></w:p></w:body></w:document>');
  return zip.generate({ type: "arraybuffer" });
}

const fetchOriginal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchOriginal; delete process.env.CONVERTAPI_SECRET; });

describe("Modelos Word", () => {
  test("lee las llaves y llena el Word", () => {
    expect(detectarCampos(docx()).sort()).toEqual(["cedula", "nombre"]);
    const lleno = new PizZip(rellenarDocx(docx(), { nombre: "María Peña", cedula: "V-12.345.678" })).file("word/document.xml").asText();
    expect(lleno).toContain("Yo, María Peña, cédula V-12.345.678.");
  });
  test("ConvertAPI: token como Bearer y error real", async () => {
    process.env.CONVERTAPI_SECRET = "tok_123";
    let cabecera = "";
    globalThis.fetch = async (url, init) => {
      cabecera = new Headers(init.headers).get("Authorization");
      expect(String(url)).not.toContain("Secret=");
      return new Response(JSON.stringify({ Code: 4013, Message: "Invalid token" }), { status: 401 });
    };
    await expect(docxAPdf(new Uint8Array([1, 2, 3]), "Contrato")).rejects.toThrow("ConvertAPI respondió HTTP 401: 4013 · Invalid token");
    expect(cabecera).toBe("Bearer tok_123");
  });
  test("ConvertAPI: sin secreto lo dice por su nombre", async () => {
    await expect(docxAPdf(new Uint8Array([1]), "x")).rejects.toThrow("CONVERTAPI_SECRET");
  });
});
