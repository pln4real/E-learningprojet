-- Tests des scripts 27 et 28 (quiz corrigés par le serveur). Base de TEST uniquement
-- (montée avec les scripts 01 à 26), à lancer depuis la racine du dépôt :
--   psql -f reussirbac-sn-starter/supabase/tests/anti-triche-test.sql
-- Tout se passe dans une transaction annulée à la fin.
\set ON_ERROR_STOP on
\set QUIET on
begin;
create or replace function pg_temp.ok(l text, c boolean) returns void language plpgsql as $$ begin if c is not true then raise exception 'ECHEC : %', l; end if; raise notice 'OK  %', l; end $$;
create or replace function pg_temp.erreur(l text, q text, attendu text) returns void language plpgsql as $$
begin begin execute q; exception when others then if sqlerrm like '%'||attendu||'%' then raise notice 'OK  %', l; return; end if; raise exception 'ECHEC : % (%)', l, sqlerrm; end; raise exception 'ECHEC : % (aucune erreur)', l; end $$;
-- Droits par défaut de Supabase (tout est ouvert, puis les scripts referment)
grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
\i reussirbac-sn-starter/supabase/22-securite.sql
\i reussirbac-sn-starter/supabase/27-quiz-corriges-par-le-serveur.sql
\i reussirbac-sn-starter/supabase/28-verrouiller-quiz.sql
delete from auth.users;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000a','a@t'),('00000000-0000-0000-0000-00000000000b','b@t');
update periode_gratuite set fin = now() - interval '1 minute';
-- un quiz gratuit de 3 questions (bonnes réponses : 1, 0, 2) et un quiz payant
insert into quiz(id, chapitre_id, titre, acces, statut)
select '50000000-0000-0000-0000-000000000001', c.id, 'Quiz libre', 'gratuit', 'publie' from chapitres c order by c.id limit 1;
insert into quiz(id, chapitre_id, titre, acces, statut)
select '50000000-0000-0000-0000-000000000002', c.id, 'Quiz payant', 'abonne', 'publie' from chapitres c order by c.id limit 1;
insert into quiz_questions(id, quiz_id, ordre, enonce, options, bonne_reponse, explication) values
 ('60000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',0,'Q1','["a","b","c"]',1,'parce que'),
 ('60000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000001',1,'Q2','["a","b","c"]',0,null),
 ('60000000-0000-0000-0000-000000000003','50000000-0000-0000-0000-000000000001',2,'Q3','["a","b","c"]',2,null),
 ('60000000-0000-0000-0000-000000000004','50000000-0000-0000-0000-000000000002',0,'P1','["a","b"]',0,null);
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000a';
-- les tricheurs
select pg_temp.erreur('impossible de lire toutes les bonnes réponses', $$select bonne_reponse from quiz_questions$$, 'permission denied');
select pg_temp.ok('l''énoncé et les choix restent lisibles', (select count(*) from (select id, enonce, options from quiz_questions) x) = 3);
select pg_temp.erreur('impossible d''envoyer un faux score', $$insert into quiz_resultats(user_id, quiz_id, score, total) values ('00000000-0000-0000-0000-00000000000a','50000000-0000-0000-0000-000000000001',3,3)$$, 'permission denied');
select pg_temp.erreur('quiz payant : pas de correction sans abonnement', $$select quiz_verifier('60000000-0000-0000-0000-000000000004', 0)$$, 'question_indisponible');
select pg_temp.erreur('quiz payant : pas de partie sans abonnement', $$select quiz_commencer('50000000-0000-0000-0000-000000000002')$$, 'quiz_indisponible');
-- une vraie partie : 2 bonnes réponses sur 3, et la 2e réponse à une question ne compte pas
create temp table t as select quiz_commencer('50000000-0000-0000-0000-000000000001') as id;
select pg_temp.ok('correction : bonne réponse', (quiz_verifier('60000000-0000-0000-0000-000000000001', 1, (select id from t)) ->> 'correct')::boolean);
select pg_temp.ok('correction : explication fournie', (quiz_verifier('60000000-0000-0000-0000-000000000001', 1, null) ->> 'explication') = 'parce que');
select pg_temp.ok('correction : mauvaise réponse', not (quiz_verifier('60000000-0000-0000-0000-000000000002', 2, (select id from t)) ->> 'correct')::boolean);
select quiz_verifier('60000000-0000-0000-0000-000000000002', 0, (select id from t)); -- 2e essai : ignoré
select quiz_verifier('60000000-0000-0000-0000-000000000003', 2, (select id from t));
select pg_temp.ok('score calculé par le serveur : 2/3', (quiz_terminer((select id from t)) ->> 'score')::int = 2);
select pg_temp.erreur('une partie ne se termine qu''une fois', $$select quiz_terminer((select id from t))$$, 'partie_terminee');
select pg_temp.ok('le résultat est enregistré', (select count(*) from quiz_resultats where score = 2 and total = 3 and not hors_ligne) = 1);
reset role;
select pg_temp.ok('points gagnés pour le quiz', (select points from activite_jour where user_id = '00000000-0000-0000-0000-00000000000a') = 3 + 2*2);
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.erreur('impossible de terminer la partie d''un autre', $$select quiz_terminer((select id from t))$$, 'partie_introuvable');
-- hors connexion : enregistré, sans points
select quiz_resultat_hors_ligne('50000000-0000-0000-0000-000000000001', 99);
select pg_temp.ok('hors ligne : score borné au nombre de questions', (select score from quiz_resultats where hors_ligne) = 3);
reset role;
select pg_temp.ok('hors ligne : aucun point', not exists (select 1 from activite_jour where user_id = '00000000-0000-0000-0000-00000000000b'));
set role authenticated;
select pg_temp.ok('téléchargement hors ligne : réponses fournies pour un quiz lisible', (select count(*) from quiz_questions_hors_ligne('50000000-0000-0000-0000-000000000001') where bonne_reponse is not null) = 3);
select pg_temp.erreur('téléchargement hors ligne : refusé pour un quiz payant', $$select * from quiz_questions_hors_ligne('50000000-0000-0000-0000-000000000002')$$, 'quiz_indisponible');
select pg_temp.erreur('questions admin : réservé aux admins', $$select * from admin_quiz_questions('50000000-0000-0000-0000-000000000001')$$, 'reserve_aux_admins');
-- points de lecture : une seule fois par contenu
reset role;
insert into ressources(id, chapitre_id, type, titre, source, statut, acces) select '70000000-0000-0000-0000-000000000001', c.id, 'cours', 'C', 'pdf', 'publie', 'gratuit' from chapitres c order by c.id limit 1;
set role authenticated;
insert into progression_utilisateur(user_id, ressource_id) values ('00000000-0000-0000-0000-00000000000b','70000000-0000-0000-0000-000000000001');
delete from progression_utilisateur where user_id = '00000000-0000-0000-0000-00000000000b';
insert into progression_utilisateur(user_id, ressource_id) values ('00000000-0000-0000-0000-00000000000b','70000000-0000-0000-0000-000000000001');
reset role;
select pg_temp.ok('cocher / décocher / recocher : 5 points seulement', (select points from activite_jour where user_id = '00000000-0000-0000-0000-00000000000b') = 5);
set role anon;
select pg_temp.ok('visiteur : peut jouer (correction)', (quiz_verifier('60000000-0000-0000-0000-000000000001', 1) ->> 'correct')::boolean);
select pg_temp.erreur('visiteur : pas de partie enregistrée', $$select quiz_commencer('50000000-0000-0000-0000-000000000001')$$, 'permission denied');
reset role;
rollback;
\echo TOUS LES TESTS 27-28 PASSENT
