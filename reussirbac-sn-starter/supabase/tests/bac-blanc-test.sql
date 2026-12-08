-- Tests du script 29 (Bac blanc national + lycées). Base de TEST uniquement
-- (montée avec les scripts 01 à 28), à lancer depuis la racine du dépôt :
--   psql -f reussirbac-sn-starter/supabase/tests/bac-blanc-test.sql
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
\i reussirbac-sn-starter/supabase/29-bac-blanc.sql
grant usage on schema storage to authenticated;
grant select on storage.objects to authenticated;
alter table storage.objects enable row level security;

delete from auth.users;
insert into auth.users(id,email) values
  ('00000000-0000-0000-0000-00000000000a','a@t'), ('00000000-0000-0000-0000-00000000000b','b@t'),
  ('00000000-0000-0000-0000-00000000000c','c@t'), ('00000000-0000-0000-0000-00000000000d','d@t');
insert into profils(id, nom_complet) values
  ('00000000-0000-0000-0000-00000000000a','Awa Diop'), ('00000000-0000-0000-0000-00000000000b','Bineta Fall'),
  ('00000000-0000-0000-0000-00000000000c','Cheikh Ndiaye'), ('00000000-0000-0000-0000-00000000000d','Admin')
on conflict (id) do update set nom_complet = excluded.nom_complet;
insert into admins(user_id) values ('00000000-0000-0000-0000-00000000000d');
update periode_gratuite set fin = now() - interval '1 minute';
insert into lycees(id, nom, ville, cle) values
  ('10000000-0000-0000-0000-000000000001', 'Lycée Blaise Diagne', 'Dakar', ''),
  ('10000000-0000-0000-0000-000000000002', 'Lycée Limamoulaye', 'Guédiawaye', '');
-- Bac blanc S2, publié mais encore verrouillé (déblocage dans 10 jours)
insert into bac_blancs(id, niveau_id, titre, resume, debloque_le, ouvre_le, ferme_le, statut)
select '20000000-0000-0000-0000-000000000001', id, 'Bac blanc d''avril', 'Un vrai sujet, chronométré.',
       now() + interval '10 days', now() + interval '11 days', now() + interval '11 days 12 hours', 'publie'
from niveaux where nom = 'Terminale S2';
insert into bac_blanc_epreuves(id, bac_blanc_id, matiere, duree_min, coefficient, ordre, sujet_pdf) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Mathématiques', 60, 2, 1, 'bac-blanc/maths.pdf'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'Philosophie', 30, 1, 2, null);
-- bonnes réponses : 1, 0, 2 (la 3e vaut 2 points)
insert into bac_blanc_questions(id, epreuve_id, ordre, enonce, options, bonne_reponse, points) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 1, 'Q1', '["a","b","c"]', 1, 1),
  ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 2, 'Q2', '["a","b"]', 0, 1),
  ('40000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000001', 3, 'Q3', '["a","b","c","d"]', 2, 2),
  ('40000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000002', 1, 'P1', '["a","b"]', 0, 1);
insert into storage.objects(bucket_id, name) values ('ressources', 'bac-blanc/maths.pdf');
\set S2 '(select id from niveaux where nom = ''Terminale S2'')'

-- ---------------- Verrouillé ----------------
set role anon;
select pg_temp.ok('visiteur : voit le résumé et la date', (bac_blanc_accueil(:S2) ->> 'etat') = 'verrouille'
  and (bac_blanc_accueil(:S2) ->> 'resume') <> '');
select pg_temp.ok('verrouillé : matières visibles, sans identifiant',
  jsonb_array_length(bac_blanc_accueil(:S2) -> 'epreuves') = 2 and (bac_blanc_accueil(:S2) -> 'epreuves' -> 0 ->> 'id') is null);
select pg_temp.erreur('visiteur : ne peut pas composer', $q$select bac_blanc_commencer('30000000-0000-0000-0000-000000000001')$q$, 'permission denied');
select pg_temp.erreur('visiteur : ne lit pas les questions', 'select count(*) from bac_blanc_questions', 'permission denied');
reset role;
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.erreur('verrouillé : impossible de commencer', $q$select bac_blanc_commencer('30000000-0000-0000-0000-000000000001')$q$, 'bac_blanc_ferme');
reset role;

