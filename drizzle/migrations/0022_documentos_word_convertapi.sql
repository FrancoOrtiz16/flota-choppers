-- Los modelos en Word vuelven a generarse con ConvertAPI (servidor, secreto CONVERTAPI_SECRET), junto a los PDF
-- rellenables que se generan en el navegador. Se quita el bloqueo que impedía subir modelos .docx.
DROP TRIGGER IF EXISTS documento_modelos_guard ON public.documento_modelos;
DROP FUNCTION IF EXISTS public.guard_documento_modelos();
COMMENT ON COLUMN public.documento_modelos.tipo IS 'pdf_rellenable (se genera en el navegador), solo_descarga (anexo tal cual) o word (.docx con llaves: PDF con ConvertAPI o Word lleno).';
