'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { bilanPlan, semaine, tacheFaite, jourIso, ecartJours } from '../../lib/plan';
import { lireReglages, lireChapitres, lireSuivi, programmeGarde } from '../../lib/planDonnees';
import Topbar from '../components/Topbar';
import Icon from '../components/Icon';

const JOURS = [
  { n: 1, c: 'Lun' }, { n: 2, c: 'Mar' }, { n: 3, c: 'Mer' }, { n: 4, c: 'Jeu' },
  { n: 5, c: 'Ven' }, { n: 6, c: 'Sam' }, { n: 0, c: 'Dim' },
];
const MINUTES = [30, 45, 60, 90, 120, 180];
const ICONES = { cours: 'book', revision: 'file', fiche: 'image', quiz: 'quiz', exercice: 'pencil', annale: 'archive' };
const RAISONS = { nouveau: 'Nouveau', a_revoir: 'À revoir', rappel: 'Rappel', bac_blanc: 'Entraînement' };
const RYTHMES = {
  large: { t: 'Tu as de la marge', d: 'À ce rythme, tu vois tout le programme avant l\'examen, avec du temps pour les annales.' },
  juste: { t: 'Ça passe, sans trop de marge', d: 'Garde ce rythme chaque jour de travail : un jour sauté se rattrape vite.' },
  serre: { t: 'Ton plan est serré', d: null },
  termine: { t: 'C\'est le jour J (ou c\'est passé)', d: 'Change la date de ton examen pour préparer la suite.' },
};

