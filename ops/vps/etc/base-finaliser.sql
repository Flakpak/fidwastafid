-- Après les migrations (DATA-4a) : propriété des objets à fws_proprietaire, aucune tâche pg_cron active.
-- Exécuté par postgres, à chaque fois que des migrations viennent d'être appliquées.
do $$
declare
  o record;
begin
  for o in select nspname from pg_namespace where nspname in ('public', 'analytique', 'auth_app', 'http_prive') loop
    execute format('alter schema %I owner to fws_proprietaire', o.nspname);
  end loop;
  -- tables, vues, séquences libres (les séquences des colonnes suivent leur table)
  for o in
    select c.oid::regclass::text as nom, c.relkind from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'analytique', 'auth_app', 'http_prive') and c.relkind in ('r', 'p', 'v', 'm', 'S')
       and not exists (select 1 from pg_depend d where d.objid = c.oid and d.classid = 'pg_class'::regclass and d.deptype = 'e')
       and not (c.relkind = 'S' and exists (select 1 from pg_depend d where d.objid = c.oid and d.classid = 'pg_class'::regclass and d.deptype in ('a', 'i')))
     order by (c.relkind = 'S')
  loop
    execute format('alter %s %s owner to fws_proprietaire',
      case o.relkind when 'v' then 'view' when 'm' then 'materialized view' when 'S' then 'sequence' else 'table' end, o.nom);
  end loop;
  for o in
    select p.oid::regprocedure::text as nom, p.prokind from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'analytique', 'auth_app', 'http_prive')
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e')
  loop
    execute format('alter %s %s owner to fws_proprietaire', case o.prokind when 'p' then 'procedure' else 'function' end, o.nom);
  end loop;
  for o in
    select t.oid::regtype::text as nom from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where n.nspname in ('public', 'analytique', 'auth_app', 'http_prive') and t.typtype in ('c', 'e', 'd')
       and (t.typrelid = 0 or exists (select 1 from pg_class c where c.oid = t.typrelid and c.relkind = 'c'))
       and not exists (select 1 from pg_depend d where d.objid = t.oid and d.classid = 'pg_type'::regclass and d.deptype = 'e')
  loop
    execute format('alter type %s owner to fws_proprietaire', o.nom);
  end loop;
end $$;

-- tâches pg_cron : les migrations en planifient ; aucune ne tourne tant que fws-taches activer n'a pas posé fws.taches_actives
-- (DATA-4b). Une fois activées, elles sont conservées : une migration ultérieure ne les arrête jamais en silence.
do $$ begin
  if coalesce(current_setting('fws.taches_actives', true), '') <> 'on' then
    perform cron.unschedule(jobid) from cron.job;
  end if;
end $$;

alter database fidwastafid owner to fws_proprietaire;
alter database fidwastafid set search_path = public, extensions;
