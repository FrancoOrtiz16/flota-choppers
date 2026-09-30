# Plan: inventario completo en /stock

Estado: **pendiente de confirmación** (propuesto el 30/09/2026). No hay código escrito todavía.
Primer producto: «Bolsa». Requisito: no romper el descuento automático por pedido, la ficha del chopper, Uniformes ni Bolsos y Deudas.

## Punto de partida
- El consumo por pedido **no es un movimiento guardado**: se calcula con `pedido_productos` × `orders`. Si un pedido se cancela o se reasigna, el saldo se corrige solo. **Se mantiene así**; en Movimientos aparece como línea virtual.
- Los movimientos actuales (`stock_movimientos`: Carga, Devolución y Ajuste, anulables por admin) se migran al libro nuevo como **«Saldo inicial»**, una fila por chopper y producto con su neto actual. La tabla vieja queda solo para consulta. Ningún saldo cambia.
- Uniformes no se toca. En Bolsos y Deudas solo se agrega el concepto «Merma de stock».

## 1. Base de datos (migración nueva)
| Objeto | Qué es |
|---|---|
| `stock_ubicaciones` | Sede (se crea al migrar); Punto Guarenas-Guatire (desactivado); Buffers de Soporte con responsable; una ubicación por chopper (automática al darlo de alta y al migrar los actuales). |
| `productos` + columnas | `tope_fijo` 30, `tope_regular` 15, `alerta_amarilla_pct` 40, `alerta_roja` 0, `sede_minimo` 90, `sede_maximo` 200, `buffer_soporte` 30, `precio_venta`. |
| `inventario_movimientos` | Libro inmutable (sin UPDATE ni DELETE; solo se escribe con `registrar_movimiento_stock`). Guarda fecha, producto, cantidad, origen, destino, chopper, pedido, usuario, nota, motivo de merma y saldo resultante en origen y en destino. |
| `registrar_movimiento_stock()` | Resta del origen y suma al destino en una sola transacción, con bloqueo. Rechaza cualquier movimiento que deje una ubicación en negativo. |
| `stock_conteos` | Conteos de chopper y de sede, y arqueos de buffer: contado, saldo del sistema, diferencia, foto y estado («Cuadra», «Diferencia en revisión», «Confirmada», «Descartada»). Si hay diferencia, genera un Ajuste por conteo. No crea deudas automáticamente. |
| Bucket `conteos-stock` | Fotos de los conteos (privado). |
| Vistas | `stock_saldos`, `stock_sede` (estado y cobertura en semanas = saldo ÷ consumo semanal promedio de 4 semanas), `stock_buffers` (salida, entregado, restante, horas sin arqueo), `stock_choppers` reescrita con las mismas columnas de hoy más tope, estado (OK, Amarilla, Roja, Negativo, Congelado), ciudad, último conteo y días sin conteo; `stock_conciliacion`, `stock_alertas` y `stock_historial` ampliada. |
| `confirmar_deuda_merma()` | Solo admin. Crea la deuda en Bolsos y Deudas por cantidad × precio de venta. |
| Trigger en `choppers` | Bloquea el paso a Retirado con stock en mano. |
| Auditoría | `audit_trigger` en todas las tablas nuevas, para que aparezcan en /historial. |

**Tipos de movimiento:** Ingreso de proveedor, Entrega a chopper, Salida de buffer, Retorno de buffer, Entrega desde buffer, Devolución, Merma (daño accidental, mal uso, pérdida o diferencia de conteo), Ajuste por conteo, Saldo inicial, Traslado (sede ↔ punto) y Entrega desde punto. El Consumo por pedido es el automático de siempre y es el único que puede dejar a un chopper en negativo.

## 2. Pantallas
- **/stock**, con las pestañas Sede · Soporte · Stock por chopper · Movimientos · Conciliación · Productos, siguiendo el diseño de Uniformes.
  - **Sede:** saldo, mínimo, máximo, estado y cobertura. Botones Ingreso, Entregar a chopper, Salida de buffer y Conteo.
  - **Soporte:** cada buffer con su responsable, lo entregado desde la salida, lo restante y el botón Arqueo.
  - **Stock por chopper:** la actual, más tope, estado, último conteo, días sin conteo y filtros por flota y ciudad. Botones Entrega (sugiere lo que falta para el tope), Conteo y WhatsApp.
  - **Movimientos:** filtros por tipo, producto, ubicación, chopper, usuario y fechas, más CSV.
  - **Conciliación:** Ingresado − Consumo − Mermas = Sede + Buffers + Choppers, con la diferencia en rojo si no es 0.
  - **Productos:** parámetros editables solo por admin.
- **Componentes:** `MovimientoStockDialog`, `ConteoStockDialog` y `ArqueoBufferDialog`.
- **Ficha del chopper** (`StockChopper.tsx`): mismo diseño, con Entregar, Devolución, Merma y Conteo sobre el libro nuevo.
- **Formulario del chopper:** al darlo de alta, o al pasarlo de Regular a Fijo, sugiere la entrega hasta el tope. Al marcarlo Retirado con stock, ofrece Devolución o Merma con deuda.
- **Resumen:** alertas de sede bajo mínimo («Pedir al proveedor: faltan X»), choppers en amarilla o roja con WhatsApp, más de 15 días sin conteo, buffers sin arqueo pasadas 72 horas y conciliación distinta de 0. Los choppers Inactivos quedan congelados, sin alertas.
- **Configuración:** sección Inventario para activar o desactivar el punto Guarenas-Guatire (admin).

## 3. Permisos
- Soporte y Admin: movimientos, conteos y arqueos.
- Solo Admin: parámetros, buffers, punto de reposición y confirmación de deudas por merma.

## 4. Entregas (cada una deja `main` funcionando)
1. Base de datos, migración de saldos, Sede, Movimientos, Productos y ficha del chopper.
2. Buffers de Soporte, conteos, arqueo y Conciliación.
3. Integración con Flota, alertas del Resumen y Configuración.

## Decisiones pendientes
1. **Deudas por merma a choppers en carro.** Hoy la base solo permite deudas de motos. Recomendación: permitirlas solo con el concepto «Merma de stock».
2. **Anulación.** Con el libro inmutable desaparece «Anular»; las correcciones se hacen con Ajustes. Recomendación: aceptar.
3. **Diferencias de arqueo.** Quedan a nombre del responsable de Soporte como registro y alerta; no pueden ser deuda porque las deudas son de choppers.
4. **Retiro con saldo negativo.** Recomendación: bloquear el retiro solo con saldo mayor que 0.
5. **Producto «Bolsa».** Usar el existente o crearlo con código `BOLSA`, consumo 1 por pedido y precio de venta 0 para editar.

Nota: con movimientos de origen a destino, la Conciliación cuadra por construcción. Sirve como verificación de seguridad; las diferencias físicas reales aparecen en los conteos.
