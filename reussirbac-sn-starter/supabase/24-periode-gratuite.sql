-- =====================================================================
-- 24 : Période d'accès gratuit à tout (jusqu'à une date, puis retour automatique)
-- À lancer APRÈS 10 et 23. Relançable sans risque. Ne supprime aucune donnée.
--
-- Pendant la période, tout élève CONNECTÉ (compte gratuit) lit tout le contenu.
-- Les réglages d'accès de chaque contenu (gratuit / abonné) ne sont PAS modifiés :
-- à la date de fin, tout redevient réservé aux abonnés automatiquement, sans rien refaire.
-- =====================================================================

create table if not exists periode_gratuite (
  id int primary key default 1 check (id = 1),   -- une seule ligne
  fin timestamptz not null
);
alter table periode_gratuite enable row level security;
drop policy if exists "Lecture periode gratuite" on periode_gratuite;
create policy "Lecture periode gratuite" on periode_gratuite for select to authenticated using (true);
drop policy if exists "Admins gerent la periode gratuite" on periode_gratuite;
create policy "Admins gerent la periode gratuite" on periode_gratuite for all to authenticated
  using (is_admin()) with check (is_admin());
revoke all on periode_gratuite from anon;
grant select, insert, update, delete on periode_gratuite to authenticated;

-- Par défaut : 30 jours à partir d'aujourd'hui (modifiable plus bas)
insert into periode_gratuite (id, fin) values (1, now() + interval '30 days') on conflict (id) do nothing;

-- Vrai tant que la période n'est pas finie ET que la personne est connectée
create or replace function acces_libre() returns boolean
language sql security definer stable set search_path = public as $$
  select auth.uid() is not null
     and exists (select 1 from periode_gratuite p where p.fin > now());
$$;
revoke all on function acces_libre() from public, anon;
grant execute on function acces_libre() to authenticated;

-- Palier affiché : pendant la période, un compte connecté est traité comme abonné
create or replace function mon_palier() returns text
language sql security definer stable set search_path = public as $$
  select case
    when palier_manuel() <> 'gratuit' then palier_manuel()
    when acces_libre() then 'abonne'
    when a_abonnement_actif(null) then 'abonne'
    else 'gratuit'
  end;
$$;

create or replace function peut_lire_niveau(p_niveau uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select palier_manuel() in ('abonne','premium') or acces_libre() or a_abonnement_actif(p_niveau);
$$;

grant execute on function mon_palier(), peut_lire_niveau(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- POUR CHANGER LA DATE DE FIN (à lancer quand tu veux) :
--   update periode_gratuite set fin = '2026-12-31 23:59:00+00' where id = 1;
-- POUR ARRÊTER TOUT DE SUITE LA PÉRIODE GRATUITE :
--   update periode_gratuite set fin = now() where id = 1;
-- POUR VOIR OÙ ON EN EST :
--   select fin, fin > now() as en_cours from periode_gratuite;
-- ---------------------------------------------------------------------
