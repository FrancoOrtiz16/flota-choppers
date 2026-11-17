# Choppi Flota — estado de entrega

- [x] Fase 1: autenticación, roles, usuarios, auditoría y estructura.
- [x] Fase 2: catálogo de turnos y fichas de choppers por flota.
- [x] Fase 3: mapas semanales, cobertura por hora, turnos y exportación CSV.
- [x] Fase 4: bolsos, deudas, cuotas, pagos, anulación y saldos calculados, también en la ficha de cada chopper. Motos y carros tienen deudas (camisa, chaqueta, adelanto, daño a mercancía, merma de stock u otro); el bolso y su estado son solo de motos.
- [x] Fase 5: importación CSV/Excel, tiempos calculados, estándares, feedback individual, historial, WhatsApp y PDF privado.
- [x] Fase 6: resumen, alertas, exportaciones CSV, controles de acceso y guía visual aplicada.
- [x] Fase 7: incidencias por chopper, stock de productos en mano con descuento automático por pedido y carga manual de pedidos con sus tiempos.
- [x] Fase 8: uniformes en sede (camisas y chaquetas por talla: XS, S, M, L, XL, XXL y Talla única, con aviso de stock bajo por mínimo) y proveedores (camisas, chaquetas y bolsos) con precios al mayor e historial de contactos. Solo Administración.
- [x] Fase 9: tiempo de entrega esperado según los km del comercio al cliente, aprendido automáticamente del historial de 60 días por vehículo; estado A tiempo / Aceptable / Retraso por pedido y en el feedback.
- [x] Fase 10: Reclutamiento alimentado por una hoja de Excel / Google Sheets: cada fila nueva aparece sola como candidato con su zona y sus documentos (enlaces); la web lleva la etapa Propuesta → Entrevista → Capacitación → Aprobado / Descartado, con fechas y notas. Resumen por zona. Sincronización automática y carga manual del archivo.
- [x] Fase 11: inventario completo en Stock (`docs/plan-inventario-stock.md`). Incluye la Sede con mínimo, máximo y cobertura, los buffers de Soporte con arqueo, el stock por chopper con conteo (perdió, regaló o dañó: se ajusta y se puede cobrar como deuda), un libro de movimientos sin anulación, la conciliación y las alertas en el Resumen. No se retira a un chopper con productos en mano.
- [x] Fase 12: Documentos. Administración sube los contratos y anexos como PDF rellenable (campos de formulario llamados como los datos: nombre, cedula, fecha…) o como Word .docx con llaves ({nombre}, {cedula}…). El PDF rellenable se llena y aplana en el navegador; el Word se llena y lo convierte ConvertAPI, con «Descargar Word lleno» como respaldo si la conversión falla. Se genera para un candidato de Reclutamiento, un chopper o datos escritos a mano y queda un historial. Los anexos de solo lectura se suben en PDF y se descargan tal cual.
- [x] Fase 13: correo desde Documentos (`docs/plan-correo-documentos.md`). Solo Administración redacta un correo parecido a Gmail, con Para, CC, CCO, asunto y mensaje, y adjunta PDF generados, anexos de solo descarga o archivos propios. Sale del Gmail de soporte@choppiapp.com. Los mensajes guardados traen asunto y mensaje con llaves, copias fijas y anexos fijos. Al generar un PDF hay un atajo «Enviar por correo». Queda un historial de envíos, también de los fallidos.
- [x] Ajuste: Bolsos y Deudas abre con el filtro «Deudas activas» (solo las que aún tienen saldo pendiente); «Todas» y los estados sueltos siguen disponibles.
- [x] Justificación de tardanzas por etapa: toda etapa sobre el máximo vigente (llegada, selección por producto, caja, entrega según distancia) queda «pendiente»; se justifica en «Editar pedido», en la columna Revisar de Feedback o en la bandeja «Pendientes por justificar» (contador en el menú) con un motivo del catálogo de Configuración → Motivos de demora. «Justificado» cuenta como a tiempo en el Chopper Score; Resumen, perfil, Feedback y Reunión muestran cada etapa real y sin justificadas. «Revisar» separa alertas (requieren acción) de avisos grises.
- [x] Importación y calidad de datos: reporte previo en Tiempos (nuevos, actualizados, sin cambios, pendientes y advertencias por pedido) con «Confirmar importación»; choppers desconocidos se crean «Por completar»; hora programada y puntualidad de programados (límites en Configuración); pedidos de prueba fuera de todos los cálculos; página «Estado de los datos»; Configuración → Query de pedidos con historial de versiones.
- [x] Comercios y capacidad: sección Comercios con tiempos, fill rate, faltantes y tardanzas por cola o stock, ficha con notas operativas (visibles en el pedido) y alerta de fill rate bajo en el Resumen. Turnos → Demanda vs cobertura: mapa de calor día × hora, sugerencia de choppers por franja, breaks en horas pico y cobertura por zona.
- [x] Calidad del servicio: Incidencias y calidad (faltas del Anexo G con consecuencia escalonada sugerida, casos de calificación baja con responsable y cierre, reasignaciones por chopper que soltó, reconocimiento a choppers fijos por pedidos fuera de turno a tiempo y sin incidencias, decidido por la directiva); tasa de calificación por chopper, comercio y semana; motivos de reasignación y cancelación y temas de comentarios en el pedido; tendencia del Score con meta personal y plan de mejora en el perfil. Catálogos en Configuración → Calidad.
- [x] Zona operativa: en Mapas, enlace compartible con los choppers para marcar en el mapa de Caracas y Guarenas-Guatire las zonas que no se deberían trabajar y por qué (se identifican con su cédula); las respuestas se ven en un mapa por motivo, con lista y CSV, para ajustar la operación.
- [ ] Reclutamiento: añadir propuestas manuales y compartir un formulario público de datos básicos sin documentos obligatorios; validar registro y aparición en la lista.

