-- GRAFFAGNINO · Prospection — 011 : liste de prospection (tableau d'appels, comme le fichier Excel « Plan de prospection »).
-- Une ligne = un prospect à appeler (réseau de stations, mairie, foncière…) ; une ligne intéressante devient une fiche CRM
-- (prospect_id). Partagée par toute l'équipe : tout utilisateur actif lit, ajoute, modifie et supprime.
-- Sans perte. Peut être relancé sans risque. À exécuter dans Supabase : SQL Editor → New query → coller → Run.
begin;

create table if not exists public.prospection (
  id              uuid primary key default gen_random_uuid(),
  categorie       text not null default '',
  prospect        text not null default '',
  telephone       text not null default '',
  email           text not null default '',
  type_acteur     text not null default '',
  secteur         text not null default '',
  statut          text not null default 'a_appeler'
                  check (statut in ('a_appeler','appele','a_relancer','opportunite','non_interesse','injoignable')),
  interlocuteur   text not null default '',
  dernier_contact date,
  notes           text not null default '',
  prospect_id     uuid references public.prospects(id) on delete set null,
  created_by      uuid references public.profiles(id) default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create or replace function public.prospection_maj() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists prospection_maj on public.prospection;
create trigger prospection_maj before update on public.prospection for each row execute function public.prospection_maj();

alter table public.prospection enable row level security;
drop policy if exists prospection_tout on public.prospection;
create policy prospection_tout on public.prospection for all to authenticated
  using (public.is_active()) with check (public.is_active());
revoke all on public.prospection from anon;
grant select, insert, update, delete on public.prospection to authenticated;

insert into public.parametres (cle, valeur) values ('schema_version', '11'::jsonb)
  on conflict (cle) do update set valeur = excluded.valeur, updated_at = now();

commit;
