# Bindaz Chat

Omnichannel AI chatbot SaaS for Bangladeshi businesses: Facebook Messenger, Instagram DM,
WhatsApp Cloud API, Telegram and a website widget in one inbox, answered by Claude.

## Layout

| Path | What |
| --- | --- |
| `apps/api` | Fastify API: webhooks, conversation engine, REST + Socket.IO for the dashboard |
| `apps/web` | Next.js dashboard: unified inbox, bot settings, channels, billing |
| `packages/db` | Prisma schema (multi-tenant, `workspaceId` on every row) |
| `packages/channels` | One adapter per channel, all mapped to one message model |
| `packages/ai` | Claude reply engine: RAG over the workspace knowledge base, handoff |
| `docs/` | Architecture and decisions |

## Local setup

```bash
cp .env.example .env      # fill in keys
docker compose up -d      # Postgres (pgvector) + Redis
pnpm install
pnpm db:migrate
```

See `docs/architecture.md` for the design.
