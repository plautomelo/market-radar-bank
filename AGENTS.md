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

## Crypto Radar rules
- Research tables are read-only for signed-in users via RLS; all writes go through admin-checked server functions using the service-role client, so data integrity can't be bypassed from the browser.
- Asset identity comes from `src/lib/identity.ts` canonical keys (network + normalized contract, or network + native code), never symbol alone.
- External API calls live only in `*.functions.ts` server functions; each run is logged in `collection_runs`.
- Every new signup becomes a viewer (DB trigger); admin is granted only by a manual backend change, so a public signup can never claim admin.

## Collection automation
- Manual admin calls and authenticated managed cron callbacks share a service-role-only atomic lease RPC; this prevents concurrent writes per provider.
- Internal collectors remain in a server-only `*.functions.ts` module, dynamically loaded through the authorized runner; never expose collectors as public server functions.
- Managed callback scheduling uses structured schedule tools, while a read-only application table mirrors safe schedule metadata for Fontes; never store cron credentials there.
- Batch collection writes and cap outbound concurrency at four to leave room for database operations within the runtime budget.
