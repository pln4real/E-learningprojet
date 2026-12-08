'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { DEBLOCAGE_PAR_DEFAUT, dans, dateHeure, dateLongue, decalage, duree, messageErreur, note } from '../../lib/bacBlanc';
import Topbar from '../components/Topbar';
import Icon from '../components/Icon';
import ChoixLycee from '../components/ChoixLycee';

const CLE_CLASSE = 'rb_bac_classe';

function Cadre({ children }) {
  return (
    <>
      <Topbar crumbs={[{ label: 'Bac blanc national' }]} />
      <main className="pl-page bb-page">{children}</main>
    </>
  );
}

// Ce que l'élève voit avant le déblocage (et quand aucun Bac blanc n'est encore programmé)
function Teaser({ bac, maintenant }) {
  const date = bac?.debloque_le || DEBLOCAGE_PAR_DEFAUT + 'T08:00:00Z';
  const reste = Date.parse(date) - maintenant;
  return (
    <section className="card bb-teaser">
      <span className="bb-cadenas"><Icon name="lock" size={22} /></span>
      <div className="eyebrow">Bientôt</div>
      <h1 className="brand-font">{bac?.titre || 'Bac blanc national'}</h1>
      <p className="bb-resume">
        {bac?.resume || 'Un vrai sujet de Bac, le même jour pour tous les élèves du Sénégal : chronomètre, note sur 20, classement national et classement de ton lycée.'}
      </p>
      <div className="bb-date">
        <span>Ouverture le</span>
        <strong className="brand-font">{dateLongue(date)}</strong>
        {reste > 0 && <small>{dans(reste)}</small>}
      </div>
      <p className="pl-doux">
        On l'ouvre en avril, quand tu auras vu assez de leçons pour qu'il te serve vraiment. D'ici là, avance dans ton plan de révision.
      </p>
      {bac?.epreuves?.length > 0 && (
        <ul className="bb-mini">
          {bac.epreuves.map((e, i) => <li key={i}>{e.matiere} <small>{duree(e.duree_min)} · coef. {note(e.coefficient)}</small></li>)}
        </ul>
      )}
      <Comment />
      <div className="pl-actions-centre">
        <Link href="/plan" className="btn-dark">Mon plan de révision</Link>
      </div>
    </section>
  );
}

function Comment() {
  return (
    <ol className="bb-etapes">
      <li><b>Le jour J</b>, chaque épreuve est un QCM chronométré. Tu ne la composes qu'une fois.</li>
      <li><b>Le serveur corrige</b> : personne ne peut tricher sur sa note.</li>
      <li><b>À la fermeture</b> : ta note sur 20, ta moyenne, ton rang au Sénégal et dans ton lycée.</li>
      <li><b>Ensuite</b> : la correction détaillée, le sujet et le corrigé en PDF pour t'entraîner.</li>
    </ol>
  );
}

