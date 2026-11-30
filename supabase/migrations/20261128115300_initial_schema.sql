begin;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.animals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tag_number text not null check (length(trim(tag_number)) > 0),
  name text,
  category text not null check (
    category in ('cow', 'heifer', 'female_calf', 'male_calf', 'steer', 'bull')
  ),
  sex text not null check (sex in ('female', 'male')),
  breed text not null,
  birth_date date,
  age_months integer check (age_months is null or age_months >= 0),
  origin text not null check (origin in ('born_here', 'purchased', 'external')),
  status text not null default 'active' check (status in ('active', 'inactive')),
  notes text,
  photo_path text,
  -- Soft deletion preserves the animal's weighing and handling history.
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint animals_user_tag_unique unique (user_id, tag_number),
  constraint animals_id_user_unique unique (id, user_id)
);

create table public.weighings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  animal_id uuid not null,
  weight_kg numeric(8, 2) not null check (weight_kg > 0),
  weighed_on date not null,
  created_at timestamptz not null default now(),
  constraint weighings_animal_owner_fk
    foreign key (animal_id, user_id)
    references public.animals (id, user_id)
    on delete cascade
);

create table public.handlings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (
    type in ('vaccination', 'deworming', 'insemination', 'birth', 'drying')
  ),
  scope text not null check (scope in ('individual', 'collective')),
  scheduled_date date not null,
  performed_date date,
  status text not null default 'scheduled' check (status in ('scheduled', 'completed')),
  notes text,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint handlings_id_user_unique unique (id, user_id)
);

create table public.handling_animals (
  user_id uuid not null references auth.users (id) on delete cascade,
  handling_id uuid not null,
  animal_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'completed')),
  performed_date date,
  created_at timestamptz not null default now(),
  primary key (handling_id, animal_id),
  constraint handling_animals_handling_owner_fk
    foreign key (handling_id, user_id)
    references public.handlings (id, user_id)
    on delete cascade,
  constraint handling_animals_animal_owner_fk
    foreign key (animal_id, user_id)
    references public.animals (id, user_id)
    on delete cascade
);

create table public.alert_dismissals (
  user_id uuid not null references auth.users (id) on delete cascade,
  handling_id uuid not null,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, handling_id),
  constraint alert_dismissals_handling_owner_fk
    foreign key (handling_id, user_id)
    references public.handlings (id, user_id)
    on delete cascade
);

create index animals_user_status_idx on public.animals (user_id, status)
  where deleted_at is null;
create index weighings_user_animal_date_idx
  on public.weighings (user_id, animal_id, weighed_on desc);
create index handlings_user_date_status_idx
  on public.handlings (user_id, scheduled_date, status);
create index handling_animals_user_animal_idx
  on public.handling_animals (user_id, animal_id);
create index handling_animals_user_handling_idx
  on public.handling_animals (user_id, handling_id);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger animals_set_updated_at
  before update on public.animals
  for each row execute function public.set_updated_at();

create trigger handlings_set_updated_at
  before update on public.handlings
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.animals enable row level security;
alter table public.weighings enable row level security;
alter table public.handlings enable row level security;
alter table public.handling_animals enable row level security;
alter table public.alert_dismissals enable row level security;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.animals to authenticated;
grant select, insert, update, delete on
  public.weighings,
  public.handlings,
  public.handling_animals,
  public.alert_dismissals
to authenticated;

revoke all on public.profiles from anon;
revoke all on public.animals from anon;
revoke all on public.weighings from anon;
revoke all on public.handlings from anon;
revoke all on public.handling_animals from anon;
revoke all on public.alert_dismissals from anon;

create policy "Users can read their own profile"
  on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their own profile"
  on public.profiles for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can read their own animals"
  on public.animals for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can create their own animals"
  on public.animals for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update their own animals"
  on public.animals for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can manage their own weighings"
  on public.weighings for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can manage their own handlings"
  on public.handlings for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can manage their own handling participants"
  on public.handling_animals for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users can manage their own alert dismissals"
  on public.alert_dismissals for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

commit;
