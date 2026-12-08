'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../../lib/supabaseClient';
import { chrono, decalage, messageErreur, nbRepondues } from '../../../../lib/bacBlanc';
import Topbar from '../../../components/Topbar';
import Icon from '../../../components/Icon';

const LETTRES = ['A', 'B', 'C', 'D'];

// Composition d'une épreuve du Bac blanc : QCM chronométré, réponses gardées par le serveur
// à chaque clic (on peut recharger la page ou changer de téléphone), note donnée à la fermeture.
export default function EpreuvePage({ params }) {
  const id = params.id;
  const [etat, setEtat] = useState('intro'); // intro | chargement | compose | fini | erreur
  const [copie, setCopie] = useState(null);
  const [reponses, setReponses] = useState({});
  const [i, setI] = useState(0);
  const [ecart, setEcart] = useState(0);
  const [reste, setReste] = useState(null);
  const [message, setMessage] = useState('');
  const [enCours, setEnCours] = useState(0); // réponses en cours d'envoi
  const [alerte, setAlerte] = useState('');
  const fini = useRef(false);

  async function commencer() {
    setEtat('chargement'); setMessage('');
    const { data, error } = await supabase.rpc('bac_blanc_commencer', { p_epreuve: id });
    if (error || !data) { setMessage(messageErreur(error)); setEtat('erreur'); return; }
    setEcart(decalage(data.maintenant));
    setCopie(data);
    setReponses(data.reponses || {});
    const premiere = (data.questions || []).findIndex((q) => !(q.id in (data.reponses || {})));
    setI(premiere >= 0 ? premiere : 0);
    setEtat('compose');
  }

  // Chrono (heure du serveur) : à zéro, la copie est ramassée par le serveur
  useEffect(() => {
    if (etat !== 'compose' || !copie) return;
    const fin = Date.parse(copie.doit_finir_le);
    const tic = () => {
      const r = fin - (Date.now() + ecart);
      setReste(r);
      if (r <= 0 && !fini.current) { fini.current = true; setEtat('fini'); setMessage('Temps écoulé : ta copie a été ramassée avec les réponses enregistrées.'); }
    };
    tic();
    const t = setInterval(tic, 1000);
    return () => clearInterval(t);
  }, [etat, copie, ecart]);

  async function repondre(q, choix) {
    if (etat !== 'compose') return;
    const avant = reponses[q.id];
    if (avant === choix) return;
    setReponses((r) => ({ ...r, [q.id]: choix }));
    setAlerte('');
    setEnCours((n) => n + 1);
    const { error } = await supabase.rpc('bac_blanc_repondre', { p_copie: copie.copie, p_question: q.id, p_choix: choix });
    setEnCours((n) => n - 1);
    if (error) {
      if (/temps_ecoule/.test(error.message || '')) {
        fini.current = true; setEtat('fini'); setMessage('Temps écoulé : ta copie a été ramassée avec les réponses enregistrées.');
        return;
      }
      setReponses((r) => { const x = { ...r }; if (avant === undefined) delete x[q.id]; else x[q.id] = avant; return x; });
      setAlerte('Réponse non enregistrée : vérifie ta connexion, puis clique de nouveau.');
    }
  }

  async function rendre() {
    const manque = copie.questions.length - nbRepondues(reponses, copie.questions);
    const texte = manque > 0
      ? `Il te reste ${manque} question${manque > 1 ? 's' : ''} sans réponse. Rendre ta copie quand même ? Tu ne pourras plus la modifier.`
      : 'Rendre ta copie ? Tu ne pourras plus la modifier.';
    if (!window.confirm(texte)) return;
    const { error } = await supabase.rpc('bac_blanc_rendre', { p_copie: copie.copie });
    if (error) { setAlerte(messageErreur(error)); return; }
    fini.current = true;
    setEtat('fini');
    setMessage('Copie rendue. Ta note et ton classement seront publiés à la fermeture des épreuves.');
  }

  const crumbs = [{ label: 'Bac blanc', href: '/bac-blanc' }, { label: copie?.matiere || 'Épreuve' }];

  if (etat === 'intro' || etat === 'chargement') {
    return (
      <>
        <Topbar crumbs={crumbs} />
        <main className="pl-page bb-page">
          <section className="card bb-intro">
            <span className="bb-cadenas"><Icon name="timer" size={22} /></span>
            <h1 className="brand-font">Prêt à composer ?</h1>
            <ul className="bb-regles">
              <li>Le chrono démarre quand tu cliques (ou reprend là où tu en étais).</li>
              <li>Chaque réponse est enregistrée tout de suite : tu peux changer d'avis jusqu'à la fin.</li>
              <li>Si tu fermes la page, le chrono continue. À zéro, ta copie est ramassée.</li>
              <li>Une seule copie par élève. Pas de correction pendant l'épreuve : ta note arrive à la fermeture.</li>
            </ul>
            <div className="pl-actions-centre">
              <button type="button" className="btn-dark" onClick={commencer} disabled={etat === 'chargement'}>
                {etat === 'chargement' ? 'Ouverture...' : 'Commencer'}
              </button>
              <Link href="/bac-blanc" className="btn-light">Retour</Link>
            </div>
          </section>
        </main>
      </>
    );
  }

  if (etat === 'erreur' || etat === 'fini') {
    return (
      <>
        <Topbar crumbs={crumbs} />
        <main className="pl-page bb-page">
          <section className="card bb-intro">
            <span className="bb-cadenas">{etat === 'fini' ? <Icon name="check" size={22} /> : <Icon name="x" size={22} />}</span>
            <p className="bb-resume">{message}</p>
            {etat === 'fini' && copie && <p className="pl-doux">{nbRepondues(reponses, copie.questions)} réponse(s) sur {copie.questions.length} enregistrée(s).</p>}
            <div className="pl-actions-centre"><Link href="/bac-blanc" className="btn-dark">Retour au Bac blanc</Link></div>
          </section>
        </main>
      </>
    );
  }

  const questions = copie.questions;
  const q = questions[i];
  const faites = nbRepondues(reponses, questions);
  const urgent = reste !== null && reste < 5 * 60 * 1000;

  return (
    <>
      <Topbar crumbs={crumbs} />
      <main className="pl-page bb-page">
        <div className={`bb-chrono${urgent ? ' urgent' : ''}`} role="timer" aria-live="off">
          <Icon name="timer" size={18} />
          <span className="brand-font">{reste === null ? '--:--' : chrono(reste)}</span>
          <small>{faites}/{questions.length} répondues{enCours > 0 ? ' · enregistrement...' : ''}</small>
        </div>

        {questions.length === 0 ? (
          <div className="empty-box">Cette épreuve n'a pas encore de questions.</div>
        ) : (
          <section className="qz-card">
            <div className="qz-top">
              <span>Question {i + 1} sur {questions.length}{Number(q.points) !== 1 ? ` · ${String(q.points).replace('.', ',')} points` : ''}</span>
            </div>
            <h3 className="qz-q brand-font">{q.enonce}</h3>
            <div className="qz-options">
              {(Array.isArray(q.options) ? q.options : []).map((o, idx) => (
                <button key={idx} type="button" className={`qz-opt${reponses[q.id] === idx ? ' choisi' : ''}`} onClick={() => repondre(q, idx)} aria-pressed={reponses[q.id] === idx}>
                  <span className="qz-letter">{LETTRES[idx]}</span>
                  <span className="qz-text">{o}</span>
                </button>
              ))}
            </div>
            {alerte && <p className="bb-err">{alerte}</p>}
            <div className="bb-nav">
              <button type="button" className="btn-light" onClick={() => setI(i - 1)} disabled={i === 0}>Précédente</button>
              {i < questions.length - 1
                ? <button type="button" className="btn-dark" onClick={() => setI(i + 1)}>Suivante</button>
                : <button type="button" className="btn-dark" onClick={rendre}>Rendre ma copie</button>}
            </div>
          </section>
        )}

        <nav className="bb-grille" aria-label="Aller à une question">
          {questions.map((x, k) => (
            <button key={x.id} type="button" onClick={() => setI(k)}
              className={`${x.id in reponses ? 'fait' : ''}${k === i ? ' ici' : ''}`}
              aria-label={`Question ${k + 1}${x.id in reponses ? ', répondue' : ''}`}>{k + 1}</button>
          ))}
        </nav>
        {questions.length > 0 && i < questions.length - 1 && (
          <div className="pl-actions-centre"><button type="button" className="btn-light" onClick={rendre}>Rendre ma copie maintenant</button></div>
        )}
      </main>
    </>
  );
}
