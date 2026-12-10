-- Firm profiles entered on the home page or in /onboarding. One row per browser (client_id), so one
-- visitor can't overwrite another firm's entry. Only the server (service role) can read or write:
-- row level security is on and there are no policies for the public keys.

create table if not exists firm_profiles (
  id uuid primary key default gen_random_uuid(),
  client_id text not null unique,
  domain text,
  name text not null,
  services text[] not null default '{}',
  -- what the browser claims vs what the signed verification cookie proves
  claimed_verification text not null default 'unverified',
  verified_email text,
  verified_level text,
  profile jsonb not null,
  save_count int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists firm_profiles_domain on firm_profiles(domain);
create index if not exists firm_profiles_updated on firm_profiles(updated_at desc);

alter table firm_profiles enable row level security;

-- Upsert that counts saves (supabase-js upsert can't increment)
create or replace function save_firm_profile(
  p_client_id text, p_domain text, p_name text, p_services text[], p_claimed text,
  p_email text, p_level text, p_profile jsonb
) returns void language sql security definer set search_path = public as $$
  insert into firm_profiles (client_id, domain, name, services, claimed_verification, verified_email, verified_level, profile)
  values (p_client_id, p_domain, p_name, p_services, p_claimed, p_email, p_level, p_profile)
  on conflict (client_id) do update set
    domain = excluded.domain, name = excluded.name, services = excluded.services,
    claimed_verification = excluded.claimed_verification,
    verified_email = coalesce(excluded.verified_email, firm_profiles.verified_email),
    verified_level = coalesce(excluded.verified_level, firm_profiles.verified_level),
    profile = excluded.profile, save_count = firm_profiles.save_count + 1, updated_at = now();
$$;

revoke all on function save_firm_profile from public, anon, authenticated;
grant execute on function save_firm_profile to service_role;