export default function BacBlancPage() {
  const [niveaux, setNiveaux] = useState([]);
  const [niveauId, setNiveauId] = useState('');
  const [bac, setBac] = useState(undefined); // undefined = chargement, null = rien de programmé
  const [ecart, setEcart] = useState(0);
  const [maintenant, setMaintenant] = useState(Date.now());

  // Classe : celle choisie ici la dernière fois, sinon celle du plan de révision, sinon Terminale S2
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('niveaux').select('id, nom').order('ordre');
      const l = (data || []).filter((n) => /terminale/i.test(n.nom));
      const liste = l.length ? l : (data || []);
      setNiveaux(liste);
      let id = '';
      try { id = localStorage.getItem(CLE_CLASSE) || ''; } catch (e) { /* facultatif */ }
      if (!liste.some((n) => n.id === id)) {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: p } = await supabase.from('plan_revision').select('niveau_id').eq('user_id', user.id).maybeSingle();
          id = p?.niveau_id || '';
        }
      }
      if (!liste.some((n) => n.id === id)) id = (liste.find((n) => /S2/.test(n.nom)) || liste[0])?.id || '';
      setNiveauId(id);
    })();
  }, []);

  const charger = useCallback(async () => {
    if (!niveauId) return;
    const { data, error } = await supabase.rpc('bac_blanc_accueil', { p_niveau: niveauId });
    if (error || !data) { setBac(null); return; }
    setEcart(decalage(data.maintenant));
    setBac(data);
  }, [niveauId]);

  useEffect(() => { setBac(undefined); charger(); }, [charger]);

  // L'horloge avance (comptes à rebours) ; on recharge quand une étape est franchie
  useEffect(() => {
    const t = setInterval(() => setMaintenant(Date.now() + ecart), 1000);
    return () => clearInterval(t);
  }, [ecart]);
  useEffect(() => {
    if (!bac) return;
    const bornes = [bac.debloque_le, bac.ouvre_le, bac.ferme_le].map((d) => Date.parse(d));
    if (bornes.some((b) => b <= maintenant && b > maintenant - 1500)) charger();
  }, [maintenant, bac, charger]);

  function changerClasse(id) {
    setNiveauId(id);
    try { localStorage.setItem(CLE_CLASSE, id); } catch (e) { /* facultatif */ }
  }

  const selecteur = niveaux.length > 1 && (
    <label className="bb-classe">
      <span className="sr-only">Classe</span>
      <select value={niveauId} onChange={(e) => changerClasse(e.target.value)}>
        {niveaux.map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}
      </select>
    </label>
  );

  if (bac === undefined) return <Cadre>{selecteur}<p className="pl-doux">Chargement...</p></Cadre>;
  if (bac === null || bac.etat === 'verrouille') return <Cadre>{selecteur}<Teaser bac={bac} maintenant={maintenant} /></Cadre>;

  return (
    <Cadre>
      {selecteur}
      <section className="bb-tete">
        <div className="eyebrow">Bac blanc national</div>
        <h1 className="brand-font">{bac.titre}</h1>
        {bac.resume && <p className="bb-resume">{bac.resume}</p>}
        <Bandeau bac={bac} maintenant={maintenant} />
      </section>

      {bac.etat !== 'ferme' && <Inscription bac={bac} onLycee={(l) => setBac({ ...bac, lycee: l })} />}

      <section className="card pl-carte">
        <h2 className="brand-font">Les épreuves</h2>
        <ul className="bb-epreuves">
          {bac.epreuves.map((e) => <Epreuve key={e.id} e={e} bac={bac} />)}
        </ul>
        {bac.epreuves.length === 0 && <p className="pl-doux">Les épreuves seront bientôt annoncées.</p>}
        {bac.etat === 'ouvert' && <p className="pl-aide">Une fois commencée, l'épreuve continue même si tu fermes la page : le chrono ne s'arrête pas. Une épreuve non composée compte 0 dans la moyenne.</p>}
      </section>

      {bac.etat === 'ferme' && <Resultats bac={bac} />}
      {bac.etat !== 'ferme' && <section className="card pl-carte"><h2 className="brand-font">Comment ça marche</h2><Comment /></section>}
    </Cadre>
  );
}

function Bandeau({ bac, maintenant }) {
  const ouvre = Date.parse(bac.ouvre_le), ferme = Date.parse(bac.ferme_le);
  if (bac.etat === 'bientot') {
    return (
      <div className="bb-bandeau">
        <Icon name="timer" size={18} />
        <span>Épreuves le <b>{dateHeure(bac.ouvre_le)}</b> ({dans(ouvre - maintenant)}), jusqu'au {dateHeure(bac.ferme_le)}.</span>
      </div>
    );
  }
  if (bac.etat === 'ouvert') {
    return (
      <div className="bb-bandeau ouvert">
        <span className="bb-direct">En cours</span>
        <span>Les épreuves ferment le <b>{dateHeure(bac.ferme_le)}</b> ({dans(ferme - maintenant)}).</span>
      </div>
    );
  }
  return (
    <div className="bb-bandeau">
      <Icon name="trophy" size={18} />
      <span>Épreuves terminées le {dateHeure(bac.ferme_le)}. Voici les résultats.</span>
    </div>
  );
}

