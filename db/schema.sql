-- One private workspace per authenticated account. Apply in Supabase SQL Editor.
create table if not exists public.workspaces (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  revision integer not null default 0 check (revision >= 0),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 1000000)
);
alter table public.workspaces enable row level security;
revoke all on public.workspaces from anon;
grant select, insert, update on public.workspaces to authenticated;
create policy "read own workspace" on public.workspaces
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "create own workspace" on public.workspaces
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own workspace" on public.workspaces
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Fixed-window account quota shared by all serverless instances.
create table if not exists public.ai_quota (
  user_id uuid primary key references auth.users on delete cascade,
  bucket timestamptz not null,
  calls integer not null
);
alter table public.ai_quota enable row level security;
revoke all on public.ai_quota from anon, authenticated;
create or replace function public.take_ai_slot() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  minute_start timestamptz := date_trunc('minute', now());
  used integer;
begin
  if caller is null then return false; end if;
  insert into public.ai_quota as q (user_id, bucket, calls)
  values (caller, minute_start, 1)
  on conflict (user_id) do update set
    bucket = greatest(q.bucket, excluded.bucket),
    calls = case when q.bucket < excluded.bucket then 1 else q.calls + 1 end
  where q.bucket < excluded.bucket or q.calls < 10
  returning calls into used;
  return coalesce(used <= 10, false);
end;
$$;
revoke all on function public.take_ai_slot() from public;
grant execute on function public.take_ai_slot() to authenticated;
