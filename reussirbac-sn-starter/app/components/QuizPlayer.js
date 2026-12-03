'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import Icon from './Icon';

const LETTRES = ['A', 'B', 'C', 'D'];

// Lecteur de quiz : une question à la fois, correction immédiate, score final.
// En ligne, chaque réponse est vérifiée et enregistrée par le SERVEUR, qui calcule aussi le score :
// personne ne peut envoyer un faux score (script SQL 27).
// Hors connexion (questionsLocales), la correction se fait sur le téléphone et le score est
// envoyé plus tard comme « hors ligne » : il compte pour la progression, pas pour les points.
export default function QuizPlayer({ quiz, connecte, userId, onResult, questionsLocales, enAttente }) {
  const [questions, setQuestions] = useState(null);
  const [erreur, setErreur] = useState('');
  const [tentative, setTentative] = useState(null);
  const [i, setI] = useState(0);
  const [choix, setChoix] = useState(null);
  const [correction, setCorrection] = useState(null); // { correct, bonne, explication }
  const [verifie, setVerifie] = useState(false);       // en attente de la réponse du serveur
  const [score, setScore] = useState(0);
  const [fini, setFini] = useState(false);
  const [resultat, setResultat] = useState(null);      // { score, total } du serveur
  const [enregistre, setEnregistre] = useState(false);
  const [gardeLocal, setGardeLocal] = useState(false);
  const [perdu, setPerdu] = useState(false);           // score non enregistré (réseau)
  const local = !!questionsLocales;

  async function nouvellePartie() {
    setTentative(null);
    if (local || !connecte || !userId) return;
    const { data, error } = await supabase.rpc('quiz_commencer', { p_quiz: quiz.id });
    if (!error && data) setTentative(data);
  }

  useEffect(() => {
    let actif = true;
    setQuestions(null); setErreur(''); setI(0); setChoix(null); setCorrection(null); setScore(0);
    setFini(false); setResultat(null); setEnregistre(false); setGardeLocal(false); setPerdu(false);
    // Quiz téléchargé : les questions viennent du téléphone, pas du réseau
    if (questionsLocales) { setQuestions(questionsLocales); return () => { actif = false; }; }
    supabase.from('quiz_questions').select('id, quiz_id, ordre, enonce, options').eq('quiz_id', quiz.id).order('ordre')
      .then(({ data, error }) => {
        if (!actif) return;
        if (error) setErreur("Impossible de charger les questions.");
        else setQuestions(data || []);
      });
    nouvellePartie();
    return () => { actif = false; };
  }, [quiz.id, questionsLocales]); // eslint-disable-line react-hooks/exhaustive-deps

  async function terminer(scoreLocal, total) {
    setFini(true);
    if (!connecte || !userId) return;
    if (local) {
      // Hors connexion : le score est gardé dans le téléphone et envoyé plus tard
      if (enAttente) { try { await enAttente(quiz.id, scoreLocal, total); setGardeLocal(true); } catch (e) { /* tant pis */ } }
      return;
    }
    if (!tentative) { setPerdu(true); return; }
    const { data, error } = await supabase.rpc('quiz_terminer', { p_tentative: tentative });
    if (error || !data) { setPerdu(true); return; }
    setResultat(data);
    setEnregistre(true);
    onResult && onResult(quiz.id, data.score, data.total);
  }

  async function recommencer() {
    setI(0); setChoix(null); setCorrection(null); setScore(0); setFini(false);
    setResultat(null); setEnregistre(false); setGardeLocal(false); setPerdu(false);
    await nouvellePartie();
  }

  if (erreur) return <div className="empty-box">{erreur}</div>;
  if (!questions) return <p style={{ color: 'var(--ink-soft)' }}>Chargement du quiz...</p>;
  if (questions.length === 0) return <div className="empty-box">Ce quiz n'a pas encore de questions.</div>;

  const total = questions.length;

  if (fini) {
    const s = resultat ? resultat.score : score;
    const t = resultat ? resultat.total : total;
    const pct = Math.round((s / t) * 100);
    return (
      <div className="qz-card qz-result">
        <div className="qz-ring" style={{ '--p': pct }}><span className="brand-font">{s}/{t}</span></div>
        <h3 className="brand-font">{pct >= 80 ? 'Excellent travail' : pct >= 50 ? 'Bien joué, continue' : 'À retravailler'}</h3>
        <p>
          {pct >= 80 ? 'Tu maîtrises bien ce chapitre.' : pct >= 50 ? 'Relis les explications, puis retente le quiz.' : 'Reprends le cours, puis retente le quiz.'}
        </p>
        {!connecte && <p className="qz-hint">Crée un compte gratuit pour enregistrer tes scores.</p>}
        {enregistre && <p className="qz-hint"><Icon name="check" size={14} /> Score enregistré</p>}
        {gardeLocal && <p className="qz-hint"><Icon name="check" size={14} /> Score gardé sur ton téléphone : il sera enregistré à ta prochaine connexion.</p>}
        {perdu && <p className="qz-hint">Score non enregistré (connexion perdue). Recommence le quiz quand le réseau revient.</p>}
        <button className="btn-dark" onClick={recommencer}><Icon name="refresh" size={16} /> Recommencer</button>
      </div>
    );
  }

  const q = questions[i];
  const options = Array.isArray(q.options) ? q.options : [];
  const repondu = correction !== null;
  const dernier = i === total - 1;

  async function valider(idx) {
    if (repondu || verifie) return;
    setChoix(idx);
    if (local) {
      const c = { correct: idx === q.bonne_reponse, bonne: q.bonne_reponse, explication: q.explication };
      setCorrection(c);
      if (c.correct) setScore((x) => x + 1);
      return;
    }
    setVerifie(true);
    const { data, error } = await supabase.rpc('quiz_verifier', { p_question: q.id, p_choix: idx, p_tentative: tentative });
    setVerifie(false);
    if (error || !data) { setChoix(null); setErreurQuestion(); return; }
    setCorrection(data);
    if (data.correct) setScore((x) => x + 1);
  }

  function setErreurQuestion() {
    if (typeof window !== 'undefined') window.alert('Pas de connexion : réessaie de répondre dans un instant.');
  }

  function suivant() {
    if (dernier) terminer(score, total);
    else { setI(i + 1); setChoix(null); setCorrection(null); }
  }

  return (
    <div className="qz-card">
      <div className="qz-top">
        <span>Question {i + 1} sur {total}</span>
        <span className="qz-bar"><i style={{ width: `${((i + (repondu ? 1 : 0)) / total) * 100}%` }} /></span>
      </div>
      <h3 className="qz-q brand-font">{q.enonce}</h3>
      <div className="qz-options">
        {options.map((o, idx) => {
          let etat = '';
          if (repondu) {
            if (idx === correction.bonne) etat = 'ok';
            else if (idx === choix) etat = 'ko';
            else etat = 'dim';
          }
          return (
            <button key={idx} type="button" className={`qz-opt ${etat}`} onClick={() => valider(idx)} disabled={repondu || verifie}>
              <span className="qz-letter">{LETTRES[idx]}</span>
              <span className="qz-text">{o}</span>
              {etat === 'ok' && <Icon name="check" size={18} />}
              {etat === 'ko' && <Icon name="x" size={18} />}
            </button>
          );
        })}
      </div>
      {verifie && <p className="qz-hint">Vérification...</p>}
      {repondu && (
        <div className={`qz-expl ${correction.correct ? 'ok' : 'ko'}`}>
          <strong>{correction.correct ? 'Bonne réponse.' : `Mauvaise réponse. La bonne était ${LETTRES[correction.bonne]}.`}</strong>
          {correction.explication && <p>{correction.explication}</p>}
        </div>
      )}
      {repondu && (
        <button className="btn-dark qz-next" onClick={suivant}>
          {dernier ? 'Voir mon score' : 'Question suivante'}
        </button>
      )}
    </div>
  );
}
