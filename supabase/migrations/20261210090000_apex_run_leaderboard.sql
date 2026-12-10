create table if not exists public.apex_leaderboard (
  player_id uuid primary key,
  pseudo text not null default 'Pilote' check (char_length(pseudo) between 1 and 18),
  best_score integer not null default 0 check (best_score >= 0),
  updated_at timestamptz not null default now()
);
create index if not exists apex_leaderboard_score_idx on public.apex_leaderboard (best_score desc, updated_at asc);
create or replace function public.apex_keep_best_score()
returns trigger language plpgsql set search_path = public
as $$ begin
  if tg_op = 'UPDATE' then
    new.best_score := greatest(old.best_score, new.best_score);
  end if;
  new.updated_at := now();
  return new;
end; $$;
drop trigger if exists apex_leaderboard_keep_best on public.apex_leaderboard;
create trigger apex_leaderboard_keep_best before update on public.apex_leaderboard
for each row execute function public.apex_keep_best_score();
alter table public.apex_leaderboard enable row level security;
drop policy if exists "Leaderboard is publicly readable" on public.apex_leaderboard;
create policy "Leaderboard is publicly readable" on public.apex_leaderboard for select to anon, authenticated using (true);
drop policy if exists "Players can submit their own score" on public.apex_leaderboard;
create policy "Players can submit their own score" on public.apex_leaderboard for insert to anon, authenticated with check (true);
drop policy if exists "Players can update leaderboard scores" on public.apex_leaderboard;
create policy "Players can update leaderboard scores" on public.apex_leaderboard for update to anon, authenticated using (true) with check (true);
create or replace function public.apex_player_rank(player_uuid uuid)
returns bigint language sql stable security definer set search_path = public
as $$ select count(*) + 1 from public.apex_leaderboard mine join public.apex_leaderboard other on other.best_score > mine.best_score where mine.player_id = player_uuid; $$;
grant execute on function public.apex_player_rank(uuid) to anon, authenticated;
grant select, insert, update on public.apex_leaderboard to anon, authenticated;
