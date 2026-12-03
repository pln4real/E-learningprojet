-- =====================================================================
-- 27 : Fin de la triche sur les scores (les quiz sont corrigés par le serveur)
-- Supabase -> SQL Editor -> New query -> coller -> Run
-- À lancer APRÈS 01 à 26, et AVANT de fusionner le code « anti-triche ».
-- Relançable sans risque. N'enlève rien : l'ancien site continue de marcher.
-- Le script 28 (à lancer APRÈS la fusion) fermera ensuite les anciennes portes.
--
-- Avant : le téléphone calculait le score et l'envoyait tel quel -> on pouvait envoyer 10/10
-- sans jouer, et gagner des points, des badges et des places au classement.
-- Après : chaque réponse est vérifiée et enregistrée par le serveur ; le score est calculé
-- par le serveur à partir des réponses enregistrées. Un score fait hors connexion est gardé
-- pour la progression de l'élève, mais ne rapporte ni points ni badge.
-- =====================================================================

-- 1. Les résultats faits hors connexion sont marqués (pas de points, pas de badge)
alter table quiz_resultats add column if not exists hors_ligne boolean not null default false;

-- 2. Une partie de quiz en cours : les réponses données, une seule par question
create table if not exists quiz_tentatives (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  quiz_id uuid not null references quiz(id) on delete cascade,
  reponses jsonb not null default '{}'::jsonb,   -- { "id de la question": choix }
  commence_le timestamptz not null default now(),
  fini boolean not null default false
);
create index if not exists quiz_tentatives_user_idx on quiz_tentatives (user_id, commence_le desc);
alter table quiz_tentatives enable row level security;
revoke all on quiz_tentatives from anon, authenticated;   -- uniquement par les fonctions ci-dessous

