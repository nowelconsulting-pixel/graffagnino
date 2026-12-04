-- GRAFFAGNINO · Prospection — 010 : tout utilisateur actif peut écarter ou réintégrer une zone de la carte.
-- Les zones écartées sont rangées dans parametres (clé « zones_ecartees »), jusqu'ici modifiable par les seuls administrateurs.
-- Cette règle ouvre cette seule clé aux utilisateurs actifs ; les autres réglages restent réservés aux administrateurs.
-- Sans perte. Peut être relancé sans risque. À exécuter dans Supabase : SQL Editor → New query → coller → Run.
begin;

drop policy if exists parametres_zones_ecartees on public.parametres;
create policy parametres_zones_ecartees on public.parametres for all to authenticated
  using (cle = 'zones_ecartees' and public.is_active())
  with check (cle = 'zones_ecartees' and public.is_active());

insert into public.parametres (cle, valeur) values ('schema_version', '10'::jsonb)
  on conflict (cle) do update set valeur = excluded.valeur, updated_at = now();

commit;
