-- 0039 — Publication par vagues et index des requêtes publiques (lot SRC-2, 01/12/2026,
-- CONTRAT-V1 §3, trente-troisième amendement).
--
-- `programme` : éligible, en attente de sa vague, exposé nulle part. Toujours
-- une vague assignée.
--
-- Index classiques, pas `concurrently` : le runner applique chaque migration
-- dans une transaction (packages/db/src/migrate.ts). Tables de quelques milliers
-- de lignes : verrou de quelques dizaines de millisecondes.

set local lock_timeout = '5s';

alter table public.deals
  add column publication_prevue timestamptz,
  drop constraint deals_statut_check,
  add constraint deals_statut_check
    check (statut in ('auto_draft', 'en_attente', 'programme', 'publie', 'rejete', 'expire')),
  add constraint deals_programme_vague_check
    check (statut <> 'programme' or publication_prevue is not null);

create index deals_programme_idx on public.deals (publication_prevue) where statut = 'programme';
create index deals_statut_categorie_idx on public.deals (statut, categorie);
create index commentaires_deal_idx on public.commentaires (deal_id);

-- deals_protection (migration 0015) : le premier sert la fiche (un deal). Le
-- sitemap évalue tous les deals d'un coup : Postgres construit alors la liste
-- des cibles de chaque condition, et lisait toute la table. Les trois partiels
-- portent exactement ces conditions ; les reprendre si la vue change.
create index journal_audit_cible_idx on public.journal_audit (cible_type, cible_id);
create index journal_audit_publie_idx on public.journal_audit (cible_id)
  where cible_type = 'deal'
    and coalesce(details -> 'statut' ->> 'apres', details ->> 'apres') = 'publie';
create index journal_audit_diffuse_idx on public.journal_audit (cible_id)
  where cible_type = 'deal' and action in ('diffuser_telegram', 'diffuser_discord');
create index journal_audit_doute_idx on public.journal_audit (cible_id)
  where cible_type = 'deal' and action not in (
    'update_deal', 'update_statut', 'bulk_update_statut',
    'diffuser_telegram', 'annuler_diffusion_telegram',
    'diffuser_discord', 'annuler_diffusion_discord',
    'update_image_depuis_lien', 'supprimer_deal', 'restaurer_deal'
  );
analyze public.journal_audit;
analyze public.deals;

-- Publie les deals programmés échus ; renvoie leur nombre. Une date de fin passée
-- entre-temps n'est pas publiée (expirer-publies l'expire au run suivant).
-- created_at : date de publication affichée, et tri du fil. Décalé d'une
-- milliseconde par rang pour que le fil garde le tour de rôle.
create function public.publier_vague() returns integer
language sql
security definer
set search_path = ''
as $$
  with rangs as (
    select d.id, d.created_at as insere_le, d.publication_prevue,
           row_number() over (
             partition by d.enseigne_id
             order by 1 - d.prix_promo / nullif(d.prix_normal, 0) desc nulls last, d.public_id
           ) as rang,
           d.enseigne_id
      from public.deals d
     where d.statut = 'programme'
       and d.supprime_le is null
       and d.publication_prevue <= now()
       and (d.date_fin is null or d.date_fin >= public.jour_maroc())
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

revoke all on function public.publier_vague() from public, anon, authenticated, service_role;

-- Planificateur en UTC, qui est l'heure marocaine (GMT permanent).
select cron.schedule('fws-publier-vague-08', '0 8 * * *', $$select public.publier_vague()$$);
select cron.schedule('fws-publier-vague-12', '0 12 * * *', $$select public.publier_vague()$$);
select cron.schedule('fws-publier-vague-17', '0 17 * * *', $$select public.publier_vague()$$);
select cron.schedule('fws-publier-vague-21', '0 21 * * *', $$select public.publier_vague()$$);
