-- Amplía el catálogo de turnos regulares para cubrir las franjas que faltaban entre las 7 am y las 9 pm:
-- bloques cortos de 4 h para picos (apertura, almuerzo, tarde) y bloques de 6 h intermedios.
-- Los turnos fijos no cambian. Si un código ya existe (creado desde la app), se deja como está.
INSERT INTO public.turnos (codigo, nombre, aplica_a, hora_inicio, hora_fin, break_inicio, break_fin, color, cuenta_cobertura) VALUES
  ('MC', 'Mañana corta',      'Regular', '07:00', '11:00', NULL, NULL, '#FBBF24', true),
  ('MM', 'Media mañana',      'Regular', '09:00', '13:00', NULL, NULL, '#EAB308', true),
  ('M2', 'Mañana extendida',  'Regular', '09:00', '15:00', NULL, NULL, '#CA8A04', true),
  ('MD', 'Mediodía',          'Regular', '10:00', '16:00', NULL, NULL, '#84CC16', true),
  ('AL', 'Almuerzo',          'Regular', '11:00', '15:00', NULL, NULL, '#22C55E', true),
  ('TM', 'Tarde media',       'Regular', '15:00', '19:00', NULL, NULL, '#F97316', true),
  ('TL', 'Tarde larga',       'Regular', '12:00', '18:00', NULL, NULL, '#FB923C', true),
  ('TE', 'Tarde extendida',   'Regular', '15:00', '21:00', NULL, NULL, '#A855F7', true),
  ('NL', 'Noche larga',       'Regular', '16:00', '21:00', NULL, NULL, '#8B5CF6', true)
ON CONFLICT (codigo) DO NOTHING;
