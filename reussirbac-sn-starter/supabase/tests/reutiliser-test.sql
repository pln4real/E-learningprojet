-- Tests du script 25. Base de TEST uniquement (une base montée avec les scripts 01 à 24).
-- À lancer depuis le dossier du dépôt : psql -f reussirbac-sn-starter/supabase/tests/reutiliser-test.sql
-- Tout se passe dans une transaction annulée à la fin : la base de test n'est pas modifiée.
\set ON_ERROR_STOP on
create or replace function pg_temp.ok(l text, c boolean) returns void language plpgsql as $$ begin if c is not true then raise exception 'ECHEC : %', l; end if; raise notice 'OK  %', l; end $$;
begin;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000a','s2@t'),('00000000-0000-0000-0000-00000000000b','l2@t');
-- contenus L2
with ch as (select c.id, m.nom m, c.nom from chapitres c join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale L2')
insert into ressources(chapitre_id,type,titre,source,url_fichier,url_video,statut,acces,sommaire,cree_le)
select id,'cours','Cours '||m,'pdf','https://x/storage/v1/object/public/ressources/'||m||'.pdf',null,'publie','abonne','[{"titre":"A","page":1}]'::jsonb,now()-interval '2 day' from ch where nom in ('Introduction générale') or (m='Histoire' and nom like '1.%') or (m='Français' and nom like 'Cours de Terminales - Le surréalisme')
union all select id,'annale','Annale '||m,'pdf','https://x/storage/v1/object/public/ressources/ann-'||m||'.pdf',null,'publie','gratuit',null::jsonb,now()-interval '1 day' from ch where m='Histoire' and nom like '1.%'
union all select id,'cours','Vidéo '||m,'video',null,'https://www.youtube.com/watch?v=abcdefgh','brouillon','gratuit',null::jsonb,now() from ch where m='Géographie' and nom like 'Leçon 1 %';
insert into exercices(ressource_id,numero,segments) select id, g, '[{"d":"s","p":1,"y0":0,"y1":1}]' from ressources, generate_series(1,3) g where titre='Annale Histoire';
insert into quiz(chapitre_id,titre,acces,statut) select chapitre_id,'Quiz guerre froide','abonne','publie' from ressources where titre='Cours Histoire';
insert into quiz_questions(quiz_id,ordre,enonce,options,bonne_reponse) select id,g,'Q'||g,'["a","b"]',1 from quiz, generate_series(1,4) g;
-- doublon déjà présent en S2 (même PDF ajouté à la main) : ne doit pas être recopié
insert into ressources(chapitre_id,type,titre,source,url_fichier,statut,acces)
select c.id,'cours','Mon cours','pdf','https://x/storage/v1/object/public/ressources/Histoire.pdf','publie','abonne'
from chapitres c join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale S2' and m.nom='Histoire' and c.nom like '1.%';
insert into storage.objects(bucket_id,name) values ('ressources','Philosophie.pdf'),('ressources','ann-Histoire.pdf');
create temp table avant_l2 as select r.* from ressources r join chapitres c on c.id=r.chapitre_id join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale L2';
\i reussirbac-sn-starter/supabase/25-reutiliser-matieres-L2-dans-S2.sql
create temp table s2 as select r.*, m.nom m, c.nom cnom from ressources r join chapitres c on c.id=r.chapitre_id join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale S2' and m.nom in ('Philosophie','Français','Histoire','Géographie');
select pg_temp.ok('Philosophie créée en S2 avec tous ses chapitres', (select count(*) from chapitres c join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale S2' and m.nom='Philosophie') = 59);
select pg_temp.ok('Français S2 (vide) reçoit ses 26 chapitres', (select count(*) from chapitres c join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale S2' and m.nom='Français') = 26);
select pg_temp.ok('Histoire S2 : pas de chapitre en double', (select count(*) from chapitres c join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale S2' and m.nom='Histoire') = 12);
select pg_temp.ok('doublon Histoire non recopié, annale copiée', (select count(*) from s2 where m='Histoire') = 2);
select pg_temp.ok('5 contenus en S2 (4 copiés + 1 existant)', (select count(*) from s2) = 5);
select pg_temp.ok('même PDF, réglages gardés', exists (select 1 from s2 where m='Philosophie' and url_fichier like '%/Philosophie.pdf' and acces='abonne' and statut='publie' and sommaire is not null));
select pg_temp.ok('brouillon reste brouillon', (select statut from s2 where m='Géographie') = 'brouillon');
select pg_temp.ok('découpe copiée (3 exercices)', (select count(*) from exercices e join s2 on s2.id=e.ressource_id) = 3);
select pg_temp.ok('quiz + 4 questions copiés', (select count(*) from quiz_questions qq join quiz q on q.id=qq.quiz_id join chapitres c on c.id=q.chapitre_id join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale S2') = 4);
select pg_temp.ok('L2 inchangée', (select count(*) from avant_l2) = (select count(*) from ressources r join chapitres c on c.id=r.chapitre_id join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale L2'));
-- relance : rien de nouveau
select pg_temp.ok('relance : 0 partout', (select sum(chapitres_crees+contenus_copies+exercices_copies+quiz_copies+questions_copiees) from copier_contenus_classe('Terminale L2','Terminale S2',array['Philosophie','Français','Histoire','Géographie'])) = 0);
-- accès : un abonné S2 lit le cours de philo et son PDF, un élève sans abonnement non
insert into abonnements(user_id,plan_nom,niveaux_ids,debut,fin,origine) select '00000000-0000-0000-0000-00000000000a','Essentiel',array[id],now()-interval '1 day',now()+interval '20 day','admin' from niveaux where nom='Terminale S2';
update periode_gratuite set fin = now() - interval '1 minute';
grant usage on schema storage, public to authenticated; grant select on storage.objects to authenticated; grant select on all tables in schema public to authenticated; grant execute on function peut_lire_niveau(uuid), niveau_du_chapitre(uuid), is_admin(), palier_manuel(), a_abonnement_actif(uuid), acces_libre() to authenticated;
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.ok('abonné S2 lit le cours de philo copié', (select count(*) from ressources r join chapitres c on c.id=r.chapitre_id join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale S2' and m.nom='Philosophie') = 1);
select pg_temp.ok('abonné S2 ouvre le PDF de philo', (select count(*) from storage.objects where name='Philosophie.pdf') = 1);
select pg_temp.ok('abonné S2 lit le quiz copié', (select count(*) from quiz_questions) = 4);
set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.ok('sans abonnement : cours payant caché', (select count(*) from ressources where titre='Cours Philosophie') = 0);
select pg_temp.ok('sans abonnement : PDF payant refusé, gratuit ouvert', (select count(*) from storage.objects) = 1);
select pg_temp.ok('élève ne peut pas lancer la copie', not has_function_privilege('copier_contenus_classe(text,text,text[])','execute'));
reset role;
\echo TOUS LES TESTS 25 PASSENT
rollback;
