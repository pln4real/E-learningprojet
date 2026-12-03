-- Tests du script 23. Base de TEST uniquement (voir atelier-test.sql pour le montage).
\set ON_ERROR_STOP on
\set QUIET on
truncate atelier_evaluations, atelier_favoris, exercices, ressources, chapitres, matieres, niveaux, abonnes, admins, auth.users cascade;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000a','a@t'),('00000000-0000-0000-0000-00000000000b','b@t'),('00000000-0000-0000-0000-0000000000ad','ad@t');
insert into admins(user_id) values ('00000000-0000-0000-0000-0000000000ad');
insert into niveaux(id,nom) values ('10000000-0000-0000-0000-000000000001','TS2');
insert into matieres(id,niveau_id,nom) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Physique');
insert into chapitres(id,matiere_id,nom) values ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Champ');
insert into ressources(id,chapitre_id,type,titre,acces,url_fichier) values
 ('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','exercice','Gratuit','gratuit','http://x/ressources/a.pdf'),
 ('40000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001','exercice','Payant','abonne','http://x/ressources/b.pdf');
insert into abonnes values ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001');
grant usage on schema public, auth to authenticated;
grant all on all tables in schema public to authenticated;
revoke truncate, trigger, references on all tables in schema public from authenticated;
grant execute on all functions in schema public to authenticated;
create or replace function pg_temp.ok(l text, c boolean) returns void language plpgsql as $$ begin if c is not true then raise exception 'ECHEC : %', l; end if; raise notice 'OK  %', l; end $$;
create or replace function pg_temp.erreur(l text, q text, attendu text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm like '%'||attendu||'%' then raise notice 'OK  %', l; return; end if;
    raise exception 'ECHEC : % (erreur inattendue : %)', l, sqlerrm;
  end;
  raise exception 'ECHEC : % (aucune erreur)', l;
end $$;

-- admin : crée 3 exercices sur le PDF gratuit et 2 sur le PDF payant
set role authenticated;
set app.uid = '00000000-0000-0000-0000-0000000000ad';
insert into exercices(ressource_id,numero,segments,segments_corrige,difficulte) values
 ('40000000-0000-0000-0000-000000000001',1,'[{"d":"s","p":1,"y0":0.1,"y1":0.4}]','[{"d":"c","p":3,"y0":0,"y1":0.3}]',2),
 ('40000000-0000-0000-0000-000000000001',2,'[{"d":"s","p":1,"y0":0.4,"y1":0.7}]',null,null),
 ('40000000-0000-0000-0000-000000000001',3,'[{"d":"s","p":1,"y0":0.7,"y1":1}]',null,null),
 ('40000000-0000-0000-0000-000000000002',1,'[{"d":"s","p":1,"y0":0,"y1":0.5}]',null,null),
 ('40000000-0000-0000-0000-000000000002',2,'[{"d":"s","p":1,"y0":0.5,"y1":1}]',null,null);
select pg_temp.ok('admin a créé 5 exercices', (select count(*) = 5 from exercices));
select pg_temp.erreur('numéro en double refusé', $$insert into exercices(ressource_id,numero,segments) values ('40000000-0000-0000-0000-000000000001',1,'[{"d":"s","p":1,"y0":0,"y1":1}]')$$, 'exercices_ressource_id_numero_key');
select pg_temp.erreur('segments vides refusés', $$insert into exercices(ressource_id,numero,segments) values ('40000000-0000-0000-0000-000000000001',9,'[]')$$, 'check');
select pg_temp.erreur('difficulté invalide refusée', $$update exercices set difficulte = 7$$, 'difficulte');

-- non abonné : voit 3 exercices (gratuit), 2 sont réservés ; ne peut rien écrire
set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.ok('non abonné : voit seulement les exercices du PDF gratuit', (select count(*) = 3 from exercices));
select pg_temp.ok('non abonné : 2 exercices réservés', atelier_verrouilles(array['30000000-0000-0000-0000-000000000001']::uuid[], array['exercice']) = 2);
select pg_temp.erreur('élève ne peut pas créer d''exercice', $$insert into exercices(ressource_id,numero,segments) values ('40000000-0000-0000-0000-000000000001',8,'[{"d":"s","p":1,"y0":0,"y1":1}]')$$, 'row-level security');
update exercices set titre = 'pirate';
select pg_temp.ok('élève ne peut pas modifier', (select count(*) = 0 from exercices where titre = 'pirate'));
delete from exercices;
select pg_temp.ok('élève ne peut pas supprimer', (select count(*) = 3 from exercices));

-- suivi sur un exercice
insert into atelier_evaluations(user_id,exercice_id,etat,note,bareme) values ('00000000-0000-0000-0000-00000000000a',(select id from exercices where numero=1 and ressource_id='40000000-0000-0000-0000-000000000001'),'reussi',3,4);
insert into atelier_evaluations(user_id,exercice_id,etat) values ('00000000-0000-0000-0000-00000000000a',(select id from exercices where numero=1 and ressource_id='40000000-0000-0000-0000-000000000001'),'rate')
  on conflict (user_id, exercice_id) do update set etat = excluded.etat;
select pg_temp.ok('évaluation d''exercice mise à jour sans doublon', (select count(*) = 1 and min(etat) = 'rate' from atelier_evaluations));
insert into atelier_evaluations(user_id,ressource_id,etat) values ('00000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-000000000001','reussi');
select pg_temp.ok('évaluation d''un PDF entier toujours possible', (select count(*) = 2 from atelier_evaluations));
select pg_temp.erreur('cible obligatoire', $$insert into atelier_evaluations(user_id,etat) values ('00000000-0000-0000-0000-00000000000a','reussi')$$, 'cible_check');
insert into atelier_favoris(user_id,exercice_id) select '00000000-0000-0000-0000-00000000000a', id from exercices limit 1;
select pg_temp.ok('favori d''exercice', (select count(*) = 1 from atelier_favoris));

-- abonné : tout visible
set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.ok('abonné voit les 5 exercices', (select count(*) = 5 from exercices));
select pg_temp.ok('abonné : rien de réservé', atelier_verrouilles(array['30000000-0000-0000-0000-000000000001']::uuid[], array['exercice']) = 0);
select pg_temp.ok('isolation du suivi', (select count(*) = 0 from atelier_evaluations));
reset role;

set role anon;
select pg_temp.erreur('anonyme ne voit pas les exercices', $$select * from exercices$$, 'permission denied');
reset role;

-- suppression d'un PDF : ses exercices et leur suivi disparaissent
delete from ressources where id = '40000000-0000-0000-0000-000000000001';
select pg_temp.ok('cascade exercices + suivi', (select count(*) = 2 from exercices) and (select count(*) = 0 from atelier_evaluations));
\echo TOUS LES TESTS 23 PASSENT
