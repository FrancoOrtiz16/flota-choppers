-- Documentos sin servicios externos: el PDF se genera en el navegador llenando un PDF rellenable (AcroForm).
--   · pdf_rellenable: PDF con campos de formulario; al generar se llenan con los datos de la persona y se aplana.
--   · solo_descarga: PDF que se descarga tal cual (anexos), igual que antes.
--   · word: modelos .docx de antes, que se convertían con ConvertAPI. Ya no se generan ni se pueden subir:
--     quedan como «Requiere convertir a PDF rellenable» hasta que se reemplace su archivo por un PDF.
ALTER TABLE public.documento_modelos
  ADD COLUMN tipo text NOT NULL DEFAULT 'pdf_rellenable' CHECK (tipo IN ('pdf_rellenable', 'solo_descarga', 'word'));
UPDATE public.documento_modelos SET tipo = CASE WHEN lower(archivo_path) LIKE '%.pdf' THEN 'solo_descarga' ELSE 'word' END;
ALTER TABLE public.documento_modelos ADD CONSTRAINT documento_modelos_tipo_archivo
  CHECK ((tipo = 'word') = (lower(archivo_path) NOT LIKE '%.pdf'));
COMMENT ON COLUMN public.documento_modelos.tipo IS 'pdf_rellenable (se genera en el navegador), solo_descarga (anexo tal cual) o word (modelo antiguo: requiere convertir a PDF rellenable).';

-- Un Word ya no entra: ni modelos nuevos ni cambiar uno existente a Word.
CREATE OR REPLACE FUNCTION public.guard_documento_modelos() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.tipo = 'word' AND (TG_OP = 'INSERT' OR OLD.tipo <> 'word' OR NEW.archivo_path IS DISTINCT FROM OLD.archivo_path) THEN
    RAISE EXCEPTION 'Los modelos en Word ya no se pueden subir: conviértelo a PDF rellenable.';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_documento_modelos() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER documento_modelos_guard BEFORE INSERT OR UPDATE ON public.documento_modelos FOR EACH ROW EXECUTE FUNCTION public.guard_documento_modelos();
