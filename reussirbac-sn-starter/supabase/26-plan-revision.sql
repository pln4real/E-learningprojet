-- =====================================================================
-- 26 : Plan de révision personnalisé (page /plan)
-- Supabase -> SQL Editor -> New query -> coller -> Run
-- À lancer APRÈS 01 à 25, et AVANT de fusionner le code du plan. Relançable sans risque.
-- Ne modifie et ne supprime aucune donnée existante.
--
-- L'élève choisit sa classe, la date de son examen, ses jours de travail, son temps par jour
-- et ses matières prioritaires. Le programme de chaque jour est calculé par le site à partir de
-- ce qu'il a déjà fait (cours ouverts, quiz, atelier). Le programme du jour est gardé ici pour
-- rester le même toute la journée, sur le téléphone comme sur l'ordinateur.
-- =====================================================================

-- 1. Date officielle de l'examen de chaque classe (proposée à l'élève, qui peut la changer)
alter table niveaux add column if not exists date_examen date;

-- 2. Les réglages de l'élève (une ligne par élève)
create table if not exists plan_revision (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  niveau_id uuid not null references niveaux(id) on delete cascade,
  date_examen date not null,
  jours smallint[] not null default '{1,2,3,4,5,6}',   -- 0 = dimanche ... 6 = samedi
  minutes int not null default 60,
  prioritaires uuid[] not null default '{}',             -- matières à renforcer
  jour_du_programme date,                                -- jour pour lequel « programme » a été calculé
  programme jsonb,                                       -- le programme de ce jour
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  check (minutes between 15 and 480),
  check (cardinality(jours) between 1 and 7 and jours <@ '{0,1,2,3,4,5,6}'::smallint[]),
  check (cardinality(prioritaires) <= 20),
  check (programme is null or (jsonb_typeof(programme) = 'array' and jsonb_array_length(programme) <= 20))
);

alter table plan_revision enable row level security;
revoke all on plan_revision from anon;
grant select, insert, update, delete on plan_revision to authenticated;

drop policy if exists "Mon plan" on plan_revision;
create policy "Mon plan" on plan_revision for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- La date de mise à jour vient du serveur, jamais du navigateur
create or replace function trg_plan_maj() returns trigger
language plpgsql set search_path = public as $$
begin
  new.maj_le := now();
  return new;
end $$;
revoke execute on function trg_plan_maj() from public, anon, authenticated;
drop trigger if exists plan_maj on plan_revision;
create trigger plan_maj before insert or update on plan_revision for each row execute function trg_plan_maj();

-- 3. Contenus réservés aux abonnés d'une classe, en une seule fois (titre et type, JAMAIS de lien),
--    pour que le plan montre aussi ce qu'un abonnement débloque
create or replace function plan_verrouilles(p_niveau uuid)
returns table (genre text, id uuid, chapitre_id uuid, type text, titre text, duree_min int)
language sql stable security definer set search_path = public as $$
  select 'ressource', r.id, r.chapitre_id, r.type, r.titre, r.duree_min
  from ressources r join chapitres c on c.id = r.chapitre_id join matieres m on m.id = c.matiere_id
  where m.niveau_id = p_niveau and r.statut = 'publie' and r.acces <> 'gratuit' and not peut_lire_niveau(p_niveau)
  union all
  select 'quiz', q.id, q.chapitre_id, 'quiz', q.titre, null
  from quiz q join chapitres c on c.id = q.chapitre_id join matieres m on m.id = c.matiere_id
  where m.niveau_id = p_niveau and q.statut = 'publie' and q.acces <> 'gratuit' and not peut_lire_niveau(p_niveau);
$$;
revoke all on function plan_verrouilles(uuid) from public, anon;
grant execute on function plan_verrouilles(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- POUR PROPOSER LA DATE OFFICIELLE DU BAC À TOUS LES ÉLÈVES D'UNE CLASSE :
--   update niveaux set date_examen = '2027-07-01' where nom in ('Terminale S2', 'Terminale L2');
-- (l'élève peut toujours mettre une autre date dans son plan)
-- ---------------------------------------------------------------------

-- Contrôle : doit afficher la table plan_revision et la colonne date_examen
select 'plan_revision' as element, count(*)::text as valeur from plan_revision
union all
select 'niveaux.date_examen', count(*)::text from information_schema.columns
 where table_name = 'niveaux' and column_name = 'date_examen';