function dateLongue(iso) {
  try { return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return iso; }
}
function duree(min) { return min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ' ' + String(min % 60).padStart(2, '0') : ''}` : `${min} min`; }

export default function PlanPage() {
  const [etat, setEtat] = useState('chargement'); // chargement | deconnecte | reglages | pret | erreur
  const [user, setUser] = useState(null);
  const [reglages, setReglages] = useState(null);
  const [chapitres, setChapitres] = useState([]);
  const [suivi, setSuivi] = useState(null);
  const [programme, setProgramme] = useState({ taches: [], jour: null });
  const [modifier, setModifier] = useState(false);
  const [message, setMessage] = useState('');

  const charger = useCallback(async (u, { recalculer = false } = {}) => {
    const { reglages: r, erreur } = await lireReglages(supabase, u.id);
    if (erreur) { setMessage('Le plan de révision n\'est pas encore activé sur le site.'); setEtat('erreur'); return; }
    if (!r) { setReglages(null); setEtat('reglages'); return; }
    try {
      const [ch, s] = await Promise.all([lireChapitres(supabase, r.niveau_id), lireSuivi(supabase, u.id)]);
      const p = await programmeGarde(supabase, r, ch, s, { recalculer });
      setReglages(r); setChapitres(ch); setSuivi(s); setProgramme(p);
      setEtat('pret');
    } catch (e) {
      setMessage('Impossible de charger ton plan. Vérifie ta connexion, puis recharge la page.'); setEtat('erreur');
    }
  }, []);

  useEffect(() => {
    (async () => {
      const { data: { user: u } } = await supabase.auth.getUser();
      if (!u) { setEtat('deconnecte'); return; }
      setUser(u);
      await charger(u);
    })();
  }, [charger]);

  // Revenir sur la page (après un cours ou un quiz) : on recoche les tâches faites
  useEffect(() => {
    if (etat !== 'pret' || !user) return;
    const maj = () => { if (document.visibilityState === 'visible') lireSuivi(supabase, user.id).then(setSuivi).catch(() => {}); };
    document.addEventListener('visibilitychange', maj);
    return () => document.removeEventListener('visibilitychange', maj);
  }, [etat, user]);

  if (etat === 'chargement') return <Cadre><p className="pl-doux">Chargement de ton plan...</p></Cadre>;
  if (etat === 'deconnecte') {
    return (
      <Cadre>
        <div className="empty-box">
          Connecte-toi pour avoir ton plan de révision jusqu'au Bac.
          <div className="pl-actions-centre">
            <Link href="/login" className="btn-dark">Connexion</Link>
            <Link href="/inscription" className="btn-light">Créer un compte</Link>
          </div>
        </div>
      </Cadre>
    );
  }
  if (etat === 'erreur') return <Cadre><div className="empty-box">{message}</div></Cadre>;

  if (etat === 'reglages' || modifier) {
    return (
      <Cadre>
        <FormulaireReglages
          user={user}
          initial={reglages}
          onAnnuler={reglages ? () => setModifier(false) : null}
          onEnregistre={async () => { setModifier(false); setEtat('chargement'); await charger(user, { recalculer: true }); }}
        />
      </Cadre>
    );
  }

  const aujourdhui = jourIso();
  const bilan = bilanPlan({ chapitres, suivi, reglages, aujourdhui });
  const sem = semaine({ suivi, reglages, aujourdhui });
  const jourDeTravail = reglages.jours.includes(new Date().getDay());
  const taches = programme.taches.map((t) => ({ ...t, fait: tacheFaite(t, suivi, programme.jour) }));
  const faites = taches.filter((t) => t.fait).length;
  const minutesTotal = taches.reduce((s, t) => s + (t.verrouille ? 0 : t.minutes), 0);
  const rythme = RYTHMES[bilan.rythme];
  const jMoins = ecartJours(aujourdhui, reglages.date_examen);

  return (
    <Cadre>
      <section className="pl-tete">
        <div className="pl-compte">
          <span className="pl-j brand-font">{jMoins > 0 ? `J-${jMoins}` : 'Jour J'}</span>
          <span className="pl-avant">avant ton examen, le {dateLongue(reglages.date_examen)}</span>
        </div>
        <button type="button" className="btn-light pl-btn-petit" onClick={() => setModifier(true)}>
          <Icon name="pencil" size={15} /> Modifier mon plan
        </button>
      </section>

      <div className={`pl-rythme pl-rythme-${bilan.rythme}`}>
        <strong>{rythme.t}</strong>
        <span>
          {rythme.d || (bilan.minutesConseillees > reglages.minutes
            ? `Il te reste ${bilan.restants} chapitres pour ${bilan.joursTravail} jours de travail. Passe à ${duree(bilan.minutesConseillees)} par jour, ou ajoute des jours de travail.`
            : 'Ajoute un jour de travail par semaine pour te garder une marge.')}
        </span>
      </div>

      <section className="card pl-carte">
        <div className="pl-carte-tete">
          <h2 className="brand-font">Aujourd'hui</h2>
          {taches.length > 0 && <span className="pl-compteur">{faites} / {taches.length} fait{faites > 1 ? 's' : ''} · {duree(minutesTotal)}</span>}
        </div>
        {!jourDeTravail && <p className="pl-doux">Jour de repos dans ton plan. Si tu as un moment, voici quand même un programme court.</p>}
        {taches.length === 0 ? (
          <p className="pl-doux">
            {jMoins <= 0 ? 'Ton examen est passé : change sa date pour préparer la suite.'
              : 'Rien à faire pour l\'instant : le contenu de ta classe arrive bientôt.'}
          </p>
        ) : (
          <ol className="pl-taches">
            {taches.map((t) => (
              <li key={t.cle} className={`pl-tache${t.fait ? ' fait' : ''}${t.verrouille ? ' verrou' : ''}`}>
                <span className="pl-coche" aria-label={t.fait ? 'Fait' : 'À faire'}>
                  <Icon name={t.fait ? 'checkCircle' : 'circle'} size={22} />
                </span>
                <div className="pl-tache-corps">
                  <div className="pl-tache-haut">
                    <span className={`pl-badge pl-b-${t.raison}`}>{RAISONS[t.raison] || ''}</span>
                    <span className="pl-duree">{t.verrouille ? 'Abonnés' : duree(t.minutes)}</span>
                  </div>
                  <Link href={t.verrouille ? '/tarifs' : t.lien} className="pl-tache-titre">
                    <Icon name={t.verrouille ? 'lock' : (ICONES[t.type] || 'book')} size={16} />
                    {libelleTache(t)}
                  </Link>
                  <span className="pl-tache-ou">{t.matiere} · {t.chapitre}</span>
                </div>
              </li>
            ))}
          </ol>
        )}
        {faites === taches.length && taches.length > 0 && (
          <p className="success-text pl-bravo"><Icon name="check" size={16} /> Programme du jour terminé. Bravo, à demain !</p>
        )}
        <p className="pl-aide">Les cases se cochent toutes seules quand tu ouvres le cours, termines le quiz ou notes ton exercice à l'atelier.</p>
      </section>

      <section className="card pl-carte">
        <h2 className="brand-font">Cette semaine</h2>
        <div className="pl-semaine">
          {sem.map((j) => {
            const d = new Date(j.jour + 'T12:00:00');
            return (
              <div key={j.jour} className={`pl-jour${j.aujourdhui ? ' auj' : ''}${j.fait ? ' fait' : ''}${!j.travail ? ' repos' : ''}`}>
                <span className="pl-jour-nom">{d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</span>
                <span className="pl-jour-num">{d.getDate()}</span>
                <span className="pl-jour-etat">{j.fait ? <Icon name="check" size={14} /> : (j.travail ? '' : 'repos')}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card pl-carte">
        <div className="pl-carte-tete">
          <h2 className="brand-font">Où j'en suis</h2>
          <span className="pl-compteur">{bilan.maitrises} / {bilan.total} chapitres maîtrisés</span>
        </div>
        {bilan.parMatiere.map((m) => (
          <div key={m.id} className="pl-matiere">
            <div className="pl-matiere-haut">
              <span>{m.nom}{reglages.prioritaires.includes(m.id) && <em className="pl-prio"> prioritaire</em>}</span>
              <b>{m.maitrises} / {m.total}</b>
            </div>
            <span className="pl-barre">
              <i className="m" style={{ width: `${(m.maitrises / m.total) * 100}%` }} />
              <i className="c" style={{ width: `${(m.enCours / m.total) * 100}%` }} />
              <i className="f" style={{ width: `${(m.faibles.length / m.total) * 100}%` }} />
            </span>
            {m.faibles.length > 0 && (
              <p className="pl-faibles">À revoir : {m.faibles.map((f, i) => (
                <span key={f.id}>{i > 0 && ', '}<Link href={`/chapitre/${f.id}`}>{f.nom}</Link></span>
              ))}</p>
            )}
          </div>
        ))}
        <p className="pl-legende">
          <span><i className="m" /> maîtrisé</span><span><i className="c" /> commencé</span><span><i className="f" /> à revoir</span>
        </p>
        <p className="pl-aide">Un chapitre est maîtrisé quand tu as lu le cours et réussi son quiz à 70 % ou plus. Sous 50 % au quiz, ou un exercice raté à l'atelier, il revient dans ton programme.</p>
      </section>
    </Cadre>
  );
}

function libelleTache(t) {
  if (t.type === 'quiz') return (t.raison === 'nouveau' ? 'Faire le quiz : ' : 'Refaire le quiz : ') + t.titre;
  if (t.type === 'exercice' || t.type === 'annale') return 'S\'entraîner : ' + t.titre;
  if (t.type === 'revision' || t.type === 'fiche') return 'Relire : ' + t.titre;
  return (t.raison === 'nouveau' ? 'Apprendre : ' : 'Relire : ') + t.titre;
}

function Cadre({ children }) {
  return (
    <>
      <Topbar crumbs={[{ label: 'Mon plan de révision' }]} />
      <main className="pl-page">{children}</main>
    </>
  );
}

function FormulaireReglages({ user, initial, onAnnuler, onEnregistre }) {
  const [niveaux, setNiveaux] = useState([]);
  const [matieres, setMatieres] = useState([]);
  const [niveauId, setNiveauId] = useState(initial?.niveau_id || '');
  const [date, setDate] = useState(initial?.date_examen || '');
  const [jours, setJours] = useState(initial?.jours || [1, 2, 3, 4, 5, 6]);
  const [minutes, setMinutes] = useState(initial?.minutes || 60);
  const [prio, setPrio] = useState(initial?.prioritaires || []);
  const [erreur, setErreur] = useState('');
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    supabase.from('niveaux').select('*').order('ordre').then(({ data }) => setNiveaux(data || []));
  }, []);
  useEffect(() => {
    if (!niveauId) { setMatieres([]); return; }
    supabase.from('matieres').select('id, nom').eq('niveau_id', niveauId).order('ordre').then(({ data }) => setMatieres(data || []));
    const n = niveaux.find((x) => x.id === niveauId);
    if (n?.date_examen && !date) setDate(n.date_examen);
  }, [niveauId, niveaux]); // eslint-disable-line react-hooks/exhaustive-deps

  const basculer = (liste, setListe, v) => setListe(liste.includes(v) ? liste.filter((x) => x !== v) : [...liste, v]);

  async function enregistrer(e) {
    e.preventDefault();
    setErreur('');
    if (!niveauId) { setErreur('Choisis ta classe.'); return; }
    if (!date || date <= jourIso()) { setErreur('Choisis une date d\'examen dans le futur.'); return; }
    if (jours.length === 0) { setErreur('Choisis au moins un jour de travail.'); return; }
    setOccupe(true);
    const ligne = {
      user_id: user.id, niveau_id: niveauId, date_examen: date, jours, minutes,
      prioritaires: prio.filter((id) => matieres.some((m) => m.id === id)),
      jour_du_programme: null, programme: null,
    };
    const { error } = await supabase.from('plan_revision').upsert(ligne);
    setOccupe(false);
    if (error) { setErreur('Enregistrement impossible. Réessaie.'); return; }
    onEnregistre();
  }

  const nDate = niveaux.find((x) => x.id === niveauId)?.date_examen;
  return (
    <form className="card pl-form" onSubmit={enregistrer}>
      <h1 className="brand-font">{initial ? 'Modifier mon plan' : 'Mon plan de révision'}</h1>
      {!initial && <p className="pl-doux">Dis-nous quand tu passes ton examen et combien de temps tu as. Chaque jour, tu sauras exactement quoi travailler, et le plan s'adapte à tes résultats.</p>}

      <div className="field">
        <label htmlFor="pl-classe">Ma classe</label>
        <select id="pl-classe" value={niveauId} onChange={(e) => { setNiveauId(e.target.value); setPrio([]); }}>
          <option value="">Choisir...</option>
          {niveaux.map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}
        </select>
      </div>

      <div className="field">
        <label htmlFor="pl-date">Date de mon examen</label>
        <input id="pl-date" type="date" value={date} min={jourIso()} onChange={(e) => setDate(e.target.value)} />
        <span className="pl-aide">{nDate ? `Date officielle : ${dateLongue(nDate)}.` : 'Le Bac commence en général début juillet. Tu pourras changer la date plus tard.'}</span>
      </div>

      <div className="field">
        <span className="pl-label">Les jours où je travaille</span>
        <div className="pl-puces">
          {JOURS.map((j) => (
            <button key={j.n} type="button" className={`pl-puce${jours.includes(j.n) ? ' on' : ''}`} aria-pressed={jours.includes(j.n)} onClick={() => basculer(jours, setJours, j.n)}>{j.c}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="pl-label">Temps par jour</span>
        <div className="pl-puces">
          {MINUTES.map((m) => (
            <button key={m} type="button" className={`pl-puce${minutes === m ? ' on' : ''}`} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{duree(m)}</button>
          ))}
        </div>
      </div>

      {matieres.length > 0 && (
        <div className="field">
          <span className="pl-label">Matières à renforcer (facultatif)</span>
          <div className="pl-puces">
            {matieres.map((m) => (
              <button key={m.id} type="button" className={`pl-puce${prio.includes(m.id) ? ' on' : ''}`} aria-pressed={prio.includes(m.id)} onClick={() => basculer(prio, setPrio, m.id)}>{m.nom}</button>
            ))}
          </div>
          <span className="pl-aide">Elles reviennent plus souvent dans ton programme. Pense aux matières à gros coefficient.</span>
        </div>
      )}

      {erreur && <p className="error-text">{erreur}</p>}
      <div className="pl-actions">
        {onAnnuler && <button type="button" className="btn-light" onClick={onAnnuler} disabled={occupe}>Annuler</button>}
        <button type="submit" className="btn-primary" disabled={occupe}>{occupe ? 'Enregistrement...' : (initial ? 'Enregistrer' : 'Créer mon plan')}</button>
      </div>
    </form>
  );
}