function Inscription({ bac, onLycee }) {
  if (!bac.connecte) {
    return (
      <section className="card pl-carte">
        <h2 className="brand-font">Pour participer</h2>
        <p className="pl-doux">Il faut un compte (gratuit) pour composer et apparaître dans le classement.</p>
        <div className="bb-actions">
          <Link href="/inscription" className="btn-dark">Créer un compte</Link>
          <Link href="/login" className="btn-light">Connexion</Link>
        </div>
      </section>
    );
  }
  if (!bac.peut_composer) {
    return (
      <section className="card pl-carte">
        <h2 className="brand-font">Réservé aux abonnés</h2>
        <p className="pl-doux">Ce Bac blanc fait partie de l'abonnement de ta classe.</p>
        <div className="bb-actions"><Link href="/tarifs" className="btn-dark">Voir les tarifs</Link></div>
      </section>
    );
  }
  return (
    <section className="card pl-carte">
      <h2 className="brand-font">Ton lycée</h2>
      {!bac.lycee && <p className="pl-doux">Choisis ton lycée pour être classé avec tes camarades. C'est obligatoire pour composer.</p>}
      <ChoixLycee actuel={bac.lycee} onChange={onLycee} />
    </section>
  );
}

function Epreuve({ e, bac }) {
  const [msg, setMsg] = useState('');
  const c = e.copie;
  let action = null;
  if (bac.etat === 'ouvert') {
    if (c?.rendue) action = <span className="bb-rendu"><Icon name="check" size={15} /> Copie rendue</span>;
    else if (!bac.connecte || !bac.peut_composer) action = null;
    else if (!bac.lycee) action = <span className="pl-doux">Choisis ton lycée</span>;
    else action = <Link href={`/bac-blanc/epreuve/${e.id}`} className="btn-dark">{c ? 'Reprendre' : 'Composer'}</Link>;
  } else if (bac.etat === 'ferme') {
    action = (
      <div className="bb-apres">
        <span className="bb-note brand-font">{c ? `${note(c.note)}/20` : 'Absent'}</span>
        {bac.connecte && bac.peut_composer && e.nb_questions > 0 && <Link href={`/bac-blanc/correction/${e.id}`} className="btn-light">Correction</Link>}
        {bac.connecte && bac.peut_composer && e.a_sujet && <button type="button" className="btn-light" onClick={() => ouvrirPdf(e.id, 'sujet', setMsg)}>Sujet PDF</button>}
        {bac.connecte && bac.peut_composer && e.a_corrige && <button type="button" className="btn-light" onClick={() => ouvrirPdf(e.id, 'corrige', setMsg)}>Corrigé PDF</button>}
      </div>
    );
  }
  return (
    <li className="bb-epreuve">
      <div>
        <span className="bb-matiere">{e.matiere}</span>
        <small>{duree(e.duree_min)} · coef. {note(e.coefficient)} · {e.nb_questions} questions</small>
      </div>
      {action}
      {msg && <p className="bb-err">{msg}</p>}
    </li>
  );
}

async function ouvrirPdf(epreuveId, quoi, setMsg) {
  setMsg('');
  const fenetre = window.open('', '_blank');
  const { data, error } = await supabase.rpc('bac_blanc_documents', { p_epreuve: epreuveId });
  const chemin = data?.[quoi];
  if (error || !chemin) { fenetre && fenetre.close(); setMsg('Ce PDF n\'est pas disponible.'); return; }
  const { data: s } = await supabase.storage.from('ressources').createSignedUrl(chemin, 3600);
  if (!s?.signedUrl) { fenetre && fenetre.close(); setMsg('Ce PDF n\'est pas disponible.'); return; }
  if (fenetre) fenetre.location.href = s.signedUrl; else window.location.href = s.signedUrl;
}

function Resultats({ bac }) {
  const [vue, setVue] = useState('national');
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    if (!bac.connecte) return;
    setLignes(null); setErreur('');
    const p = { p_bac: bac.id };
    if (vue === 'lycee' && bac.lycee) p.p_lycee = bac.lycee.id;
    supabase.rpc('bac_blanc_classement', p).then(({ data, error }) => {
      if (error) setErreur(messageErreur(error)); else setLignes(data || []);
    });
  }, [vue, bac.id, bac.connecte, bac.lycee]);

  if (!bac.connecte) {
    return (
      <section className="card pl-carte">
        <h2 className="brand-font">Classement</h2>
        <p className="pl-doux">Connecte-toi pour voir le classement national et celui de ton lycée.</p>
        <div className="bb-actions"><Link href="/login" className="btn-dark">Connexion</Link></div>
      </section>
    );
  }

  const moi = (lignes || []).find((l) => l.moi);
  const total = lignes?.[0]?.participants || 0;
  return (
    <section className="card pl-carte">
      <div className="pl-carte-tete">
        <h2 className="brand-font">Classement</h2>
        {bac.lycee && (
          <div className="segmented bb-onglets">
            <button type="button" className={vue === 'national' ? 'active' : ''} onClick={() => setVue('national')}>Sénégal</button>
            <button type="button" className={vue === 'lycee' ? 'active' : ''} onClick={() => setVue('lycee')}>Mon lycée</button>
          </div>
        )}
      </div>
      {moi && (
        <div className="bb-moi">
          <span className="bb-rang brand-font">{moi.rang}<sup>{moi.rang === 1 ? 'er' : 'e'}</sup></span>
          <span>sur {total} · moyenne <b>{note(moi.moyenne)}/20</b>{vue === 'lycee' && bac.lycee ? ` · ${bac.lycee.nom}` : ''}</span>
        </div>
      )}
      {erreur && <p className="bb-err">{erreur}</p>}
      {lignes === null && !erreur && <p className="pl-doux">Chargement du classement...</p>}
      {lignes && lignes.length === 0 && <p className="pl-doux">Personne n'a composé.</p>}
      {lignes && lignes.length > 0 && (
        <ol className="bb-classement">
          {lignes.map((l, i) => (
            <li key={i} className={l.moi ? 'moi' : ''}>
              <span className="bb-pos">{l.rang}</span>
              <span className="bb-qui">{l.pseudo}{l.moi ? ' (toi)' : ''}<small>{l.lycee || ''}</small></span>
              <span className="bb-moy">{note(l.moyenne)}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="pl-aide">Moyenne sur 20 avec les coefficients. Une épreuve non composée compte 0. Les 100 premiers sont affichés.</p>
    </section>
  );
}
