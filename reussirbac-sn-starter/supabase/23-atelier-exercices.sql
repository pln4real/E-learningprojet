-- =====================================================================
-- 23 : Atelier par exercice (découpage d'un PDF en exercices, par zones)
-- À lancer APRÈS 21 et 22. Relançable sans risque. Ne supprime aucune donnée.
-- =====================================================================

-- 1. Les traits de coupe posés par l'admin sur un PDF (pour pouvoir les rouvrir et les corriger)
alter table ressources add column if not exists decoupe jsonb;

-- 2. Un exercice = des zones (segments) du PDF, et des zones de sa correction
--    segments : [{ "d": "s"|"c", "p": numéro de page, "y0": 0..1, "y1": 0..1 }]
--    d = "s" : PDF du sujet, "c" : PDF du corrigé (ou le même PDF s'il n'y en a qu'un)
create table if not exists exercices (
  id uuid primary key default gen_random_uuid(),
  ressource_id uuid not null references ressources(id) on delete cascade,
  numero int not null check (numero between 1 and 200),
  titre text,
  segments jsonb not null,
  segments_corrige jsonb,
  duree_min int check (duree_min is null or duree_min between 5 and 360),
  bareme int check (bareme is null or bareme between 1 and 40),
  difficulte int check (difficulte is null or difficulte between 1 and 3),
  cree_le timestamptz not null default now(),
  unique (ressource_id, numero),
  check (jsonb_typeof(segments) = 'array' and jsonb_array_length(segments) between 1 and 40),
  check (segments_corrige is null or (jsonb_typeof(segments_corrige) = 'array' and jsonb_array_length(segments_corrige) between 1 and 40))
);
create index if not exists exercices_ressource_idx on exercices (ressource_id);
alter table exercices enable row level security;

-- Lecture : exactement les mêmes droits que la ressource d'origine (gratuit / abonné / publié)
drop policy if exists "Lecture exercices selon accès" on exercices;
create policy "Lecture exercices selon accès" on exercices for select to authenticated
  using (exists (select 1 from ressources r where r.id = exercices.ressource_id));
drop policy if exists "Admins gèrent les exercices" on exercices;
create policy "Admins gèrent les exercices" on exercices for all to authenticated
  using (is_admin()) with check (is_admin());
revoke all on exercices from anon;
grant select, insert, update, delete on exercices to authenticated;

-- 3. Suivi de l'élève : une évaluation / un favori peut viser un exercice
alter table atelier_evaluations add column if not exists exercice_id uuid references exercices(id) on delete cascade;
alter table atelier_favoris add column if not exists exercice_id uuid references exercices(id) on delete cascade;

alter table atelier_evaluations drop constraint if exists atelier_evaluations_pkey;
alter table atelier_favoris drop constraint if exists atelier_favoris_pkey;
alter table atelier_evaluations alter column ressource_id drop not null;
alter table atelier_favoris alter column ressource_id drop not null;

alter table atelier_evaluations drop constraint if exists atelier_evaluations_cible_check;
alter table atelier_evaluations add constraint atelier_evaluations_cible_check check ((ressource_id is null) <> (exercice_id is null));
alter table atelier_favoris drop constraint if exists atelier_favoris_cible_check;
alter table atelier_favoris add constraint atelier_favoris_cible_check check ((ressource_id is null) <> (exercice_id is null));

alter table atelier_evaluations drop constraint if exists atelier_evaluations_user_res_key;
alter table atelier_evaluations add constraint atelier_evaluations_user_res_key unique (user_id, ressource_id);
alter table atelier_evaluations drop constraint if exists atelier_evaluations_user_ex_key;
alter table atelier_evaluations add constraint atelier_evaluations_user_ex_key unique (user_id, exercice_id);
alter table atelier_favoris drop constraint if exists atelier_favoris_user_res_key;
alter table atelier_favoris add constraint atelier_favoris_user_res_key unique (user_id, ressource_id);
alter table atelier_favoris drop constraint if exists atelier_favoris_user_ex_key;
alter table atelier_favoris add constraint atelier_favoris_user_ex_key unique (user_id, exercice_id);

-- 4. Sujets réservés aux abonnés : un PDF découpé compte pour ses exercices
create or replace function atelier_verrouilles(p_chapitres uuid[], p_types text[])
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(greatest(1, (select count(*) from exercices e where e.ressource_id = r.id))), 0)::int
  from ressources r
  where r.chapitre_id = any (p_chapitres)
    and r.type = any (p_types)
    and r.statut = 'publie'
    and r.url_fichier is not null
    and r.acces <> 'gratuit'
    and not peut_lire_niveau(niveau_du_chapitre(r.chapitre_id));
$$;
revoke all on function atelier_verrouilles(uuid[], text[]) from public, anon;
grant execute on function atelier_verrouilles(uuid[], text[]) to authenticated;
