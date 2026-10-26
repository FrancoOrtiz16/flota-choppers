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
