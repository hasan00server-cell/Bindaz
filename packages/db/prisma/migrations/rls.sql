-- Row-Level Security: apply after the first Prisma migration.
-- The API sets `SET LOCAL app.workspace_id = '<id>'` inside each request transaction.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Contact','ContactIdentity','Conversation','Message',
                           'BotConfig','KnowledgeDoc','KnowledgeChunk','UsageRecord','CatalogItem']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING ("workspaceId" = current_setting('app.workspace_id', true))
      WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true))$p$, t);
  END LOOP;
END $$;
