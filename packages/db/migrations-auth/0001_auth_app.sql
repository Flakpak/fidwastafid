-- Authentification auto-hébergée (DATA-2a, conception §5) : schéma auth_app, tables de Better Auth.
-- Bases LOCALES seulement (recette, puis serveur à la BASCULE). Jamais chez Supabase : le bloc ci-dessous
-- fait échouer le fichier entier, même appliqué à la main.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') or to_regclass('auth.users') is not null then
    raise exception 'auth_app : base Supabase détectée, migration refusée';
  end if;
end $$;

create schema auth_app;

create table auth_app."user" (
  "id" uuid primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" boolean not null default false,
  "image" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table auth_app."session" (
  "id" uuid primary key,
  "expiresAt" timestamptz not null,
  "token" text not null unique,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  "ipAddress" text,
  "userAgent" text,
  "userId" uuid not null references auth_app."user" ("id") on delete cascade
);
create index session_user_idx on auth_app."session" ("userId");

create table auth_app."account" (
  "id" uuid primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" uuid not null references auth_app."user" ("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index account_user_idx on auth_app."account" ("userId");

create table auth_app."verification" (
  "id" uuid primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index verification_identifier_idx on auth_app."verification" ("identifier");

alter table auth_app."user" enable row level security;
alter table auth_app."session" enable row level security;
alter table auth_app."account" enable row level security;
alter table auth_app."verification" enable row level security;

-- public.users relié aux comptes (conception §5). NOT VALID : les lignes héritées de Supabase (comptes non
-- migrés, décision du 09/12) restent en place ; la contrainte s'applique aux nouvelles lignes.
alter table public.users
  add constraint users_compte_fk foreign key (id) references auth_app."user" (id) not valid;
