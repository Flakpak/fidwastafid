-- Comptage de lignes par table et vue matérialisée (schémas applicatifs), identique côté production et recette.
-- Sortie : schéma.table <TAB> nombre. Lecture seule.
select n.nspname || '.' || c.relname,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where c.relkind in ('r', 'p', 'm') and n.nspname in ('public', 'analytique')
 order by 1;
