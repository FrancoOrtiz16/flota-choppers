# Choppi Flota — arquitectura y plan por fases

App interna en español (Venezuela), zona horaria America/Caracas, montos en USD, sin datos reales. Solo la configuración (turnos, estándares, listas) viene con valores iniciales.

## Ajustes al stack propuesto (con motivo)

- Frontend: React + TypeScript + Tailwind + shadcn/ui, tal como pediste. El enrutado es TanStack Router (la plataforma lo fija; equivale a React Router en funcionalidad).
- Base de datos, autenticación, permisos y almacenamiento: Lovable Cloud, que es Postgres + Auth + RLS + Storage ya integrados. Mismo modelo de seguridad que planteaste, sin crear cuentas externas ni variables de entorno manuales.
- Lógica de servidor: funciones de servidor del propio proyecto (no funciones externas).
- Se mantienen: Recharts, react-pdf, SheetJS/PapaParse, TanStack Query, React Hook Form + Zod.
- Publicación: con el botón Publicar de Lovable (no hace falta Vercel/Netlify).
- El primer Admin no necesita script de seed: se crea desde la pantalla de acceso y se le asigna el rol Admin en la base de datos.

## Modelo de datos

- `profiles` — id (usuario), nombre, correo, activo, último acceso.
- `user_roles` — usuario + rol (`admin` | `soporte`) en tabla aparte, con función `has_role()` para los permisos.
- `shifts` (turnos) — código único, nombre, aplica_a, hora inicio/fin, break inicio/fin, color, descripción, horas efectivas calculadas.
- `choppers` — id correlativo por flota (CC/MC/CG/MG), nombre, cédula única, correo, whatsapp, flota, vehículo, tipo, estado, camisa, contrato, comentarios, id externo de pedidos.
- `chopper_schedules` — chopper + día (1-7) + turno.
- `debts` — D-001…, chopper (solo motos), concepto, estado del bolso, fecha, monto total, nº cuotas, cuotas previas, notas.
- `payments` — deuda, fecha, monto, método, referencia, nota, anulado + motivo, registrado por.
- `orders` — código único, chopper, comercio, tipo de programación, los 6 timestamps, productos, reemplazos, distancia, calificación, comentario, cancelado.
- `time_standards` — etapa + vehículo, meta y máximo en minutos.
- `feedbacks` — chopper, periodo, estado (borrador/enviado/leído), texto, url del PDF, quién generó/envió/cuándo/canal.
- `manual_feedbacks` — chopper, tipo, descripción, pedido relacionado, fecha, autor.
- `audit_log` — usuario, acción, tabla, registro, valor anterior y nuevo, fecha.

Vistas y funciones calculadas: horas y días por semana por chopper, cobertura por hora y día por ciudad, saldos y cuotas de cada deuda, etapas en minutos por pedido (descartando negativos, atípicos >3h y cancelados), promedios por chopper y del equipo.

## Permisos (RLS)

- Todo requiere sesión; ninguna tabla es pública.
- Soporte: lee todo; crea y edita choppers, horarios, deudas, pagos, importaciones y feedbacks; no borra, no anula pagos, no edita montos ni cuotas, no toca turnos, estándares ni usuarios; en Historial solo ve lo suyo.
- Admin: todo, incluido borrar, anular pagos con motivo, configuración y usuarios.
- Regla de negocio: no se borra un chopper con deuda pendiente o pedidos importados; se sugiere Retirado. Un Admin no puede quitarse el rol si es el último.

## Rutas

`/auth` (acceso y recuperación) · `/` Resumen · `/flota` y `/flota/:id` (Datos, Horario, Deudas, Tiempos y feedback, Historial) · `/mapas` · `/deudas` · `/pagos` · `/feedback` · `/turnos`* · `/usuarios`* · `/configuracion`* · `/historial`*  (* solo Admin)

## Diseño

Barra lateral colapsable (hamburguesa en móvil) con logo "Choppi Flota 🍊"; barra superior con título, breadcrumbs, búsqueda global de choppers y menú de usuario con modo claro/oscuro. Tipografía Inter, naranja #FF7A00 como color de marca, grises slate, colores por flota y por estado, heatmap de cobertura, todo definido como tokens en el sistema de diseño y nunca escrito suelto en las pantallas. Tablas con orden, filtros y paginación; badges, tarjetas de métrica, modales, toasts, skeletons y estados vacíos con acción. Contraste AA, color siempre acompañado de texto o número, todo navegable con teclado y usable desde el teléfono.

## Fases

1. Base, sistema de diseño, layout, acceso, usuarios, roles y auditoría.
2. Catálogo de turnos (con los 13 turnos iniciales) y flota con horario semanal.
3. Mapas semanales: heatmap de cobertura y horario por chopper.
4. Bolsos, deudas y pagos.
5. Importación de pedidos, cálculo de tiempos y módulo de feedback (incluye PDF).
6. Resumen, exportaciones a Excel/CSV y documentación.

Te muestro cada fase antes de seguir con la siguiente.