-- ---------------- Ouvert ----------------
update bac_blancs set debloque_le = now() - interval '2 hours', ouvre_le = now() - interval '1 hour', ferme_le = now() + interval '5 hours';
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.ok('ouvert : état', (bac_blanc_accueil(:S2) ->> 'etat') = 'ouvert');
select pg_temp.erreur('sans lycée : refusé', $q$select bac_blanc_commencer('30000000-0000-0000-0000-000000000001')$q$, 'lycee_requis');
select choisir_lycee('10000000-0000-0000-0000-000000000001');
select pg_temp.ok('lycée choisi visible', (bac_blanc_accueil(:S2) -> 'lycee' ->> 'nom') = 'Lycée Blaise Diagne');
create temp table c_a as select bac_blanc_commencer('30000000-0000-0000-0000-000000000001') as j;
select pg_temp.ok('commencer : 3 questions', jsonb_array_length((select j from c_a) -> 'questions') = 3);
select pg_temp.ok('commencer : aucune bonne réponse envoyée', (select j::text from c_a) not like '%bonne%');
select pg_temp.ok('chrono : 60 min', ((select j from c_a) ->> 'doit_finir_le')::timestamptz between now() + interval '59 minutes' and now() + interval '61 minutes');
select pg_temp.ok('questions : lecture directe vide', (select count(*) from bac_blanc_questions) = 0);
select pg_temp.erreur('copie : écriture directe interdite', $q$update bac_blanc_copies set note = 20$q$, 'permission denied');
select bac_blanc_repondre(((select j from c_a) ->> 'copie')::uuid, '40000000-0000-0000-0000-000000000001', 1);
select bac_blanc_repondre(((select j from c_a) ->> 'copie')::uuid, '40000000-0000-0000-0000-000000000002', 0);
select bac_blanc_repondre(((select j from c_a) ->> 'copie')::uuid, '40000000-0000-0000-0000-000000000003', 0);
select bac_blanc_repondre(((select j from c_a) ->> 'copie')::uuid, '40000000-0000-0000-0000-000000000003', 2);
select pg_temp.erreur('question d''une autre épreuve refusée',
  format($q$select bac_blanc_repondre(%L, '40000000-0000-0000-0000-000000000004', 0)$q$, (select j from c_a) ->> 'copie'), 'question_inconnue');
select pg_temp.ok('reprise après rechargement : réponses gardées',
  (bac_blanc_commencer('30000000-0000-0000-0000-000000000001') -> 'reponses' ->> '40000000-0000-0000-0000-000000000003') = '2');
select bac_blanc_rendre(((select j from c_a) ->> 'copie')::uuid);
select pg_temp.ok('rendue : note cachée avant la fermeture',
  (bac_blanc_accueil(:S2) -> 'epreuves' -> 0 -> 'copie' ->> 'rendue') = 'true'
  and (bac_blanc_accueil(:S2) -> 'epreuves' -> 0 -> 'copie' ->> 'note') is null);
select pg_temp.erreur('une seule composition', $q$select bac_blanc_commencer('30000000-0000-0000-0000-000000000001')$q$, 'deja_compose');
select pg_temp.erreur('réponse après avoir rendu',
  format($q$select bac_blanc_repondre(%L, '40000000-0000-0000-0000-000000000001', 0)$q$, (select j from c_a) ->> 'copie'), 'temps_ecoule');
select pg_temp.erreur('classement : pas avant la fermeture', $q$select * from bac_blanc_classement('20000000-0000-0000-0000-000000000001')$q$, 'resultats_pas_encore');
select pg_temp.erreur('correction : pas avant la fermeture', $q$select bac_blanc_correction('30000000-0000-0000-0000-000000000001')$q$, 'resultats_pas_encore');
select pg_temp.ok('PDF : chemin caché avant la fermeture', bac_blanc_documents('30000000-0000-0000-0000-000000000001') is null);
select pg_temp.ok('PDF : fichier illisible avant la fermeture', (select count(*) from storage.objects where name = 'bac-blanc/maths.pdf') = 0);
reset role;

-- Élève B : propose un lycée déjà présent (écrit autrement) -> rattaché au même
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.ok('proposition = lycée existant', proposer_lycee('lycee  limamoulaye', 'Guediawaye') = '10000000-0000-0000-0000-000000000002');
create temp table c_b as select bac_blanc_commencer('30000000-0000-0000-0000-000000000001') as j;
select bac_blanc_repondre(((select j from c_b) ->> 'copie')::uuid, '40000000-0000-0000-0000-000000000001', 1);
select pg_temp.erreur('copie d''un autre élève refusée',
  format($q$select bac_blanc_repondre(%L, '40000000-0000-0000-0000-000000000001', 0)$q$, (select j from c_a) ->> 'copie'), 'copie_inconnue');
