-- RAPPORTS-1 : 1 million de relevés FABRIQUÉS, sur une base jetable vidée, jamais ailleurs. 28 enseignes, 10 000 produits,
-- 100 jours jusqu'à hier ; un tiers des produits en promo par vagues de 12 jours, 5 % en promo permanente, 3 % de jours non lus.
truncate public.releves_prix, public.produits cascade;
insert into public.enseignes (slug, nom) select distinct enseigne, enseigne from analytique.couvertures on conflict (slug) do nothing;
insert into public.produits (enseigne_id, lien_canonique, titre, categorie, ean)
select e.id, 'https://essai.invalid/' || i, 'Essai ' || i, (array['Mode', 'Maison', 'High-Tech', 'Beauté', 'Sport', 'Alimentaire', 'Autre'])[1 + i % 7],
       case when i % 10 = 0 then lpad((i / 20)::text, 13, '0') end
  from generate_series(1, 10400) i
  join (select id, row_number() over (order by slug) - 1 as rang, count(*) over () as nb from public.enseignes where slug in (select enseigne from analytique.couvertures)) e on e.rang = i % e.nb;
insert into public.releves_prix (produit_id, jour, prix, prix_barre, source_releve, suspect)
select p.id, d::date, x.base * case when x.promo then 0.7 else 1 end, case when x.promo then x.base * (1 + (p.id % 3) * 0.1) end, 'scraping', random() < 0.002
  from public.produits p
  cross join generate_series(public.jour_maroc()::timestamp - interval '100 days', public.jour_maroc()::timestamp - interval '1 day', interval '1 day') d
  cross join lateral (select 50 + p.id % 900 + (extract(doy from d)::integer / 40) * 5 as base,
                             p.id % 20 = 0 or (p.id % 3 = 0 and (extract(epoch from d)::bigint / 86400 + p.id) % 45 < 12) as promo) x
 where random() > 0.03;
insert into analytique.reperes (cle, valeur) values ('premier_jour_fiable', public.jour_maroc() - 100) on conflict (cle) do update set valeur = excluded.valeur;
analyze public.releves_prix, public.produits;
select count(*) as releves, count(distinct produit_id) as produits, min(jour) as du, max(jour) as au from public.releves_prix;
