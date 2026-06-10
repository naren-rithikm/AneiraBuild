-- Admin action audit log.
--
-- Append-only record of every admin write. Powers /admin/audit viewer
-- and forensic investigation when an editor wonders "who changed X?".
--
-- The table is intentionally narrow:
--   actor     — username from the JWT cookie (cosmetic; ADMIN_USERNAME)
--   action    — e.g. "save_banners", "delete_media", "save_edits"
--   target    — resource identifier ("banners", "media:/path/foo.jpg")
--   diff      — JSON snapshot of what changed (optional)
--   ip / ua   — request metadata for compromise investigation
--
-- Writes failing here MUST NOT break the primary save. See
-- lib/cms/audit.ts:logAdminAction — it swallows + warns on failure.

create table if not exists public.admin_audit (
  id          bigserial primary key,
  actor       text,
  action      text not null,
  target      text not null,
  diff        jsonb,
  ip          text,
  ua          text,
  created_at  timestamptz not null default now()
);

create index if not exists admin_audit_created_at_idx
  on public.admin_audit (created_at desc);
create index if not exists admin_audit_action_idx
  on public.admin_audit (action);
create index if not exists admin_audit_target_idx
  on public.admin_audit (target);

alter table public.admin_audit enable row level security;
-- No policies — server-only access via the service role key.
