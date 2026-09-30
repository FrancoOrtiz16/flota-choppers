-- Los proveedores indican qué fabrican (camisas, chaquetas y/o bolsos) y el precio al mayor del bolso.
ALTER TABLE public.proveedores_uniformes
  ADD COLUMN precio_bolso numeric(10,2) CHECK (precio_bolso >= 0),
  ADD COLUMN productos text[] NOT NULL DEFAULT ARRAY['Camisa','Chaqueta'];

-- Proveedores existentes: se deducen de los precios cargados; sin precios, se asume camisas y chaquetas.
UPDATE public.proveedores_uniformes SET productos = coalesce(
  nullif(array_remove(ARRAY[
    CASE WHEN precio_camisa IS NOT NULL THEN 'Camisa' END,
    CASE WHEN precio_chaqueta IS NOT NULL THEN 'Chaqueta' END
  ], NULL), '{}'),
  ARRAY['Camisa','Chaqueta']);

ALTER TABLE public.proveedores_uniformes
  ADD CONSTRAINT proveedores_unif_productos CHECK (cardinality(productos) >= 1 AND productos <@ ARRAY['Camisa','Chaqueta','Bolso']);
