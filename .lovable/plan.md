# Pedidos en cola del mismo cliente (lotes)

Objetivo: que el pedido 2 en adelante de un mismo cliente con el mismo chopper deje de salir con tardanzas injustas, sin tocar estándares, vigencias ni el cálculo de los pedidos que no están en lote.

## 1. Datos e importación
- Cada pedido guarda: cliente, lote, posición en el lote y total de pedidos del lote (todos opcionales; sin lote = 1 de 1).
- La importación JSON/CSV acepta `cliente_id`, `lote_id`, `posicion_en_lote`, `pedidos_en_lote`. Si vienen, se usan tal cual; si no, se detectan solos.
- Detección automática: mismo chopper del sistema + mismo cliente, encadenados cuando uno se asigna antes de que se entregue el otro. Lote = código del primero asignado; posición según inicio real del picking (o asignación si falta).
- La vista previa de importación muestra cuántos lotes se detectarían, con las mismas reglas.
- Al terminar, se recalculan los pedidos ya cargados que tengan cliente.

## 2. Tiempos (solo posición 2 en adelante)
- Fin del pedido anterior = último producto + caja del anterior (o su checkout si es posterior); sin datos = inicio del picking actual.
- **Espera por cola** (asignación → fin del anterior): en gris, no es tardanza, no entra al Score.
- **Traslado y llegada** (fin del anterior → inicio del picking): se mide contra el estándar de Llegada vigente; si el anterior es del mismo comercio se muestra «Mismo comercio» y no se evalúa.
- Selección y caja: igual que hoy. El inicio del picking siempre es el inicio real, nunca el picking del sistema.
- **Entrega**: se evalúa una vez por lote, en el último entregado; los demás muestran «Entrega en lote».

## 3. Justificación automática
- Nuevo motivo «Cola (mismo cliente)» en Motivos de demora.
- Si el único retraso es la espera por cola, queda justificado solo con ese motivo y no cuenta en «por justificar». Retrasos de traslado, selección o caja siguen pidiendo justificación como hoy.

## 4. Pantalla de Tiempos
- Columna «Lote» con etiqueta «Lote 2/3»; al tocarla abre un panel con los pedidos del lote, su línea de tiempo y dos indicadores:
  - Tiempo total para el cliente (creado del primero → entregado del último).
  - Tiempo esperado del lote (selección esperada de todos los productos + una caja por comercio distinto + una entrega por distancia), en verde / ámbar / rojo.
- Filtro «Solo pedidos en lote».

## 5. Score, feedback y reunión
- Chopper Score: una entrega por lote; la espera por cola no penaliza.
- Resumen y Reunión semanal (también la versión compartida): % de pedidos en lote y pedidos por hora de cada chopper con lote y sin lote.
- Feedback: menciona «pedido 2 de 3 en cola del mismo cliente».

## Detalles técnicos
- Migración aditiva en `orders` (`cliente_id`, `lote_id`, `posicion_en_lote`, `pedidos_en_lote` default 1, `lote_manual` boolean) + función `recalcular_lotes(_choppers)` llamada desde `importar_pedidos_json` y un backfill; `simular_importacion_pedidos` la hereda por rollback.
- Recrear `pedidos_reales` primero (SELECT * congela columnas) y luego `orders_tiempos` con columnas nuevas (`espera_cola_min`, `traslado_min`, `mismo_comercio`, `entrega_evaluada`), manteniendo idénticos los valores de pedidos con `pedidos_en_lote = 1`.
- `tardanzas_pedido` / `pedidos_feedback.tardanzas` y el disparador de justificaciones usan los tramos nuevos; el motivo se inserta como dato de configuración.
- Score y vistas de reunión: filtrar entrega por `entrega_evaluada`; añadir campos al payload validado compartido (mismo componente interno y compartido).
- Pruebas: comparar antes/después que los pedidos sin lote no cambian, y pruebas de las reglas de detección y del motivo automático.
