begin;

alter table public.animals
  add column version integer not null default 1
  constraint animals_version_positive check (version > 0);

create function public.increment_animal_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version = old.version + 1;
  return new;
end;
$$;

create function public.increment_handling_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version = old.version + 1;
  return new;
end;
$$;

revoke all on function public.increment_animal_version()
  from public, anon, authenticated;
revoke all on function public.increment_handling_version()
  from public, anon, authenticated;

create trigger animals_increment_version
  before update on public.animals
  for each row execute function public.increment_animal_version();

create trigger handlings_increment_version
  before update on public.handlings
  for each row execute function public.increment_handling_version();

create function public.complete_handling_if_version_matches(
  p_handling_id uuid,
  p_performed_date date,
  p_expected_version integer
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_updated_version integer;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.'
      using errcode = '42501';
  end if;

  update public.handlings
  set status = 'completed',
      performed_date = p_performed_date
  where user_id = v_user_id
    and id = p_handling_id
    and version = p_expected_version
  returning version into v_updated_version;

  if v_updated_version is null then
    raise exception 'The handling changed in another session.'
      using errcode = '40001';
  end if;

  update public.handling_animals
  set status = 'completed',
      performed_date = p_performed_date
  where user_id = v_user_id
    and handling_id = p_handling_id
    and status = 'pending';

  return v_updated_version;
end;
$$;

revoke all on function public.complete_handling_if_version_matches(uuid, date, integer)
  from public, anon;
grant execute on function public.complete_handling_if_version_matches(uuid, date, integer)
  to authenticated;

revoke all on function public.complete_handling(uuid, date)
  from public, anon, authenticated;

commit;
