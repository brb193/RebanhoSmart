begin;

create or replace function public.create_handling_with_animals_idempotent(
  p_handling_id uuid,
  p_type text,
  p_scope text,
  p_scheduled_date date,
  p_status text,
  p_performed_date date,
  p_notes text,
  p_participants jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication is required.'
      using errcode = '42501';
  end if;

  if jsonb_typeof(p_participants) is distinct from 'array' then
    raise exception 'At least one participant is required.'
      using errcode = '22023';
  end if;

  if jsonb_array_length(p_participants) = 0 then
    raise exception 'At least one participant is required.'
      using errcode = '22023';
  end if;

  if p_scope = 'individual' and jsonb_array_length(p_participants) <> 1 then
    raise exception 'Individual handling must have exactly one participant.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.handlings
    where id = p_handling_id
      and user_id = v_user_id
  ) then
    return p_handling_id;
  end if;

  insert into public.handlings (
    id,
    user_id,
    type,
    scope,
    scheduled_date,
    performed_date,
    status,
    notes
  )
  values (
    p_handling_id,
    v_user_id,
    p_type,
    p_scope,
    p_scheduled_date,
    p_performed_date,
    p_status,
    nullif(trim(p_notes), '')
  );

  insert into public.handling_animals (
    user_id,
    handling_id,
    animal_id,
    status,
    performed_date
  )
  select
    v_user_id,
    p_handling_id,
    (participant.value ->> 'animal_id')::uuid,
    participant.value ->> 'status',
    nullif(participant.value ->> 'performed_date', '')::date
  from jsonb_array_elements(p_participants) as participant(value);

  return p_handling_id;
end;
$$;

revoke all on function public.create_handling_with_animals_idempotent(
  uuid, text, text, date, text, date, text, jsonb
) from public, anon;
grant execute on function public.create_handling_with_animals_idempotent(
  uuid, text, text, date, text, date, text, jsonb
) to authenticated;

commit;
