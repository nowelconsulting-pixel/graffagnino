-- GRAFFAGNINO · Prospection — 011 : section B2B restaurateurs (vente de pizzas en marque blanche).
-- Deux tables séparées du pipeline des emplacements : b2b_comptes (un restaurant) et b2b_echanges (son historique).
-- Rien n'est modifié dans prospects, exchanges ou contacts.
-- Sans perte. Peut être relancé sans risque. À exécuter dans Supabase : SQL Editor → New query → coller → Run.
begin;

create table if not exists public.b2b_comptes (
  id                      uuid primary key default gen_random_uuid(),
  nom                     text not null,
  type_etablissement      text not null default 'restaurant' check (type_etablissement in
                            ('pizzeria','restaurant','brasserie','snack','hotel','traiteur','collective','autre')),
  adresse                 text not null default '',
  commune                 text not null default '',
  contact_nom             text not null default '',
  contact_fonction        text not null default '',
  telephone               text not null default '',
  email                   text not null default '',
  statut                  text not null default 'interesse' check (statut in
                            ('interesse','degustation_a_prevoir','degustation_faite','proposition','negociation','commande_test','client','perdu')),
  motif_perte             text check (motif_perte in ('prix','qualite','volume','logistique','fournisseur','sans_reponse','autre')),
  motif_perte_precision   text not null default '',
  produits                text not null default '',
  volume_semaine          integer check (volume_semaine >= 0),
  prix_unitaire_ht        numeric(10,2) check (prix_unitaire_ht >= 0),
  conditions              text not null default '',
  logistique              text check (logistique in ('livraison','retrait_labo','a_definir')),
  frequence_livraison     text not null default '',
  date_degustation        date,
  date_premiere_commande  date,
  responsable_id          uuid references public.profiles(id),
  prochaine_action        text not null default '',
  date_relance            date,
  notes                   text not null default '',
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint b2b_perte_motif check (statut <> 'perdu' or motif_perte is not null)
);

create table if not exists public.b2b_echanges (
  id           uuid primary key default gen_random_uuid(),
  compte_id    uuid not null references public.b2b_comptes(id) on delete cascade,
  date         date not null default current_date,
  type         text not null check (type in ('appel','email','rdv','visite','note','proposition','sms')),
  commentaire  text not null,
  auteur_id    uuid references public.profiles(id),
  created_at   timestamptz not null default now()
);
create index if not exists b2b_echanges_compte on public.b2b_echanges (compte_id);

-- updated_at : à chaque modification du compte et à chaque échange ajouté.
create or replace function public.b2b_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'b2b_comptes' then new.updated_at = now(); return new; end if;
  update public.b2b_comptes set updated_at = now() where id = new.compte_id; return new;
end $$;
drop trigger if exists b2b_comptes_touch on public.b2b_comptes;
create trigger b2b_comptes_touch before update on public.b2b_comptes for each row execute function public.b2b_touch();
drop trigger if exists b2b_echanges_touch on public.b2b_echanges;
create trigger b2b_echanges_touch after insert on public.b2b_echanges for each row execute function public.b2b_touch();

-- Un non-administrateur ne peut attribuer un compte qu'à lui-même (même règle que les fiches).
create or replace function public.b2b_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.responsable_id = auth.uid();
  elsif new.responsable_id is distinct from old.responsable_id and new.responsable_id is distinct from auth.uid() then
    raise exception 'Seul un administrateur peut attribuer une fiche à quelqu''un d''autre.';
  end if;
  return new;
end $$;
drop trigger if exists b2b_comptes_guard on public.b2b_comptes;
create trigger b2b_comptes_guard before insert or update on public.b2b_comptes for each row execute function public.b2b_guard();

-- Sécurité : calquée sur prospects et exchanges.
alter table public.b2b_comptes  enable row level security;
alter table public.b2b_echanges enable row level security;

drop policy if exists b2b_comptes_read on public.b2b_comptes;
create policy b2b_comptes_read on public.b2b_comptes for select to authenticated using (public.is_active());
drop policy if exists b2b_comptes_insert on public.b2b_comptes;
create policy b2b_comptes_insert on public.b2b_comptes for insert to authenticated with check (public.is_active());
drop policy if exists b2b_comptes_update on public.b2b_comptes;
create policy b2b_comptes_update on public.b2b_comptes for update to authenticated
  using      (public.is_admin() or (public.is_active() and (responsable_id is null or responsable_id = auth.uid())))
  with check (public.is_admin() or (public.is_active() and (responsable_id is null or responsable_id = auth.uid())));
drop policy if exists b2b_comptes_delete on public.b2b_comptes;
create policy b2b_comptes_delete on public.b2b_comptes for delete to authenticated using (public.is_admin());

drop policy if exists b2b_echanges_read on public.b2b_echanges;
create policy b2b_echanges_read on public.b2b_echanges for select to authenticated using (public.is_active());
drop policy if exists b2b_echanges_insert on public.b2b_echanges;
create policy b2b_echanges_insert on public.b2b_echanges for insert to authenticated with check (
  public.is_admin() or (public.is_active() and auteur_id = auth.uid() and exists (
    select 1 from public.b2b_comptes c where c.id = compte_id and (c.responsable_id is null or c.responsable_id = auth.uid()))));
drop policy if exists b2b_echanges_delete on public.b2b_echanges;
create policy b2b_echanges_delete on public.b2b_echanges for delete to authenticated using (
  public.is_admin() or (public.is_active() and auteur_id = auth.uid()));

revoke all on public.b2b_comptes, public.b2b_echanges from anon;
grant select, insert, update, delete on public.b2b_comptes, public.b2b_echanges to authenticated;

insert into public.parametres (cle, valeur) values ('schema_version', '11'::jsonb)
  on conflict (cle) do update set valeur = excluded.valeur, updated_at = now();

commit;
