-- Tests du script 26 (plan de révision). Base de TEST uniquement (montée avec les scripts 01 à 26).
-- Tout se passe dans une transaction annulée à la fin.
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.ok(l text, c boolean) returns void language plpgsql as $$ begin if c is not true then raise exception 'ECHEC : %', l; end if; raise notice 'OK  %', l; end $$;
create or replace function pg_temp.erreur(l text, q text, attendu text) returns void language plpgsql as $$
begin begin execute q; exception when others then if sqlerrm like '%'||attendu||'%' then raise notice 'OK  %', l; return; end if; raise exception 'ECHEC : % (%)', l, sqlerrm; end; raise exception 'ECHEC : % (aucune erreur)', l; end $$;
delete from auth.users;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000a','a@t'),('00000000-0000-0000-0000-00000000000b','b@t');
insert into ressources(chapitre_id,type,titre,source,url_fichier,statut,acces)
select c.id,'cours','Payant','pdf','https://x/ressources/p.pdf','publie','abonne' from chapitres c join matieres m on m.id=c.matiere_id join niveaux n on n.id=m.niveau_id where n.nom='Terminale S2' and m.nom='Mathématiques' and c.ordre=1;
update periode_gratuite set fin = now() - interval '1 minute';
grant usage on schema public to authenticated; grant select on all tables in schema public to authenticated;
grant execute on function peut_lire_niveau(uuid), niveau_du_chapitre(uuid), is_admin(), palier_manuel(), a_abonnement_actif(uuid), acces_libre() to authenticated;
set role authenticated;
set app.uid = '00000000-0000-0000-0000-00000000000a';
insert into plan_revision(niveau_id, date_examen, jours, minutes) select id, '2027-07-01', '{1,3,5}', 60 from niveaux where nom='Terminale S2';
select pg_temp.ok('élève crée son plan (user_id automatique)', (select user_id from plan_revision) = '00000000-0000-0000-0000-00000000000a');
update plan_revision set programme = '[{"cle":"r:x"}]', jour_du_programme = current_date;
select pg_temp.ok('élève enregistre son programme du jour', (select jsonb_array_length(programme) from plan_revision) = 1);
select pg_temp.erreur('jour invalide refusé', $$update plan_revision set jours = '{9}'$$, 'check');
select pg_temp.erreur('temps invalide refusé', $$update plan_revision set minutes = 5000$$, 'check');
select pg_temp.erreur('plan pour un autre élève refusé', $$insert into plan_revision(user_id, niveau_id, date_examen) select '00000000-0000-0000-0000-00000000000b', id, '2027-07-01' from niveaux limit 1$$, 'row-level security');
select pg_temp.ok('non abonné : contenu réservé listé, sans lien', (select count(*) from plan_verrouilles((select id from niveaux where nom='Terminale S2')) where titre='Payant') = 2);
set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.ok('un autre élève ne voit pas ce plan', (select count(*) from plan_revision) = 0);
update plan_revision set minutes = 30;
reset role;
select pg_temp.ok('ni modifié par un autre', (select minutes from plan_revision) = 60);
set role anon;
select pg_temp.erreur('visiteur : pas d''accès', $$select * from plan_revision$$, 'permission denied');
reset role;
rollback;
\echo TOUS LES TESTS 26 PASSENT
