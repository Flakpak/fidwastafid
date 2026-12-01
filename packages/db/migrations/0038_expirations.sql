-- 0038 — Motif d'expiration et vérifications de liens (lot SEO-2f, 01/12/2026,
-- CONTRAT-V1 §3, trente et unième amendement).
--
-- deals.motif_expiration : aucune colonne équivalente n'existait (motif_rejet
-- est réservé au rejet admin). N'a de sens que pour statut = 'expire' ; NULL
-- pour les expirations antérieures, dont le motif n'a pas été enregistré, et
-- remis à NULL à la réactivation d'une fiche.
--   disparu_enseigne     lien produit en 404/410 ou redirigé hors produit (SEO-2f)
--   rupture              produit en rupture chez l'enseigne (SEO-2f)
--   promo_terminee       prix changé, sans prix barré ou hors 20-80 % (SEO-2f)
--   non_revu_7j          source sans extraction fiable, non revu depuis 7 jours (SEO-2f)
--   non_revu_21j         réponses non concluantes depuis 21 jours (SEO-2f)
--   date_fin_depassee    expirer-publies
--   prix_hors_criteres   fiche-produit (remise hors 20-80 %)
--   brouillon_ancien     expirer-auto-draft
--
-- verifications_liens : une ligne par lien vérifié, jamais exposée (RLS, aucune policy).
--
-- Transaction : assurée par le runner (packages/db/src/migrate.ts).

alter table public.deals
  add column if not exists motif_expiration text
  constraint deals_motif_expiration_check check (
    motif_expiration in (
      'disparu_enseigne', 'rupture', 'promo_terminee', 'non_revu_7j', 'non_revu_21j',
      'date_fin_depassee', 'prix_hors_criteres', 'brouillon_ancien'
    )
  );

create table public.verifications_liens (
  id bigserial primary key,
  deal_id bigint not null references public.deals (id) on delete cascade,
  url text not null,
  code_http integer,
  url_finale text,
  decision text not null check (
    decision in (
      'disparu_enseigne', 'rupture', 'promo_terminee', 'non_revu_7j', 'non_revu_21j',
      'prix_mis_a_jour', 'conserve', 'inconclusif', 'bloque_garde_fou'
    )
  ),
  erreur text,
  ancien_prix numeric,
  nouveau_prix numeric,
  ancien_prix_normal numeric,
  nouveau_prix_normal numeric,
  ancien_vu_le timestamptz,
  verifie_le timestamptz not null default now()
);

create index verifications_liens_deal_idx on public.verifications_liens (deal_id, verifie_le desc);

alter table public.verifications_liens enable row level security;
revoke all on table public.verifications_liens from public, anon, authenticated;
revoke all on sequence public.verifications_liens_id_seq from public, anon, authenticated;
