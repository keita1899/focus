-- Lock down Prisma-managed tables in Supabase's public schema.
-- This app talks to Postgres directly via Prisma/Next.js, not through Supabase's public REST API.
-- Enabling RLS without adding anon/authenticated policies blocks public API access while keeping
-- server-side access working for the database owner / privileged connection.

begin;

-- Remove public API role access first.
revoke all on table public."AppState" from anon, authenticated;
revoke all on table public."MemoBlock" from anon, authenticated;
revoke all on table public."Account" from anon, authenticated;
revoke all on table public."Session" from anon, authenticated;
revoke all on table public."User" from anon, authenticated;
revoke all on table public."PushSubscription" from anon, authenticated;
revoke all on table public."NotificationDelivery" from anon, authenticated;
revoke all on table public."VerificationToken" from anon, authenticated;

-- Turn on row level security for every Prisma table in public schema.
alter table public."AppState" enable row level security;
alter table public."MemoBlock" enable row level security;
alter table public."Account" enable row level security;
alter table public."Session" enable row level security;
alter table public."User" enable row level security;
alter table public."PushSubscription" enable row level security;
alter table public."NotificationDelivery" enable row level security;
alter table public."VerificationToken" enable row level security;

commit;
