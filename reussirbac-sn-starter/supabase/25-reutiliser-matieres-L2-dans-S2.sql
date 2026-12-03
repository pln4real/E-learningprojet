-- =====================================================================
-- 25 : Réutiliser en Terminale S2 les matières littéraires de Terminale L2
--      (Philosophie, Français, Histoire, Géographie : même programme)
-- Supabase -> SQL Editor -> New query -> coller -> Run
-- À lancer APRÈS 01 à 24. Relançable sans risque : rien n'est jamais copié deux fois,
-- rien n'est supprimé ni modifié dans L2.
--
-- Ce que fait le script :
--   * crée en S2 les matières qui manquent (Philosophie, Français) ;
--   * crée en S2 les chapitres qui manquent (même nom, même ordre qu'en L2) ;
--   * copie dans chaque chapitre S2 les contenus du chapitre L2 de même nom
--     (cours, vidéos, résumés, fiches, exercices, annales, avec leur découpe en exercices)
--     et les quiz avec leurs questions.
--   Les PDF ne sont PAS dupliqués : la copie S2 pointe vers le même fichier.
--   Chaque contenu copié garde son réglage gratuit / abonnés et publié / brouillon.
--   Un abonné S2 lit donc ces contenus avec son abonnement S2, sans rien payer de plus.
--
-- Un contenu n'est pas copié s'il existe déjà dans le chapitre S2 (même type ET même PDF,
-- ou même vidéo, ou même titre) : même règle que le bouton « Réutiliser dans une autre classe ».
--
-- PLUS TARD : quand tu ajoutes de nouveaux contenus en L2, relance seulement
--   select * from copier_contenus_classe('Terminale L2', 'Terminale S2', array['Philosophie','Français','Histoire','Géographie']);
-- pour les copier aussi en S2. (Une modification ou une suppression faite en L2 n'est pas
-- reportée en S2 : fais-la aussi dans S2 depuis l'admin.)
-- =====================================================================

-- Clé de comparaison des noms (majuscules, espaces, apostrophes et tirets ignorés)
create or replace function cle_nom(p text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(
           regexp_replace(translate(lower(trim(coalesce(p, ''))), '’‘–—', '''''--'), '\s*-\s*', ' - ', 'g'),
           '\s+', ' ', 'g');
$$;

create or replace function copier_contenus_classe(p_source text, p_cible text, p_matieres text[])
returns table (matiere text, chapitres_crees int, contenus_copies int, exercices_copies int, quiz_copies int, questions_copiees int)
language plpgsql security definer set search_path = public as $$
declare
  v_src uuid; v_dst uuid;
  m_src matieres%rowtype; v_m_dst uuid;
  c_src chapitres%rowtype; v_c_dst uuid;
  r ressources%rowtype; v_r_dst uuid;
  q quiz%rowtype; v_q_dst uuid;
  n_chap int; n_res int; n_ex int; n_quiz int; n_qq int; k int;
begin
  -- Réservé au SQL Editor (aucun élève ni visiteur ne peut l'appeler : voir les droits en bas)
  if auth.uid() is not null and not is_admin() then raise exception 'reserve_aux_admins'; end if;

  select id into v_src from niveaux where nom = p_source;
  if v_src is null then raise exception 'classe_source_introuvable : %', p_source; end if;
  select id into v_dst from niveaux where nom = p_cible;
  if v_dst is null then raise exception 'classe_cible_introuvable : %', p_cible; end if;

  for m_src in
    select * from matieres
    where niveau_id = v_src and cle_nom(nom) in (select cle_nom(x) from unnest(p_matieres) x)
    order by ordre
  loop
    n_chap := 0; n_res := 0; n_ex := 0; n_quiz := 0; n_qq := 0;

    -- 1. La matière dans la classe cible
    select id into v_m_dst from matieres where niveau_id = v_dst and cle_nom(nom) = cle_nom(m_src.nom) limit 1;
    if v_m_dst is null then
      insert into matieres (nom, niveau_id, ordre)
      values (m_src.nom, v_dst, coalesce((select max(ordre) from matieres where niveau_id = v_dst), 0) + 1)
      returning id into v_m_dst;
    end if;

    for c_src in select * from chapitres where matiere_id = m_src.id order by ordre, nom loop
      -- 2. Le chapitre de même nom dans la classe cible
      select id into v_c_dst from chapitres where matiere_id = v_m_dst and cle_nom(nom) = cle_nom(c_src.nom) limit 1;
      if v_c_dst is null then
        insert into chapitres (nom, matiere_id, ordre) values (c_src.nom, v_m_dst, c_src.ordre) returning id into v_c_dst;
        n_chap := n_chap + 1;
      end if;

      -- 3. Les contenus (même PDF, pas de nouveau fichier)
      for r in select * from ressources where chapitre_id = c_src.id order by cree_le loop
        select d.id into v_r_dst from ressources d
         where d.chapitre_id = v_c_dst and d.type = r.type
           and ((r.url_fichier is not null and d.url_fichier = r.url_fichier)
             or (r.url_fichier is null and r.url_video is not null and d.url_video = r.url_video)
             or cle_nom(d.titre) = cle_nom(r.titre))
         limit 1;
        if v_r_dst is null then
          insert into ressources (chapitre_id, type, titre, description, source, url_fichier, url_video, statut, acces,
                                  sommaire, duree_min, bareme, difficulte, calculatrice, url_corrige, decoupe, cree_le)
          values (v_c_dst, r.type, r.titre, r.description, r.source, r.url_fichier, r.url_video, r.statut, r.acces,
                  r.sommaire, r.duree_min, r.bareme, r.difficulte, r.calculatrice, r.url_corrige, r.decoupe, r.cree_le)
          returning id into v_r_dst;
          n_res := n_res + 1;
        end if;

        -- 3b. La découpe en exercices, si le contenu cible n'en a pas encore (même PDF seulement)
        if r.url_fichier is not null
           and (select url_fichier from ressources where id = v_r_dst) is not distinct from r.url_fichier
           and not exists (select 1 from exercices where ressource_id = v_r_dst)
           and exists (select 1 from exercices where ressource_id = r.id) then
          insert into exercices (ressource_id, numero, titre, segments, segments_corrige, duree_min, bareme, difficulte)
          select v_r_dst, e.numero, e.titre, e.segments, e.segments_corrige, e.duree_min, e.bareme, e.difficulte
          from exercices e where e.ressource_id = r.id;
          get diagnostics k = row_count;
          n_ex := n_ex + k;
          update ressources set decoupe = r.decoupe where id = v_r_dst and decoupe is null;
        end if;
      end loop;

      -- 4. Les quiz et leurs questions (pas copié si un quiz de même titre existe déjà)
      for q in select * from quiz where chapitre_id = c_src.id order by cree_le loop
        if not exists (select 1 from quiz d where d.chapitre_id = v_c_dst and cle_nom(d.titre) = cle_nom(q.titre)) then
          insert into quiz (chapitre_id, titre, description, acces, statut, cree_le)
          values (v_c_dst, q.titre, q.description, q.acces, q.statut, q.cree_le)
          returning id into v_q_dst;
          insert into quiz_questions (quiz_id, ordre, enonce, options, bonne_reponse, explication)
          select v_q_dst, qq.ordre, qq.enonce, qq.options, qq.bonne_reponse, qq.explication
          from quiz_questions qq where qq.quiz_id = q.id;
          get diagnostics k = row_count;
          n_quiz := n_quiz + 1; n_qq := n_qq + k;
        end if;
      end loop;
    end loop;

    matiere := m_src.nom; chapitres_crees := n_chap; contenus_copies := n_res;
    exercices_copies := n_ex; quiz_copies := n_quiz; questions_copiees := n_qq;
    return next;
  end loop;
end $$;

-- Seul le SQL Editor (ou le serveur) peut lancer la copie
revoke all on function copier_contenus_classe(text, text, text[]) from public, anon, authenticated;
revoke all on function cle_nom(text) from public, anon, authenticated;

-- =====================================================================
-- LA COPIE : affiche une ligne par matière avec ce qui a été ajouté en S2.
-- (Si tu relances le script, tout doit afficher 0 : rien n'est copié deux fois.)
-- =====================================================================
select * from copier_contenus_classe('Terminale L2', 'Terminale S2', array['Philosophie', 'Français', 'Histoire', 'Géographie']);

-- Contrôle : nombre de contenus par matière dans les deux classes (doivent être proches)
select n.nom as classe, m.nom as matiere, count(distinct c.id) as chapitres, count(r.id) as contenus
from niveaux n
join matieres m on m.niveau_id = n.id
left join chapitres c on c.matiere_id = m.id
left join ressources r on r.chapitre_id = c.id
where n.nom in ('Terminale L2', 'Terminale S2')
  and cle_nom(m.nom) in ('philosophie', 'français', 'histoire', 'géographie')
group by n.nom, m.nom, m.ordre
order by m.nom, n.nom;
