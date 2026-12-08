-- =====================================================================
-- 29 : Bac blanc national + lycées
-- Supabase -> SQL Editor -> New query -> coller -> Run
-- À lancer AVANT la fusion du code « bac-blanc ». Sans risque pour le site actuel
-- (il n'ajoute que des tables et des fonctions). Relançable.
-- Il faut que les scripts 27 et 28 soient déjà passés.
--
-- Fonctionnement :
--   * Un Bac blanc par classe : titre, petit résumé, date de déblocage (avant : l'élève
--     voit seulement le résumé et la date), puis un jour d'épreuves (ouvre_le -> ferme_le).
--   * Chaque épreuve (une matière) est un QCM chronométré : l'élève la compose une seule
--     fois, ses réponses sont gardées par le serveur, le chrono aussi. Les bonnes réponses
--     ne quittent jamais la base avant la fermeture.
--   * Après la fermeture : notes, classement national et par lycée, correction, et les PDF
--     (sujet et corrigé) pour s'entraîner.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Lycées (liste gérée par l'admin, l'élève peut proposer le sien)
-- ---------------------------------------------------------------------
create table if not exists lycees (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (length(trim(nom)) between 3 and 120),
  ville text not null default '' check (length(ville) <= 60),
  statut text not null default 'valide' check (statut in ('valide', 'propose')),
  propose_par uuid references auth.users(id) on delete set null,
  cle text not null,
  cree_le timestamptz not null default now()
);
create unique index if not exists lycees_cle on lycees (cle);
alter table lycees enable row level security;
drop policy if exists "Lire les lycees" on lycees;
create policy "Lire les lycees" on lycees for select
  using (statut = 'valide' or propose_par = auth.uid() or is_admin());
drop policy if exists "Admin gere les lycees" on lycees;
create policy "Admin gere les lycees" on lycees for all using (is_admin()) with check (is_admin());

-- Clé de comparaison : minuscules, sans accents, sans « lycée », espaces simplifiés
create or replace function lycee_cle(p_nom text, p_ville text) returns text
language sql immutable set search_path = public as $$
  select trim(regexp_replace(
    regexp_replace(
      translate(lower(coalesce(p_nom, '') || ' ' || coalesce(p_ville, '')),
        'àâäáãéèêëíìîïóòôöõúùûüçñ''’-', 'aaaaaeeeeiiiiooooouuuucn   '),
      '\m(lycee|lyc|le|la|de|du|des|d)\M', ' ', 'g'),
    '\s+', ' ', 'g'))
$$;

create or replace function trg_lycee_cle() returns trigger language plpgsql as $$
begin
  new.nom := left(regexp_replace(trim(new.nom), '\s+', ' ', 'g'), 120);
  new.ville := left(regexp_replace(trim(coalesce(new.ville, '')), '\s+', ' ', 'g'), 60);
  new.cle := lycee_cle(new.nom, new.ville);
  return new;
end $$;
drop trigger if exists lycee_cle on lycees;
create trigger lycee_cle before insert or update on lycees for each row execute function trg_lycee_cle();

alter table profils add column if not exists lycee_id uuid references lycees(id) on delete set null;

-- L'élève choisit un lycée de la liste (ou celui qu'il a proposé)
create or replace function choisir_lycee(p_lycee uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  if p_lycee is not null and not exists (
    select 1 from lycees where id = p_lycee and (statut = 'valide' or propose_par = auth.uid())
  ) then raise exception 'lycee_inconnu'; end if;
  update profils set lycee_id = p_lycee where id = auth.uid();
end $$;

-- L'élève propose son lycée s'il n'est pas dans la liste. S'il existe déjà, on le choisit.
create or replace function proposer_lycee(p_nom text, p_ville text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l lycees;
begin
  if uid is null then raise exception 'non_connecte'; end if;
  if length(trim(coalesce(p_nom, ''))) < 3 then raise exception 'nom_trop_court'; end if;
  select * into l from lycees where cle = lycee_cle(p_nom, p_ville);
  if found and (l.statut = 'valide' or l.propose_par = uid) then
    update profils set lycee_id = l.id where id = uid;
    return l.id;
  end if;
  if found then
    -- déjà proposé par un autre élève : on le rattache aussi (l'admin le validera)
    update profils set lycee_id = l.id where id = uid;
    return l.id;
  end if;
  if (select count(*) from lycees where propose_par = uid and statut = 'propose') >= 3 then
    raise exception 'trop_de_propositions';
  end if;
  insert into lycees (nom, ville, statut, propose_par, cle)
  values (p_nom, coalesce(p_ville, ''), 'propose', uid, '') returning * into l;
  update profils set lycee_id = l.id where id = uid;
  return l.id;
end $$;

-- Lycées visibles par l'élève (la liste validée + celui auquel il est rattaché)
create or replace function lycees_liste() returns table (id uuid, nom text, ville text, statut text)
language sql stable security definer set search_path = public as $$
  select l.id, l.nom, l.ville, l.statut from lycees l
  where l.statut = 'valide'
     or l.propose_par = auth.uid()
     or l.id = (select lycee_id from profils where id = auth.uid())
  order by l.nom, l.ville
$$;

-- Admin : fusionner une proposition dans un lycée existant (les élèves et copies suivent)
create or replace function admin_lycee_fusionner(p_source uuid, p_cible uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'reserve_admin'; end if;
  if p_source = p_cible then return; end if;
  update profils set lycee_id = p_cible where lycee_id = p_source;
  update bac_blanc_copies set lycee_id = p_cible where lycee_id = p_source;
  delete from lycees where id = p_source;
end $$;

-- ---------------------------------------------------------------------
-- 2. Bac blanc, épreuves, questions, copies
-- ---------------------------------------------------------------------
create table if not exists bac_blancs (
  id uuid primary key default gen_random_uuid(),
  niveau_id uuid not null references niveaux(id) on delete cascade,
  titre text not null default 'Bac blanc national',
  resume text not null default '',
  debloque_le timestamptz not null,
  ouvre_le timestamptz not null,
  ferme_le timestamptz not null,
  acces text not null default 'tous' check (acces in ('tous', 'abonnes')),
  statut text not null default 'brouillon' check (statut in ('brouillon', 'publie')),
  cree_le timestamptz not null default now(),
  check (debloque_le <= ouvre_le and ouvre_le < ferme_le)
);
alter table bac_blancs enable row level security;
drop policy if exists "Admin gere les bacs blancs" on bac_blancs;
create policy "Admin gere les bacs blancs" on bac_blancs for all using (is_admin()) with check (is_admin());

create table if not exists bac_blanc_epreuves (
  id uuid primary key default gen_random_uuid(),
  bac_blanc_id uuid not null references bac_blancs(id) on delete cascade,
  matiere text not null,
  duree_min int not null default 60 check (duree_min between 5 and 300),
  coefficient numeric(4,1) not null default 1 check (coefficient > 0 and coefficient <= 20),
  ordre int not null default 1,
  sujet_pdf text,     -- chemin dans le stockage « ressources » (bac-blanc/...)
  corrige_pdf text,
  cree_le timestamptz not null default now()
);
create index if not exists bac_blanc_epreuves_bac on bac_blanc_epreuves (bac_blanc_id);
alter table bac_blanc_epreuves enable row level security;
drop policy if exists "Admin gere les epreuves" on bac_blanc_epreuves;
create policy "Admin gere les epreuves" on bac_blanc_epreuves for all using (is_admin()) with check (is_admin());

create table if not exists bac_blanc_questions (
  id uuid primary key default gen_random_uuid(),
  epreuve_id uuid not null references bac_blanc_epreuves(id) on delete cascade,
  ordre int not null default 1,
  enonce text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 4),
  bonne_reponse int not null check (bonne_reponse between 0 and 3),
  explication text,
  points numeric(4,1) not null default 1 check (points > 0)
);
create index if not exists bac_blanc_questions_epreuve on bac_blanc_questions (epreuve_id, ordre);
alter table bac_blanc_questions enable row level security;
drop policy if exists "Admin gere les questions du bac blanc" on bac_blanc_questions;
create policy "Admin gere les questions du bac blanc" on bac_blanc_questions for all using (is_admin()) with check (is_admin());
-- Les élèves n'ont aucun accès direct : tout passe par les fonctions ci-dessous
revoke all on bac_blanc_questions from anon;

create table if not exists bac_blanc_copies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  epreuve_id uuid not null references bac_blanc_epreuves(id) on delete cascade,
  lycee_id uuid references lycees(id) on delete set null,
  commence_le timestamptz not null default now(),
  doit_finir_le timestamptz not null,
  reponses jsonb not null default '{}'::jsonb,   -- { question_id: choix }
  rendu_le timestamptz,
  note numeric(5,2),                              -- sur 20, calculée par le serveur
  unique (user_id, epreuve_id)
);
alter table bac_blanc_copies enable row level security;
drop policy if exists "Admin lit les copies" on bac_blanc_copies;
create policy "Admin lit les copies" on bac_blanc_copies for select using (is_admin());
revoke all on bac_blanc_copies from anon;
revoke insert, update, delete on bac_blanc_copies from authenticated;

-- ---------------------------------------------------------------------
-- 3. Fonctions internes (non appelables par les élèves)
-- ---------------------------------------------------------------------
create or replace function bac_blanc_etat(b bac_blancs) returns text
language sql stable as $$
  select case
    when b.statut <> 'publie' then 'brouillon'
    when now() < b.debloque_le then 'verrouille'
    when now() < b.ouvre_le then 'bientot'
    when now() < b.ferme_le then 'ouvert'
    else 'ferme'
  end
$$;

-- Corrige une copie (réponses enregistrées avant la fin du chrono seulement)
create or replace function bac_blanc_noter(p_copie uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare c bac_blanc_copies; total numeric; obtenu numeric; n numeric;
begin
  select * into c from bac_blanc_copies where id = p_copie for update;
  if not found then return null; end if;
  if c.note is not null then return c.note; end if;
  select coalesce(sum(q.points), 0),
         coalesce(sum(q.points) filter (where (c.reponses ->> q.id::text)::int = q.bonne_reponse), 0)
    into total, obtenu
  from bac_blanc_questions q where q.epreuve_id = c.epreuve_id;
  n := case when total > 0 then round(20 * obtenu / total, 2) else 0 end;
  update bac_blanc_copies set note = n, rendu_le = coalesce(rendu_le, least(now(), doit_finir_le))
  where id = p_copie;
  return n;
end $$;

-- Ramasse les copies dont le chrono est fini (l'élève a fermé la page, plus de réseau...)
create or replace function bac_blanc_ramasser() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id from bac_blanc_copies where note is null and doit_finir_le < now() limit 2000 loop
    perform bac_blanc_noter(r.id);
  end loop;
end $$;

create or replace function bac_blanc_peut_composer(b bac_blancs) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (b.acces = 'tous' or is_admin() or peut_lire_niveau(b.niveau_id))
$$;

create or replace function bac_blanc_pseudo(p_uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select pseudo from amis_profils where user_id = p_uid), amis_pseudo_defaut(p_uid))
$$;

-- ---------------------------------------------------------------------
-- 4. Fonctions des élèves
-- ---------------------------------------------------------------------

-- Page d'accueil du Bac blanc d'une classe (même sans compte : résumé et date)
create or replace function bac_blanc_accueil(p_niveau uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bac_blancs; etat text; uid uuid := auth.uid(); ep jsonb; lyc jsonb;
begin
  -- Le plus proche à venir ou en cours, sinon le dernier fermé
  select * into b from bac_blancs
  where niveau_id = p_niveau and statut = 'publie' and ferme_le > now()
  order by ouvre_le limit 1;
  if not found then
    select * into b from bac_blancs
    where niveau_id = p_niveau and statut = 'publie' order by ferme_le desc limit 1;
  end if;
  if not found then return null; end if;
  etat := bac_blanc_etat(b);
  if etat in ('ouvert', 'ferme') then perform bac_blanc_ramasser(); end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'matiere', e.matiere, 'duree_min', e.duree_min, 'coefficient', e.coefficient,
      'nb_questions', (select count(*) from bac_blanc_questions q where q.epreuve_id = e.id),
      'a_sujet', e.sujet_pdf is not null, 'a_corrige', e.corrige_pdf is not null,
      'copie', (select jsonb_build_object(
                  'doit_finir_le', c.doit_finir_le,
                  'rendue', c.rendu_le is not null or c.doit_finir_le < now(),
                  'note', case when etat = 'ferme' then c.note end)
                from bac_blanc_copies c where c.epreuve_id = e.id and c.user_id = uid)
    ) order by e.ordre, e.matiere), '[]'::jsonb)
    into ep
  from bac_blanc_epreuves e where e.bac_blanc_id = b.id;

  select jsonb_build_object('id', l.id, 'nom', l.nom, 'ville', l.ville, 'statut', l.statut) into lyc
  from profils p join lycees l on l.id = p.lycee_id where p.id = uid;

  return jsonb_build_object(
    'id', b.id, 'titre', b.titre, 'resume', b.resume, 'etat', etat,
    'debloque_le', b.debloque_le, 'ouvre_le', b.ouvre_le, 'ferme_le', b.ferme_le,
    'maintenant', now(), 'acces', b.acces,
    'connecte', uid is not null,
    'peut_composer', bac_blanc_peut_composer(b),
    'lycee', lyc,
    'epreuves', case when etat = 'verrouille' then
                  (select coalesce(jsonb_agg(jsonb_build_object('matiere', x->>'matiere', 'duree_min', x->'duree_min', 'coefficient', x->'coefficient')), '[]'::jsonb)
                   from jsonb_array_elements(ep) x)
                else ep end
  );
end $$;

-- Commencer (ou reprendre après un rechargement) une épreuve
create or replace function bac_blanc_commencer(p_epreuve uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); e bac_blanc_epreuves; b bac_blancs; c bac_blanc_copies; lyc uuid;
begin
  if uid is null then raise exception 'non_connecte'; end if;
  select * into e from bac_blanc_epreuves where id = p_epreuve;
  if not found then raise exception 'epreuve_inconnue'; end if;
  select * into b from bac_blancs where id = e.bac_blanc_id;
  if bac_blanc_etat(b) <> 'ouvert' and not is_admin() then raise exception 'bac_blanc_ferme'; end if;
  if not bac_blanc_peut_composer(b) then raise exception 'reserve_abonnes'; end if;
  select lycee_id into lyc from profils where id = uid;
  if lyc is null and not is_admin() then raise exception 'lycee_requis'; end if;

  select * into c from bac_blanc_copies where user_id = uid and epreuve_id = p_epreuve;
  if not found then
    insert into bac_blanc_copies (user_id, epreuve_id, lycee_id, doit_finir_le)
    values (uid, p_epreuve, lyc, least(now() + make_interval(mins => e.duree_min), b.ferme_le))
    on conflict (user_id, epreuve_id) do nothing;
    select * into c from bac_blanc_copies where user_id = uid and epreuve_id = p_epreuve;
  end if;
  if c.rendu_le is not null or c.doit_finir_le < now() then raise exception 'deja_compose'; end if;

  return jsonb_build_object(
    'copie', c.id, 'matiere', e.matiere, 'titre', b.titre, 'doit_finir_le', c.doit_finir_le, 'maintenant', now(),
    'reponses', c.reponses,
    'questions', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', q.id, 'ordre', q.ordre, 'enonce', q.enonce, 'options', q.options, 'points', q.points)
                    order by q.ordre, q.id), '[]'::jsonb)
                  from bac_blanc_questions q where q.epreuve_id = e.id)
  );
