-- 0002 — Purges après la BASCULE (DATA-4b, point 6) : RAPPORT SEULEMENT.
-- Les deux purges d'origine (apps/pipeline/purger-images.mjs, purger-lignes.mjs, dimanche 04:00 et 04:30 UTC en mode à blanc)
-- tournaient dans GitHub Actions. Sur le serveur, la sélection des candidats est la MÊME (mêmes conditions, mêmes délais : 90 jours
-- pour les images, 60 jours pour les lignes) mais ces fonctions sont en LECTURE SEULE : elles n'écrivent rien, ne suppriment rien.
-- Aucune suppression n'est armée. Un essai CI compare le texte des conditions à celui des scripts d'origine.
create function public.purge_images_rapport(p_delai_jours integer default 90)
returns table (public_id text, image_key text, supprime_le timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select d.public_id, d.image_key, d.supprime_le
    from public.deals d
    join public.deals_protection dp on dp.public_id = d.public_id
   where d.supprime_le is not null
     and d.supprime_le < now() - make_interval(days => p_delai_jours)
     and d.image_purgee_le is null
     and d.image_key is not null
     and dp.protege = false
   order by d.supprime_le asc
$$;

create function public.purge_lignes_rapport(p_delai_jours integer default 60)
returns table (public_id text, statut text, created_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select d.public_id, d.statut, d.created_at
    from public.deals d
    join public.deals_protection dp on dp.public_id = d.public_id
   where d.supprime_le is null
     and d.statut = any(array['rejete', 'auto_draft']::text[])
     and d.created_at < now() - make_interval(days => p_delai_jours)
     and (d.statut <> 'auto_draft' or d.vu_le < now() - make_interval(days => p_delai_jours))
     and dp.protege = false
   order by d.created_at asc
$$;

revoke all on function public.purge_images_rapport(integer), public.purge_lignes_rapport(integer)
  from public, anon, authenticated, service_role;
