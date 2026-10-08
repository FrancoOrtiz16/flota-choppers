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
- [ ] Fase 11: inventario completo en Stock (plan en `docs/plan-inventario-stock.md`). Entrega 1 lista: Sede con mínimo, máximo y cobertura; libro de movimientos sin anulación (correcciones con Ajuste con motivo); entregas, devoluciones y mermas con cobro como deuda; no se retira a un chopper con productos en mano. Faltan los buffers de Soporte, los conteos y arqueos, la conciliación y las alertas del Resumen.

## Puesta en marcha

1. Acceder con la cuenta de administración y cambiar la contraseña temporal.
2. Revisar la configuración de metas y máximos por etapa; cargar los estándares propios del equipo.
3. Crear los usuarios desde Usuarios; solo Administración puede otorgar roles.
4. Registrar choppers y sus turnos; después asociar bolsos, deudas y pagos.
5. Descargar la plantilla de pedidos desde Feedback, completar sus columnas e importarla. Asociar los pedidos por ID del sistema o cédula. Revisar filas sin chopper.
6. Generar feedback por período, revisar el borrador, exportar PDF y enviar por WhatsApp. Marcar la lectura cuando el chopper lo confirme.
7. En Reclutamiento → Conexión con Excel, pegar el enlace de la hoja (compartida como «Cualquier persona con el enlace puede ver»). Para que se sincronice aunque nadie tenga la pantalla abierta, programar en Lovable un cron que haga POST a `/api/cron/sincronizar-candidatos` cada 5 minutos.
8. Publicar desde Lovable cuando los datos de configuración y permisos estén revisados.

La base de datos arranca sin datos operativos reales. Los cálculos de saldos, cuotas y tiempos residen en la base de datos; las exportaciones CSV reflejan los datos visibles. La URL de WhatsApp abre el servicio externo, pero no confirma automáticamente la entrega del mensaje.