end $$;

-- Enregistrer (ou changer) une réponse, tant que le chrono n'est pas fini
create or replace function bac_blanc_repondre(p_copie uuid, p_question uuid, p_choix int) returns void
language plpgsql security definer set search_path = public as $$
declare c bac_blanc_copies;
begin
  select * into c from bac_blanc_copies where id = p_copie and user_id = auth.uid() for update;
  if not found then raise exception 'copie_inconnue'; end if;
  if c.rendu_le is not null or now() > c.doit_finir_le + interval '30 seconds' then raise exception 'temps_ecoule'; end if;
  if not exists (select 1 from bac_blanc_questions where id = p_question and epreuve_id = c.epreuve_id) then
    raise exception 'question_inconnue';
  end if;
  if p_choix is null then
    update bac_blanc_copies set reponses = reponses - p_question::text where id = p_copie;
  elsif p_choix between 0 and 3 then
    update bac_blanc_copies set reponses = reponses || jsonb_build_object(p_question::text, p_choix) where id = p_copie;
  else
    raise exception 'choix_invalide';
  end if;
end $$;

-- Rendre sa copie avant la fin du chrono (la note n'est donnée qu'à la fermeture)
create or replace function bac_blanc_rendre(p_copie uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from bac_blanc_copies where id = p_copie and user_id = auth.uid()) then
    raise exception 'copie_inconnue';
  end if;
  update bac_blanc_copies set rendu_le = least(now(), doit_finir_le) where id = p_copie and rendu_le is null;
  perform bac_blanc_noter(p_copie);
