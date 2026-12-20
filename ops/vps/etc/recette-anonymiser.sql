-- Anonymisation de la copie de production (REC-1). Exécuté par fws-recette-charger après la restauration,
-- en superutilisateur, dans une transaction : tout ou rien.
begin;

-- Tables de comptes et d'administration, journaux : vidées
truncate table public.admins, public.journal_audit, public.rate_limits, public.declenchements restart identity;

-- API d'ingestion (DATA-3b) : jetons (empreintes), nonces et dépôts de la production ne passent jamais en recette
do $$
begin
  if to_regclass('public.ingestion_jetons') is not null then
    truncate table public.ingestion_nonces, public.ingestion_depots, public.ingestion_jetons restart identity;
  end if;
end $$;

-- Pseudos : membre-<n> ; couleur d'avatar conservée
update public.users u
   set pseudo = 'membre-' || n.rang
  from (select id, row_number() over (order by created_at, id) as rang from public.users) n
 where u.id = n.id;

-- Adresses e-mail éventuellement présentes dans un texte libre de membre : neutralisées
update public.commentaires
   set contenu = regexp_replace(contenu, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', 'membre@recette.invalid', 'g')
 where contenu ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}';

-- Comptes de l'authentification locale, présents après la restauration d'une sauvegarde du serveur (DATA-4r) :
-- adresses et noms neutralisés ; mots de passe, sessions, jetons et secrets TOTP supprimés
do $$
begin
  if to_regclass('auth_app."user"') is not null then
    update auth_app."user" u
       set email = 'membre-' || n.rang || '@recette.invalid', name = 'membre-' || n.rang, image = null
      from (select id, row_number() over (order by "createdAt", id) as rang from auth_app."user") n
     where u.id = n.id;
    delete from auth_app."session";
    delete from auth_app."account";
    delete from auth_app."verification";
  end if;
  if to_regclass('auth_app.admin_totp') is not null then
    delete from auth_app.admin_totp;
  end if;
end $$;

-- Tâches pg_cron de la recette : désactivées (aucune n'est restaurée ; ceci couvre toute tâche ajoutée à la main)
update cron.job set active = false;

commit;
