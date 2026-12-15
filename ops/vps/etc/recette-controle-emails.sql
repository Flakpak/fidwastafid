-- Recherche d'adresses e-mail réelles dans les colonnes texte et JSON des schémas applicatifs de la recette.
-- Une adresse en @recette.invalid n'est pas réelle. Sortie : une ligne « schéma.table.colonne<TAB>lignes » par
-- colonne concernée, puis « TOTAL<TAB>n ». Lecture seule.
create temp table _emails (cible text, n bigint);
do $$
declare r record; n bigint;
begin
  for r in
    select c.table_schema s, c.table_name t, c.column_name col
      from information_schema.columns c
      join information_schema.tables tt on tt.table_schema = c.table_schema and tt.table_name = c.table_name and tt.table_type = 'BASE TABLE'
     where c.table_schema in ('public', 'analytique') and c.data_type in ('text', 'character varying', 'jsonb', 'json')
  loop
    execute format(
      $f$select count(*) from %I.%I where regexp_replace(%I::text, '[A-Za-z0-9._%%+-]+@recette\.invalid', '', 'gi') ~ '[A-Za-z0-9._%%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'$f$,
      r.s, r.t, r.col) into n;
    if n > 0 then insert into _emails values (r.s || '.' || r.t || '.' || r.col, n); end if;
  end loop;
end $$;
select cible, n from _emails
union all
select 'TOTAL', coalesce(sum(n), 0) from _emails
order by 1;
