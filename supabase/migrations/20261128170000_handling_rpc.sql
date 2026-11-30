begin;

create or replace function public.create_handling_with_animals(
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
  v_handling_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.'
      using errcode = '42501';
  end if;

  if jsonb_typeof(p_participants) is distinct from 'array' then
    raise exception 'Participants must be a JSON array.'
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

  insert into public.handlings (
    user_id,
    type,
    scope,
    scheduled_date,
    performed_date,
    status,
    notes
  )
  values (
    v_user_id,
    p_type,
    p_scope,
    p_scheduled_date,
    p_performed_date,
    p_status,
    nullif(trim(p_notes), '')
  )
  returning id into v_handling_id;

  insert into public.handling_animals (
    user_id,
    handling_id,
    animal_id,
    status,
    performed_date
  )
  select
    v_user_id,
    v_handling_id,
    (participant.value ->> 'animal_id')::uuid,
    participant.value ->> 'status',
    nullif(participant.value ->> 'performed_date', '')::date
  from jsonb_array_elements(p_participants) as participant(value);

  return v_handling_id;
end;
$$;

create or replace function public.complete_handling(
  p_handling_id uuid,
  p_performed_date date
)
returns void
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

  update public.handling_animals
  set status = 'completed',
      performed_date = p_performed_date
  where user_id = v_user_id
    and handling_id = p_handling_id
    and status = 'pending';

  update public.handlings
  set status = 'completed',
      performed_date = p_performed_date
  where user_id = v_user_id
    and id = p_handling_id;

  if not found then
    raise no_data_found using message = 'Handling was not found for this user.';
  end if;
end;
$$;

revoke all on function public.create_handling_with_animals(text, text, date, text, date, text, jsonb)
  from public, anon;
revoke all on function public.complete_handling(uuid, date)
  from public, anon;

grant execute on function public.create_handling_with_animals(text, text, date, text, date, text, jsonb)
  to authenticated;
grant execute on function public.complete_handling(uuid, date)
  to authenticated;

commit;
