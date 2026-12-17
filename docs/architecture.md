# Architecture

Full plan (Bangla): https://claude.ai/artifact/U4Ssu4TDcvV6NarBUoYSzs

## Message flow

1. A channel webhook hits `apps/api` (`/webhooks/meta`, `/webhooks/telegram/:botId`, `/widget/:key/messages`).
2. Meta webhooks are signature-checked (`X-Hub-Signature-256`), parsed by the channel adapter into one
   `InboundMessage` shape, and queued (BullMQ on Redis; in-process when `REDIS_URL` is unset).
3. `engine.ts#handleInbound` routes by `(channelType, externalId)` to a workspace, stores the message
   idempotently, and notifies the dashboard over Socket.IO.
4. If the conversation is in `BOT` status, Claude answers from the workspace's products/services
   (`CatalogItem`) and knowledge base. Tool calls become actions: `save_lead` updates the contact,
   `request_human` moves the chat to `HUMAN` status so the bot goes quiet.
5. An agent reply from the inbox also moves the chat to `HUMAN`. "বটকে দিন" puts it back to `BOT`.

## Tenancy

- Every tenant table carries `workspaceId`. `withWorkspace()` runs queries in a transaction with
  `app.workspace_id` set, and `prisma/migrations/rls.sql` enforces it with Postgres RLS.
- The API must connect as a **non-superuser** role (superusers bypass RLS). Run migrations and the
  seed script as the owner role.
- `Channel`, `User` and `Membership` are outside RLS: they are read before the workspace is known
  (webhook routing, login).

## Tested

- Unit: channel parsing and signatures, prompt building, engine decisions (13 tests, `pnpm test`).
- End to end (local Postgres 16, mock Claude endpoint): widget message → bot reply with catalog
  price → lead saved → agent takeover; a second workspace sees none of the first's data, and a
  query without workspace context returns 0 rows.

## Not built yet

- One-click Facebook Login for Business and WhatsApp Embedded Signup (after Meta App Review).
- Signup and billing, media download (images/voice to Claude), RAG with pgvector embeddings,
  WhatsApp templates outside the 24h window.
