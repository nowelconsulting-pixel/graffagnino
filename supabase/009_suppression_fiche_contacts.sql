-- GRAFFAGNINO · Prospection — 009 : une fiche qui a des contacts peut de nouveau être supprimée.
-- Cause : en supprimant la fiche, ses contacts partent en cascade et le journal tentait d'enregistrer
-- « contact supprimé » rattaché à une fiche qui n'existe déjà plus, ce que la base refusait.
-- Correctif : quand la fiche elle-même disparaît, la suppression de ses contacts n'est pas journalisée.
-- Sans perte. Peut être relancé sans risque. À exécuter dans Supabase : SQL Editor → New query → coller → Run.
begin;

create or replace function public.contact_v2_journal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare nom_fiche text;
begin
  select nom into nom_fiche from public.prospects where id = coalesce(new.prospect_id, old.prospect_id);
  if tg_op = 'INSERT' then
    perform public.journal(new.prospect_id, nom_fiche, 'contact_ajout', null, to_jsonb(new) - 'created_by' - 'created_at' - 'updated_at');
  elsif tg_op = 'UPDATE' then
    new.updated_at = now();
    if (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
      perform public.journal(new.prospect_id, nom_fiche, 'contact_modif', to_jsonb(old) - 'created_by' - 'created_at' - 'updated_at', to_jsonb(new) - 'created_by' - 'created_at' - 'updated_at');
    end if;
    return new;
  else
    -- Fiche en cours de suppression : rien à rattacher, on ne journalise pas.
    if not found then return old; end if;
    perform public.journal(old.prospect_id, nom_fiche, 'contact_suppr', to_jsonb(old) - 'created_by' - 'created_at' - 'updated_at', null);
    return old;
  end if;
  return new;
end $$;

insert into public.parametres (cle, valeur) values ('schema_version', '9'::jsonb)
on conflict (cle) do update set valeur = '9'::jsonb, updated_at = now();

commit;

select valeur as schema_version from public.parametres where cle = 'schema_version';