reset role;
update bac_blanc_copies set doit_finir_le = now() - interval '1 minute' where user_id = '00000000-0000-0000-0000-00000000000b';
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.erreur('chrono fini : réponse refusée',
  format($q$select bac_blanc_repondre(%L, '40000000-0000-0000-0000-000000000002', 0)$q$, (select j from c_b) ->> 'copie'), 'temps_ecoule');
reset role;

-- Élève C : propose un nouveau lycée (visible par lui, pas par les autres)
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000c';
create temp table l_c as select proposer_lycee('Lycée de Ndoffane', 'Kaolack') as id;
select pg_temp.ok('nouveau lycée : en attente', (select statut from lycees_liste() where id = (select id from l_c)) = 'propose');
set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.ok('proposition invisible pour les autres', not exists (select 1 from lycees_liste() where id = (select id from l_c)));
select pg_temp.erreur('choisir le lycée proposé par un autre', format('select choisir_lycee(%L)', (select id from l_c)), 'lycee_inconnu');
select pg_temp.erreur('fusion réservée à l''admin', format($q$select admin_lycee_fusionner(%L, '10000000-0000-0000-0000-000000000001')$q$, (select id from l_c)), 'reserve_admin');
set app.uid = '00000000-0000-0000-0000-00000000000d';
select admin_lycee_fusionner((select id from l_c), '10000000-0000-0000-0000-000000000001');
reset role;
select pg_temp.ok('fusion : l''élève suit le lycée', (select lycee_id from profils where id = '00000000-0000-0000-0000-00000000000c') = '10000000-0000-0000-0000-000000000001');

-- ---------------- Fermé : résultats ----------------
update bac_blancs set ferme_le = now() - interval '1 minute', ouvre_le = now() - interval '6 hours', debloque_le = now() - interval '7 hours';
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.ok('fermé : ma note (20/20)', (bac_blanc_accueil(:S2) -> 'epreuves' -> 0 -> 'copie' ->> 'note')::numeric = 20);
create temp table cl as select * from bac_blanc_classement('20000000-0000-0000-0000-000000000001');
select pg_temp.ok('classement : 2 élèves', (select count(*) from cl) = 2);
select pg_temp.ok('A premier, moyenne 13,33 (absent en philo = 0)', (select rang = 1 and moyenne = 13.33 and moi from cl where pseudo like 'Awa%'));
select pg_temp.ok('B ramassé automatiquement : 5/20 -> 3,33', (select rang = 2 and moyenne = 3.33 from cl where lycee = 'Lycée Limamoulaye'));
select pg_temp.ok('classement du lycée de B : 1 élève', (select count(*) from bac_blanc_classement('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002')) = 1);
select pg_temp.ok('correction : ma réponse et la bonne',
  (bac_blanc_correction('30000000-0000-0000-0000-000000000001') -> 'questions' -> 2 ->> 'mon_choix') = '2'
  and (bac_blanc_correction('30000000-0000-0000-0000-000000000001') -> 'questions' -> 2 ->> 'bonne') = '2');
select pg_temp.ok('PDF : chemin donné après la fermeture', (bac_blanc_documents('30000000-0000-0000-0000-000000000001') ->> 'sujet') = 'bac-blanc/maths.pdf');
select pg_temp.ok('PDF : fichier lisible après la fermeture', (select count(*) from storage.objects where name = 'bac-blanc/maths.pdf') = 1);
select pg_temp.erreur('fermé : plus de composition', $q$select bac_blanc_commencer('30000000-0000-0000-0000-000000000002')$q$, 'bac_blanc_ferme');
reset role;

-- ---------------- Réservé aux abonnés ----------------
update bac_blancs set acces = 'abonnes', ferme_le = now() + interval '1 hour';
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.erreur('abonnés seulement : compte gratuit refusé', $q$select bac_blanc_commencer('30000000-0000-0000-0000-000000000002')$q$, 'reserve_abonnes');
reset role;
update bac_blancs set statut = 'brouillon';
set role anon;
select pg_temp.ok('brouillon : invisible', bac_blanc_accueil(:S2) is null);
reset role;
rollback;
\echo TOUS LES TESTS 29 PASSENT
