-- Anonymisation de la copie de production (REC-1). Exécuté par fws-recette-charger après la restauration,
-- en superutilisateur, dans une transaction : tout ou rien.
begin;

-- Tables de comptes et d'administration, journaux : vidées
truncate table public.admins, public.journal_audit, public.rate_limits, public.declenchements restart identity;

-- Pseudos : membre-<n> ; couleur d'avatar conservée
update public.users u
   set pseudo = 'membre-' || n.rang
  from (select id, row_number() over (order by created_at, id) as rang from public.users) n
 where u.id = n.id;

-- Adresses e-mail éventuellement présentes dans un texte libre de membre : neutralisées
update public.commentaires
   set contenu = regexp_replace(contenu, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', 'membre@recette.invalid', 'g')
 where contenu ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}';

-- Tâches pg_cron de la recette : désactivées (aucune n'est restaurée ; ceci couvre toute tâche ajoutée à la main)
update cron.job set active = false;

commit;