end $$;

-- Classement (après la fermeture) : national, ou d'un lycée. Absent à une épreuve = 0.
-- Renvoie les 100 premiers + la ligne de l'élève connecté.
create or replace function bac_blanc_classement(p_bac uuid, p_lycee uuid default null)
returns table (rang int, pseudo text, lycee text, moyenne numeric, epreuves int, participants int, moi boolean)
language plpgsql security definer set search_path = public as $$
declare b bac_blancs;
begin
  select * into b from bac_blancs where id = p_bac and statut = 'publie';
  if not found then raise exception 'bac_blanc_inconnu'; end if;
  if bac_blanc_etat(b) <> 'ferme' and not is_admin() then raise exception 'resultats_pas_encore'; end if;
  perform bac_blanc_ramasser();
  return query
  with ep as (select id, coefficient from bac_blanc_epreuves where bac_blanc_id = b.id),
       coef as (select sum(coefficient) as s from ep),
       copies as (
         select c.user_id, c.lycee_id, c.note, e.coefficient
         from bac_blanc_copies c join ep e on e.id = c.epreuve_id where c.note is not null
       ),
       eleves as (
         select user_id,
                (array_agg(lycee_id order by lycee_id) filter (where lycee_id is not null))[1] as lycee_id,
                round(sum(note * coefficient) / nullif((select s from coef), 0), 2) as moyenne,
                count(*)::int as nb
         from copies group by user_id
       ),
       filtre as (select * from eleves where p_lycee is null or lycee_id = p_lycee),
       classe as (
         select f.*, (rank() over (order by f.moyenne desc))::int as r, (count(*) over ())::int as total from filtre f
       )
  select k.r, bac_blanc_pseudo(k.user_id), l.nom, k.moyenne, k.nb, k.total, k.user_id = auth.uid()
  from classe k left join lycees l on l.id = k.lycee_id
  where k.r <= 100 or k.user_id = auth.uid()
  order by k.r, k.moyenne desc;
