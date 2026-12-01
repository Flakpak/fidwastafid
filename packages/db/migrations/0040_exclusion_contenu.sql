-- 0040 — Contenu exclu : alcool et porc (lot EV-1a, 01/12/2026, CONTRAT-V1 §3,
-- trente-quatrième amendement). Aucun n'est publié, sur aucune page (décision de
-- Kamel).
--
-- contenu_exclu : jumelle de packages/schemas/src/contenuExclu.ts, mêmes listes
-- et mêmes cas de test (apps/web/tests/integration.ts). Titre et catégorie
-- d'origine, jamais la description ; mots entiers, sans casse ni accents.

set local lock_timeout = '5s';

create function public.contenu_exclu(titre text, origine text, categorie text) returns boolean
language sql
immutable
set search_path = ''
as $$
  with n as (
    select
      ' ' || trim(regexp_replace(regexp_replace(normalize(replace(lower(coalesce(titre, '')), 'œ', 'oe'), NFD),
        E'[̀-ͯ]', '', 'g'), '[^a-z0-9]+', ' ', 'g')) || ' ' as t,
      ' ' || trim(regexp_replace(regexp_replace(normalize(replace(lower(coalesce(origine, '')), 'œ', 'oe'), NFD),
        E'[̀-ͯ]', '', 'g'), '[^a-z0-9]+', ' ', 'g')) || ' ' as o
  )
  select
    exists (select 1 from unnest(array[
      'biere', 'bieres', 'bierre', 'bierres', 'vin', 'vins', 'whisky', 'vodka', 'rhum', 'gin', 'tequila', 'cognac',
      'champagne', 'mousseux', 'aperitif', 'liqueur', 'cidre', 'spiritueux', 'sangria', 'heineken',
      'tire bouchon', 'verre a biere', 'verres a biere', 'verre a vin', 'verres a vin', 'flute a champagne',
      'flutes a champagne', 'seau a champagne', 'carafe a vin', 'cave a vin', 'decanteur', 'shaker a cocktail',
      'verre a cocktail', 'verres a cocktail', 'kit cocktail',
      'porc', 'porcin', 'porcine', 'cochon', 'saindoux'
    ]) m where strpos(n.t, ' ' || m || ' ') > 0)
    or strpos(regexp_replace(n.t, ' sans alcool(?= )', ' ', 'g'), ' alcool ') > 0
    or (coalesce(categorie, '') = 'Maison'
        and exists (select 1 from unnest(array['flute', 'flutes']) m where strpos(n.t, ' ' || m || ' ') > 0))
    or (exists (select 1 from unnest(array[
          'jambon', 'lardons', 'lardon', 'bacon', 'saucisson', 'chorizo', 'rillettes', 'salami', 'mortadelle', 'pancetta', 'coppa'
        ]) m where strpos(n.t, ' ' || m || ' ') > 0)
        and not exists (select 1 from unnest(array['dinde', 'volaille', 'poulet', 'boeuf', 'veau', 'halal']) m
                         where strpos(n.t, ' ' || m || ' ') > 0))
    or exists (select 1 from unnest(array['cave', 'vins', 'bieres', 'spiritueux', 'alcools', 'porc']) m
                where strpos(n.o, ' ' || m || ' ') > 0)
  from n
$$;

revoke execute on function public.contenu_exclu(text, text, text) from public, anon, authenticated, service_role;

-- publier_vague (0039) : un deal échu au contenu exclu est rejeté, jamais publié.
-- Le reste est inchangé.
create or replace function public.publier_vague() returns integer
language sql
security definer
set search_path = ''
as $$
  with echus as materialized (
    select d.id, d.public_id, d.created_at as insere_le, d.publication_prevue, d.enseigne_id, d.prix_promo, d.prix_normal,
           public.contenu_exclu(d.titre, d.rayon, d.categorie) as exclu
      from public.deals d
     where d.statut = 'programme'
       and d.supprime_le is null
       and d.publication_prevue <= now()
       and (d.date_fin is null or d.date_fin >= public.jour_maroc())
  ),
  exclus as (
    update public.deals d
       set statut = 'rejete', motif_rejet = 'contenu exclu', updated_at = now(), motifs_publication_auto = null
      from echus e
     where d.id = e.id and e.exclu and d.statut = 'programme'
    returning d.public_id
  ),
  audit_exclus as (
    insert into public.journal_audit (admin_id, action, cible_type, cible_id, details)
    select '00000000-0000-0000-0000-000000000001'::uuid, 'update_deal', 'deal', x.public_id,
           jsonb_build_object(
             'statut', jsonb_build_object('avant', 'programme', 'apres', 'rejete'),
             'champs', jsonb_build_object('motifRejet', jsonb_build_object('avant', null, 'apres', 'contenu exclu')),
             'acteur', 'publier-vague'
           )
      from exclus x
    returning 1
  ),
  rangs as (
    select e.*,
           row_number() over (
             partition by e.enseigne_id
             order by 1 - e.prix_promo / nullif(e.prix_normal, 0) desc nulls last, e.public_id
           ) as rang
      from echus e
     where not e.exclu
  ),
  ordre as (
    select id, insere_le, publication_prevue, row_number() over (order by rang, enseigne_id) - 1 as position
      from rangs
  ),
  publies as (
    update public.deals d
       set statut = 'publie',
           created_at = now() - o.position * interval '1 millisecond',
           updated_at = now(),
           motifs_publication_auto = null
      from ordre o
     where d.id = o.id and d.statut = 'programme'
    returning d.public_id, o.insere_le, o.publication_prevue
  ),
  audit as (
    insert into public.journal_audit (admin_id, action, cible_type, cible_id, details)
    select '00000000-0000-0000-0000-000000000001'::uuid, 'update_deal', 'deal', p.public_id,
           jsonb_build_object(
             'statut', jsonb_build_object('avant', 'programme', 'apres', 'publie'),
             'champs', '{}'::jsonb,
             'acteur', 'publier-vague',
             'vague', p.publication_prevue,
             'insereLe', p.insere_le
           )
      from publies p
    returning 1
  )
  select count(*)::integer from audit
$$;

revoke execute on function public.publier_vague() from public, anon, authenticated, service_role;
