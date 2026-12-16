-- DATA-2b : administration avec TOTP et journal des limitations. Bases LOCALES seulement (recette, puis serveur à
-- la BASCULE), jamais chez Supabase.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') or to_regclass('auth.users') is not null then
    raise exception 'auth_app : base Supabase détectée, migration refusée';
  end if;
end $$;

-- secret TOTP chiffré (AES-256-GCM) ; « actif » après le premier code juste ; dernier_pas interdit le rejeu
create table auth_app.admin_totp (
  user_id uuid primary key references auth_app."user" ("id") on delete cascade,
  secret text not null,
  actif boolean not null default false,
  dernier_pas bigint,
  created_at timestamptz not null default now()
);

-- codes de secours à usage unique : empreintes seulement
create table auth_app.admin_code_secours (
  user_id uuid not null references auth_app.admin_totp (user_id) on delete cascade,
  empreinte text not null,
  utilise_le timestamptz,
  primary key (user_id, empreinte)
);

-- session admin : liée à la session du membre, échéance fixe (8 h), jamais repoussée
create table auth_app.admin_session (
  session_id uuid primary key references auth_app."session" ("id") on delete cascade,
  expire_le timestamptz not null
);

alter table auth_app.admin_totp enable row level security;
alter table auth_app.admin_code_secours enable row level security;
alter table auth_app.admin_session enable row level security;

-- une limitation de connexion n'a pas d'auteur admin
alter table public.journal_audit alter column admin_id drop not null;