end $$;

-- Correction d'une épreuve (après la fermeture) avec les réponses de l'élève
create or replace function bac_blanc_correction(p_epreuve uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e bac_blanc_epreuves; b bac_blancs; mes jsonb;
begin
  select * into e from bac_blanc_epreuves where id = p_epreuve;
  if not found then raise exception 'epreuve_inconnue'; end if;
  select * into b from bac_blancs where id = e.bac_blanc_id and statut = 'publie';
  if not found then raise exception 'epreuve_inconnue'; end if;
  if bac_blanc_etat(b) <> 'ferme' and not is_admin() then raise exception 'resultats_pas_encore'; end if;
  if not bac_blanc_peut_composer(b) then raise exception 'reserve_abonnes'; end if;
  select reponses into mes from bac_blanc_copies where epreuve_id = p_epreuve and user_id = auth.uid();
  return jsonb_build_object('matiere', e.matiere, 'questions', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'enonce', q.enonce, 'options', q.options, 'bonne', q.bonne_reponse,
      'explication', q.explication, 'points', q.points, 'mon_choix', (mes ->> q.id::text)::int
    ) order by q.ordre, q.id), '[]'::jsonb)
    from bac_blanc_questions q where q.epreuve_id = e.id));
end $$;

-- Chemins des PDF (sujet / corrigé) : seulement après la fermeture
create or replace function bac_blanc_documents(p_epreuve uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e bac_blanc_epreuves; b bac_blancs;
begin
  select * into e from bac_blanc_epreuves where id = p_epreuve;
  select * into b from bac_blancs where id = e.bac_blanc_id and statut = 'publie';
  if not found or (bac_blanc_etat(b) <> 'ferme' and not is_admin()) or not bac_blanc_peut_composer(b) then
    return null;
  end if;
  return jsonb_build_object('sujet', e.sujet_pdf, 'corrige', e.corrige_pdf);
end $$;

-- Les PDF du Bac blanc (dossier bac-blanc/ du stockage) ne s'ouvrent qu'après la fermeture
-- (fonction « security definer » : les tables du Bac blanc sont fermées aux élèves)
create or replace function bac_blanc_pdf_lisible(p_nom text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from bac_blanc_epreuves e join bac_blancs b on b.id = e.bac_blanc_id
    where p_nom in (e.sujet_pdf, e.corrige_pdf)
      and b.statut = 'publie' and b.ferme_le < now()
      and (b.acces = 'tous' or peut_lire_niveau(b.niveau_id))
  )
$$;
drop policy if exists "Lecture des PDF du bac blanc" on storage.objects;
create policy "Lecture des PDF du bac blanc" on storage.objects for select
  to authenticated
  using (bucket_id = 'ressources' and name like 'bac-blanc/%' and public.bac_blanc_pdf_lisible(name));

-- ---------------------------------------------------------------------
-- 5. Droits
-- ---------------------------------------------------------------------
revoke all on function lycee_cle(text, text), choisir_lycee(uuid), proposer_lycee(text, text), lycees_liste(),
  admin_lycee_fusionner(uuid, uuid), bac_blanc_etat(bac_blancs), bac_blanc_noter(uuid), bac_blanc_ramasser(),
  bac_blanc_peut_composer(bac_blancs), bac_blanc_pseudo(uuid), bac_blanc_accueil(uuid), bac_blanc_commencer(uuid),
  bac_blanc_repondre(uuid, uuid, int), bac_blanc_rendre(uuid), bac_blanc_classement(uuid, uuid),
  bac_blanc_correction(uuid), bac_blanc_documents(uuid), bac_blanc_pdf_lisible(text)
  from public, anon, authenticated;
grant execute on function lycee_cle(text, text) to anon, authenticated;
grant execute on function bac_blanc_accueil(uuid), lycees_liste() to anon, authenticated;
grant execute on function choisir_lycee(uuid), proposer_lycee(text, text), admin_lycee_fusionner(uuid, uuid),
  bac_blanc_commencer(uuid), bac_blanc_repondre(uuid, uuid, int), bac_blanc_rendre(uuid),
  bac_blanc_classement(uuid, uuid), bac_blanc_correction(uuid), bac_blanc_documents(uuid), bac_blanc_pdf_lisible(text)
  to authenticated;

-- Contrôle : doit afficher 5
select count(*) as tables_bac_blanc from information_schema.tables
where table_schema = 'public' and table_name in ('lycees', 'bac_blancs', 'bac_blanc_epreuves', 'bac_blanc_questions', 'bac_blanc_copies');
