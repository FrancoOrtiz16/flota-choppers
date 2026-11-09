<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Mantener las operaciones de deuda, pagos y pedidos bajo RLS y cálculos en vistas SQL; evita que la interfaz altere saldos calculados.
- Usar el lenguaje visual de Choppi mediante tokens globales y componentes compartidos; asegura consistencia entre módulos.
- Weekly meeting calculations live in SQL and the shared report is a revocable, expiring snapshot exposed only through a hashed random token; never publish contacts, debts, raw orders, or unrestricted anonymous table access.
- The internal and shared weekly meeting routes reuse the same report component and validated payload schema so their metrics remain identical.
- Recruitment manual entries use the authenticated admin client under RLS; public applications use a validated write-only SQL function with no anonymous read policy, fixed initial stage and manual origin, so spreadsheet synchronization cannot retire them. Both forms reuse the same input schema.
- Guided recruitment interviews (`entrevistas`) are admin-only under RLS, one per candidate, autosaved as drafts and immutable once finalized (enforced by trigger). Scripts, questions and thresholds live only in `src/lib/entrevista-guion.ts`; interview data never writes to the Excel sync, Google Calendar or the candidate's Documentos field.
- Delay justifications (`justificaciones`) are one per order and stage (llegada, selección, caja, entrega). The database decides which stage passes the current maximum (`tardanzas_pedido`, `pedidos_feedback.tardanzas`) and creates the pending row; the UI only edits motive, detail, image and state through `guardar_justificacion`. Stage boundaries live in `orders_tiempos` (selección = inicio del picking → último producto/checkout, caja = último producto/checkout → en camino). A justified stage counts as within the maximum in the Chopper Score and is excluded from the "sin justificadas" averages; the shared weekly report carries motive names, never the free-text detail or the attachment.
- Test orders (`orders.es_prueba`) are excluded from every calculation: views and functions that compute read `pedidos_reales` (orders without test orders) or filter `NOT es_prueba` on `orders_tiempos`; only `pedidos_feedback` (Feedback table, shown struck through) and order editing see them. Any new calculation over orders must do the same.
- Order import is previewed with `simular_importacion_pedidos`, which runs `importar_pedidos_json` and rolls it back, so the pre-import report uses the exact same rules; fields absent from the JSON never overwrite stored values. Unknown choppers are created only through `crear_choppers_por_completar` (estado «Por completar», provisional flota `PC`); the database requires real flota, cédula and WhatsApp to leave that state.
- Documentos has three model types: `pdf_rellenable` (AcroForm text fields filled by `claveCampo` and flattened in the browser with pdf-lib), `word` (.docx with {llaves}: filled with docxtemplater and converted on the server by ConvertAPI using the `CONVERTAPI_SECRET` Lovable secret as a Bearer token; "Descargar Word lleno" is the browser fallback and is not logged) and `solo_descarga`. Generated PDFs go to `generados/` and `chopper_documentos` under RLS; ConvertAPI errors surface their real HTTP status, code and message.
- Comercios: the database creates one `comercios` row per distinct `orders.comercio` (trigger) and orders join it by exact trimmed name; per-commerce metrics come only from `metricas_comercios`. Demand vs coverage uses `demanda_por_hora` (orders created, last 4 complete weeks, zone = commerce zone or chopper fleet) against the current weekly schedule through `src/lib/cobertura.ts`, the same rule Mapas uses; thresholds live in `ajustes_operacion`.
