-- =====================================================================
-- 28 : Fermer les anciennes portes des quiz
-- Supabase -> SQL Editor -> New query -> coller -> Run
-- À lancer seulement APRÈS 27 ET APRÈS la fusion du code « anti-triche » (sinon les quiz
-- de l'ancien site ne s'affichent plus). Relançable sans risque.
--
-- Après ce script :
--   * personne ne peut plus lire les bonnes réponses d'un quiz d'un seul coup : la correction
--     d'une question n'est donnée qu'après avoir répondu (fonction quiz_verifier) ;
--   * personne ne peut plus envoyer un score lui-même : seuls les quiz corrigés par le serveur
--     (et les scores hors connexion, sans points) sont enregistrés.
-- Retour en arrière (si besoin) : voir en bas.
-- =====================================================================

-- 1. Questions : on peut lire l'énoncé et les choix, plus la bonne réponse ni l'explication
revoke select on quiz_questions from anon, authenticated;
grant select (id, quiz_id, ordre, enonce, options) on quiz_questions to anon, authenticated;

-- 2. Résultats : plus aucune écriture directe (le serveur enregistre via quiz_terminer)
drop policy if exists "Ecriture propres resultats" on quiz_resultats;
revoke insert, update, delete on quiz_resultats from anon, authenticated;

-- Contrôle : les deux lignes doivent afficher false
select has_column_privilege('authenticated', 'quiz_questions', 'bonne_reponse', 'select') as reponses_lisibles,
       has_table_privilege('authenticated', 'quiz_resultats', 'insert') as score_envoyable;

-- Retour en arrière (si un problème apparaît) :
--   grant select on quiz_questions to anon, authenticated;
--   grant insert on quiz_resultats to authenticated;
--   create policy "Ecriture propres resultats" on quiz_resultats for insert with check (auth.uid() = user_id);
