-- GRAFFAGNINO · Prospection — 013 : listes et catégories de la liste de prospection.
-- 1. Chaque ligne appartient à une liste (« Liste principale » par défaut) : un import peut compléter une liste ou en créer une nouvelle.
-- 2. Les catégories (Mairie, Développement économique, Réseaux multisites…) sont une table partagée : on en ajoute depuis l'application.
-- Sans perte. Peut être relancé sans risque. À exécuter dans Supabase : SQL Editor → New query → coller → Run.
begin;

alter table public.prospection add column if not exists liste text not null default 'Liste principale';

create table if not exists public.prospection_categories (
  id         uuid primary key default gen_random_uuid(),
  nom        text not null unique check (btrim(nom) <> ''),
  couleur    text not null default '',
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.prospection_categories enable row level security;
drop policy if exists prospection_categories_tout on public.prospection_categories;
create policy prospection_categories_tout on public.prospection_categories for all to authenticated
  using (public.is_active()) with check (public.is_active());
revoke all on public.prospection_categories from anon;
grant select, insert, update, delete on public.prospection_categories to authenticated;

-- Catégories de départ, puis celles déjà utilisées dans la liste.
insert into public.prospection_categories (nom) values
  ('Mairies'), ('Développement économique'), ('Réseaux multisites'), ('Foncières'), ('Grande distribution'), ('Gares / transports')
  on conflict (nom) do nothing;
insert into public.prospection_categories (nom)
  select distinct btrim(categorie) from public.prospection where btrim(categorie) <> ''
  on conflict (nom) do nothing;

insert into public.parametres (cle, valeur) values ('schema_version', '13'::jsonb)
  on conflict (cle) do update set valeur = excluded.valeur, updated_at = now();

commit;