## Puesta en marcha

- [x] Vista de reunión semanal: resumen de pedidos, comparación por chopper y enlace de solo lectura revocable. Copia compartida con vencimiento, sin contactos ni deudas; verificado con pedidos existentes y acceso sin sesión.

1. Acceder con la cuenta de administración y cambiar la contraseña temporal.
2. Revisar la configuración de metas y máximos por etapa; cargar los estándares propios del equipo.
3. Crear los usuarios desde Usuarios; solo Administración puede otorgar roles.
4. Registrar choppers y sus turnos; después asociar bolsos, deudas y pagos.
5. En Stock → Productos, poner el precio de venta de cada producto (para cobrar mermas) y registrar en Stock → Sede un «Ingreso de proveedor» con lo que haya físicamente en la sede. En Stock → Soporte, crear un buffer por cada persona de Soporte que reparte.
6. Para los modelos en Word: crear una cuenta en convertapi.com y guardar su token de producción en Lovable como secreto `CONVERTAPI_SECRET` (se envía como «Authorization: Bearer»). Los PDF rellenables no lo necesitan. Después, subir en Documentos los contratos y anexos.
7. En Lovable, agregar el conector de **Gmail** iniciando sesión con soporte@choppiapp.com (crea el secreto `GOOGLE_MAIL_API_KEY`). Después, crear en Documentos los mensajes guardados.
8. Descargar la plantilla de pedidos desde Feedback, completar sus columnas e importarla. Asociar los pedidos por ID del sistema o cédula. Revisar filas sin chopper.
9. Generar feedback por período, revisar el borrador, exportar PDF y enviar por WhatsApp. Marcar la lectura cuando el chopper lo confirme.
10. En Reclutamiento → Conexión con Excel, pegar el enlace de la hoja (compartida como «Cualquier persona con el enlace puede ver»). Para que se sincronice aunque nadie tenga la pantalla abierta, programar en Lovable un cron que haga POST a `/api/cron/sincronizar-candidatos` cada 5 minutos.
11. Publicar desde Lovable cuando los datos de configuración y permisos estén revisados.

La base de datos arranca sin datos operativos reales. Los cálculos de saldos, cuotas y tiempos residen en la base de datos; las exportaciones CSV reflejan los datos visibles. La URL de WhatsApp abre el servicio externo, pero no confirma automáticamente la entrega del mensaje.
- [x] Pedidos en cola del mismo cliente: detección de lotes, espera por cola sin penalización, traslado, entrega una vez por lote, justificación automática, panel de línea de tiempo, filtro, métricas en Resumen y Reunión.
