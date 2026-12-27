-- 0006 (serveur) — Purge quotidienne des limites de débit (lot CLICS-1).
--
-- rate_limits garde des adresses IP et des empreintes d'adresses e-mail : une ligne ne sert plus à rien quand sa fenêtre est finie.
-- La plus longue fenêtre dure 24 heures (e-mails par jour, packages/auth/src/local/limites.ts) ; connexion et double
-- authentification : 15 minutes. Une ligne ouverte depuis plus de 24 heures repartirait de zéro au compte suivant : la supprimer
-- ne change aucune limite. Le premier passage efface aussi l'ancien stock.
-- L'appelant reçoit un nombre, jamais le contenu. Droits : ops/vps/etc/base-droits.sql. Port 5432, jamais 6543.

create function public.purger_rate_limits() returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare n bigint;
begin
  delete from public.rate_limits where fenetre_debut < now() - interval '24 hours';
  get diagnostics n = row_count;
  return n;
end
$$;

revoke execute on function public.purger_rate_limits() from public, anon, authenticated, service_role;