-- 3. Le quiz est-il lisible par la personne connectée ? (mêmes règles que la page du chapitre)
create or replace function quiz_lisible(p_quiz uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (
    select 1 from quiz q
    where q.id = p_quiz and q.statut = 'publie'
      and (q.acces = 'gratuit' or peut_lire_niveau(niveau_du_chapitre(q.chapitre_id)))
  );
$$;
revoke all on function quiz_lisible(uuid) from public, anon, authenticated;

-- 4. Commencer une partie (élève connecté)
create or replace function quiz_commencer(p_quiz uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v_id uuid; n int;
begin
  if uid is null then raise exception 'non_connecte'; end if;
  if not quiz_lisible(p_quiz) then raise exception 'quiz_indisponible'; end if;
  select count(*) into n from quiz_tentatives where user_id = uid and commence_le > now() - interval '1 hour';
  if n >= 60 then raise exception 'trop_de_parties'; end if;
  insert into quiz_tentatives (user_id, quiz_id) values (uid, p_quiz) returning id into v_id;
  return v_id;
end $$;

-- 5. Vérifier une réponse : renvoie la correction de CETTE question seulement.
--    Avec une partie en cours, la réponse est enregistrée (la première seulement compte).
create or replace function quiz_verifier(p_question uuid, p_choix int, p_tentative uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare qq quiz_questions%rowtype; t quiz_tentatives%rowtype;
begin
  select * into qq from quiz_questions where id = p_question;
  if not found or not quiz_lisible(qq.quiz_id) then raise exception 'question_indisponible'; end if;
  if p_tentative is not null then
    select * into t from quiz_tentatives where id = p_tentative and user_id = auth.uid() for update;
    if found and not t.fini and t.quiz_id = qq.quiz_id and not (t.reponses ? p_question::text) then
      update quiz_tentatives set reponses = reponses || jsonb_build_object(p_question::text, p_choix) where id = t.id;
    end if;
  end if;
  return jsonb_build_object('correct', p_choix = qq.bonne_reponse, 'bonne', qq.bonne_reponse, 'explication', qq.explication);
end $$;

-- 6. Terminer la partie : le SERVEUR calcule le score et l'enregistre (points et badges ensuite)
create or replace function quiz_terminer(p_tentative uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t quiz_tentatives%rowtype; v_score int; v_total int;
begin
  select * into t from quiz_tentatives where id = p_tentative and user_id = auth.uid() for update;
  if not found then raise exception 'partie_introuvable'; end if;
  if t.fini then raise exception 'partie_terminee'; end if;
  select count(*), count(*) filter (where (t.reponses ->> qq.id::text)::int = qq.bonne_reponse)
    into v_total, v_score
    from quiz_questions qq where qq.quiz_id = t.quiz_id;
  if v_total = 0 then raise exception 'quiz_vide'; end if;
  update quiz_tentatives set fini = true where id = t.id;
  insert into quiz_resultats (user_id, quiz_id, score, total) values (t.user_id, t.quiz_id, v_score, v_total);
  return jsonb_build_object('score', v_score, 'total', v_total);
end $$;

-- 7. Quiz téléchargés pour réviser sans connexion : questions AVEC les réponses (il faut corriger
--    sans réseau), seulement pour un quiz que l'élève a le droit de lire.
create or replace function quiz_questions_hors_ligne(p_quiz uuid)
returns table (id uuid, quiz_id uuid, ordre int, enonce text, options jsonb, bonne_reponse int, explication text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  if not quiz_lisible(p_quiz) then raise exception 'quiz_indisponible'; end if;
  return query select qq.id, qq.quiz_id, qq.ordre, qq.enonce, qq.options, qq.bonne_reponse, qq.explication
    from quiz_questions qq where qq.quiz_id = p_quiz order by qq.ordre;
end $$;

-- 8. Score fait hors connexion, envoyé au retour du réseau : gardé pour la progression,
--    marqué « hors ligne » (pas de points ni de badge, puisque le serveur n'a pas vu les réponses)
create or replace function quiz_resultat_hors_ligne(p_quiz uuid, p_score int) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v_total int;
begin
  if uid is null then raise exception 'non_connecte'; end if;
  if not quiz_lisible(p_quiz) then raise exception 'quiz_indisponible'; end if;
  select count(*) into v_total from quiz_questions where quiz_id = p_quiz;
  if v_total = 0 then return; end if;
  insert into quiz_resultats (user_id, quiz_id, score, total, hors_ligne)
  values (uid, p_quiz, least(greatest(coalesce(p_score, 0), 0), v_total), v_total, true);
end $$;

-- 9. Questions pour l'admin (avec les réponses), pour modifier un quiz
create or replace function admin_quiz_questions(p_quiz uuid)
returns table (id uuid, ordre int, enonce text, options jsonb, bonne_reponse int, explication text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'reserve_aux_admins'; end if;
  return query select qq.id, qq.ordre, qq.enonce, qq.options, qq.bonne_reponse, qq.explication
    from quiz_questions qq where qq.quiz_id = p_quiz order by qq.ordre;
end $$;

revoke all on function quiz_commencer(uuid), quiz_verifier(uuid, int, uuid), quiz_terminer(uuid),
  quiz_questions_hors_ligne(uuid), quiz_resultat_hors_ligne(uuid, int), admin_quiz_questions(uuid) from public, anon;
grant execute on function quiz_verifier(uuid, int, uuid) to anon, authenticated;  -- un visiteur peut aussi jouer (sans score)
grant execute on function quiz_commencer(uuid), quiz_terminer(uuid), quiz_questions_hors_ligne(uuid),
  quiz_resultat_hors_ligne(uuid, int), admin_quiz_questions(uuid) to authenticated;

-- 10. Points de quiz : jamais pour un score fait hors connexion
create or replace function trg_points_quiz() returns trigger
language plpgsql security definer set search_path = public as $$
declare deja int; pts int;
begin
  if new.hors_ligne then return new; end if;
  select count(*) into deja from quiz_resultats
   where user_id = new.user_id and quiz_id = new.quiz_id and fait_le::date = current_date and id <> new.id and not hors_ligne;
  if deja < 2 and new.total > 0 then
    pts := 3 + new.score * 2 + case when new.score * 100 >= 80 * new.total then 5 else 0 end;
    perform ajouter_points(new.user_id, pts, 1);
  end if;
  return new;
end $$;
revoke execute on function trg_points_quiz() from public, anon, authenticated;

-- 11. Points de lecture : UNE seule fois par contenu (avant, décocher puis recocher redonnait 5 points)
create table if not exists points_ressources (
  user_id uuid not null references auth.users(id) on delete cascade,
  ressource_id uuid not null references ressources(id) on delete cascade,
  primary key (user_id, ressource_id)
);
alter table points_ressources enable row level security;
revoke all on points_ressources from anon, authenticated;
-- Ce qui a déjà été lu a déjà rapporté ses points
insert into points_ressources (user_id, ressource_id)
select user_id, ressource_id from progression_utilisateur where vu on conflict do nothing;

create or replace function trg_points_ressource() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.vu and (tg_op = 'INSERT' or not coalesce(old.vu, false))
     and exists (select 1 from ressources r where r.id = new.ressource_id and r.statut = 'publie') then
    insert into points_ressources (user_id, ressource_id) values (new.user_id, new.ressource_id) on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then perform ajouter_points(new.user_id, 5, 0); end if;
  end if;
  return new;
end $$;
revoke execute on function trg_points_ressource() from public, anon, authenticated;

-- 12. Badge « génie » : seulement les quiz corrigés par le serveur
create or replace function badges_progres(p_uid uuid)
returns table (cle text, progres int, cible int)
language sql stable security definer set search_path = public as $$
  select 'regulier', serie_jours(p_uid), 5
  union all select 'genie', (select count(*)::int from quiz_resultats where user_id = p_uid and not hors_ligne and total > 0 and score * 100 >= 70 * total), 10
  union all select 'travailleur', (select count(*)::int from progression_utilisateur where user_id = p_uid and vu), 20
  union all select 'champion', (select count(*)::int from defi_manches a join defi_manches b on b.defi_id = a.defi_id and b.user_id <> a.user_id
                                where a.user_id = p_uid and a.score > b.score), 5
  union all select 'esprit_equipe', (select count(*)::int from objectif_membres m join objectifs o on o.id = m.objectif_id
                                     where m.user_id = p_uid and m.statut = 'membre' and objectif_total(o.id) >= o.cible), 1
  union all select 'perseverant', (select count(*)::int from activite_jour where user_id = p_uid and points > 0), 30
$$;
revoke all on function badges_progres(uuid) from public, anon, authenticated;

-- 13. Défis : un quiz réservé aux abonnés n'est jouable que si l'abonnement couvre SA classe
--     (avant : un abonnement à n'importe quelle classe suffisait)
create or replace function defi_creer(p_ami uuid, p_quiz uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); q quiz; id uuid; n int;
begin
  if uid is null then raise exception 'non_connecte'; end if;
  if not sont_amis(uid, p_ami) then raise exception 'pas_ami'; end if;
  select * into q from quiz where quiz.id = p_quiz and statut = 'publie';
  if not found or not quiz_lisible(p_quiz) then raise exception 'quiz_indisponible'; end if;
  if not exists (select 1 from quiz_questions where quiz_id = p_quiz) then raise exception 'quiz_indisponible'; end if;
  select count(*) into n from defis where createur = uid and expire_le > now() and statut = 'en_cours';
  if n >= 10 then raise exception 'trop_de_defis'; end if;
  insert into defis (quiz_id, createur, adversaire) values (p_quiz, uid, p_ami) returning defis.id into id;
  return id;
end $$;

create or replace function defi_questions(p_defi uuid)
returns table (ordre int, enonce text, options jsonb)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); d defis;
begin
  select * into d from defis where id = p_defi and uid in (createur, adversaire);
  if not found then raise exception 'defi_introuvable'; end if;
  if d.statut = 'refuse' or d.expire_le < now() then raise exception 'defi_termine'; end if;
  if exists (select 1 from defi_manches where defi_id = p_defi and user_id = uid) then raise exception 'deja_joue'; end if;
  if not quiz_lisible(d.quiz_id) then raise exception 'quiz_reserve'; end if;
  return query select qq.ordre, qq.enonce, qq.options from quiz_questions qq where qq.quiz_id = d.quiz_id order by qq.ordre;
end $$;

revoke all on function defi_creer(uuid, uuid), defi_questions(uuid) from public, anon;
grant execute on function defi_creer(uuid, uuid), defi_questions(uuid) to authenticated;

-- Contrôle : doit afficher 6 fonctions
select count(*) as fonctions_quiz from pg_proc
where proname in ('quiz_commencer', 'quiz_verifier', 'quiz_terminer', 'quiz_questions_hors_ligne', 'quiz_resultat_hors_ligne', 'admin_quiz_questions');
