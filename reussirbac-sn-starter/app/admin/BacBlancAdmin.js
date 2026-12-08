'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { lireJson } from '../../lib/importQuiz';
import { analyserQuestions, dateHeure, note } from '../../lib/bacBlanc';
import { safeFileName } from '../../lib/media';

// Admin du Bac blanc national : programmation, épreuves (QCM + PDF), lycées.
export default function BacBlancAdmin({ niveaux }) {
  const [vue, setVue] = useState('bacs');
  return (
    <div>
      <div className="segmented" style={{ marginBottom: 16 }}>
        <button type="button" className={vue === 'bacs' ? 'active' : ''} onClick={() => setVue('bacs')}>Bacs blancs</button>
        <button type="button" className={vue === 'lycees' ? 'active' : ''} onClick={() => setVue('lycees')}>Lycées</button>
      </div>
      {vue === 'bacs' ? <Bacs niveaux={niveaux} /> : <Lycees />}
    </div>
  );
}

// ---------- dates : champ « datetime-local » <-> ISO ----------
function versChamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const versIso = (v) => (v ? new Date(v).toISOString() : null);

const ETATS = { brouillon: 'Brouillon (invisible)', verrouille: 'Verrouillé (teaser)', bientot: 'Débloqué, épreuves à venir', ouvert: 'Épreuves en cours', ferme: 'Fermé (résultats publiés)' };
function etatDe(b) {
  if (b.statut !== 'publie') return 'brouillon';
  const n = Date.now();
  if (n < Date.parse(b.debloque_le)) return 'verrouille';
  if (n < Date.parse(b.ouvre_le)) return 'bientot';
  if (n < Date.parse(b.ferme_le)) return 'ouvert';
  return 'ferme';
}

function Bacs({ niveaux }) {
  const [liste, setListe] = useState(null);
  const [erreur, setErreur] = useState('');
  const [edite, setEdite] = useState(null); // objet bac (nouveau ou existant)

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from('bac_blancs').select('*, niveaux(nom), bac_blanc_epreuves(id)').order('ouvre_le', { ascending: false });
    if (error) { setErreur('Le Bac blanc n\'est pas encore activé : lance le script SQL 29 dans Supabase.'); setListe([]); return; }
    setListe(data || []);
  }, []);
  useEffect(() => { charger(); }, [charger]);

  if (edite) return <FormBac bac={edite} niveaux={niveaux} onFini={() => { setEdite(null); charger(); }} />;

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2 className="brand-font" style={{ margin: 0 }}>Bacs blancs</h2>
        <button type="button" className="btn-dark" onClick={() => setEdite({
          niveau_id: niveaux.find((n) => /S2/.test(n.nom))?.id || niveaux[0]?.id || '',
          titre: 'Bac blanc national', resume: '', acces: 'tous', statut: 'brouillon',
          debloque_le: '2027-04-01T08:00:00Z', ouvre_le: '2027-04-18T08:00:00Z', ferme_le: '2027-04-18T22:00:00Z',
        })}>Programmer un Bac blanc</button>
      </div>
      {erreur && <p className="bb-err">{erreur}</p>}
      {liste === null && <p className="pl-doux">Chargement...</p>}
      {liste && liste.length === 0 && !erreur && <p className="pl-doux">Aucun Bac blanc programmé. Tant qu'il n'y en a pas, les élèves voient le teaser avec la date du 1er avril.</p>}
      <ul className="bb-epreuves">
        {(liste || []).map((b) => (
          <li key={b.id} className="bb-epreuve">
            <div>
              <span className="bb-matiere">{b.titre} · {b.niveaux?.nom}</span>
              <small>{ETATS[etatDe(b)]} · {b.bac_blanc_epreuves?.length || 0} épreuve(s) · épreuves le {dateHeure(b.ouvre_le)}</small>
            </div>
            <button type="button" className="btn-light" onClick={() => setEdite(b)}>Gérer</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FormBac({ bac, niveaux, onFini }) {
  const [f, setF] = useState({
    niveau_id: bac.niveau_id, titre: bac.titre, resume: bac.resume || '', acces: bac.acces, statut: bac.statut,
    debloque_le: versChamp(bac.debloque_le), ouvre_le: versChamp(bac.ouvre_le), ferme_le: versChamp(bac.ferme_le),
  });
  const [id, setId] = useState(bac.id || null);
  const [msg, setMsg] = useState(null);
  const maj = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function enregistrer(e) {
    e.preventDefault();
    setMsg(null);
    const ligne = {
      niveau_id: f.niveau_id, titre: f.titre.trim() || 'Bac blanc national', resume: f.resume.trim(), acces: f.acces, statut: f.statut,
      debloque_le: versIso(f.debloque_le), ouvre_le: versIso(f.ouvre_le), ferme_le: versIso(f.ferme_le),
    };
    if (!(ligne.debloque_le <= ligne.ouvre_le && ligne.ouvre_le < ligne.ferme_le)) {
      setMsg({ ok: false, t: 'Les dates doivent se suivre : déblocage, puis ouverture des épreuves, puis fermeture.' }); return;
    }
    const r = id
      ? await supabase.from('bac_blancs').update(ligne).eq('id', id).select('id').single()
      : await supabase.from('bac_blancs').insert(ligne).select('id').single();
    if (r.error) { setMsg({ ok: false, t: 'Enregistrement impossible : ' + r.error.message }); return; }
    setId(r.data.id);
    setMsg({ ok: true, t: f.statut === 'publie' ? 'Enregistré et publié.' : 'Enregistré (brouillon : les élèves ne le voient pas encore).' });
  }

  async function supprimer() {
    if (!id || !window.confirm('Supprimer ce Bac blanc, ses épreuves, ses questions et toutes les copies des élèves ? C\'est définitif.')) return;
    const { error } = await supabase.from('bac_blancs').delete().eq('id', id);
    if (error) { setMsg({ ok: false, t: error.message }); return; }
    onFini();
  }

  return (
    <div>
      <button type="button" className="btn-light" onClick={onFini} style={{ marginBottom: 12 }}>← Retour à la liste</button>
      <form className="card" onSubmit={enregistrer} style={{ marginBottom: 16 }}>
        <h2 className="brand-font" style={{ marginTop: 0 }}>{id ? 'Réglages du Bac blanc' : 'Nouveau Bac blanc'}</h2>
        <div className="field">
          <label>Classe</label>
          <select value={f.niveau_id} onChange={maj('niveau_id')}>{niveaux.map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}</select>
        </div>
        <div className="field"><label>Titre</label><input type="text" value={f.titre} onChange={maj('titre')} maxLength={80} /></div>
        <div className="field">
          <label>Petit résumé (montré dans le teaser avant le déblocage)</label>
          <textarea rows={3} value={f.resume} onChange={maj('resume')} maxLength={400} placeholder="Ex. Le grand test avant le Bac : les mêmes épreuves pour tout le Sénégal, le même jour." />
        </div>
        <div className="field"><label>Déblocage (avant : teaser seulement)</label><input type="datetime-local" value={f.debloque_le} onChange={maj('debloque_le')} required /></div>
        <div className="field"><label>Ouverture des épreuves</label><input type="datetime-local" value={f.ouvre_le} onChange={maj('ouvre_le')} required /></div>
        <div className="field"><label>Fermeture des épreuves (résultats publiés à ce moment)</label><input type="datetime-local" value={f.ferme_le} onChange={maj('ferme_le')} required /></div>
        <div className="field">
          <label>Qui peut composer ?</label>
          <select value={f.acces} onChange={maj('acces')}>
            <option value="tous">Tous les élèves avec un compte (gratuit)</option>
            <option value="abonnes">Abonnés de la classe seulement</option>
          </select>
        </div>
        <div className="field">
          <label>Statut</label>
          <select value={f.statut} onChange={maj('statut')}>
            <option value="brouillon">Brouillon : invisible pour les élèves</option>
            <option value="publie">Publié : teaser puis épreuves aux dates prévues</option>
          </select>
        </div>
        <div className="bb-actions">
          <button type="submit" className="btn-dark">Enregistrer</button>
          {id && <button type="button" className="btn-light" onClick={supprimer}>Supprimer</button>}
        </div>
        {msg && <p className={msg.ok ? 'bb-ok' : 'bb-err'}>{msg.t}</p>}
      </form>
      {id && <Epreuves bacId={id} />}
      {id && <Apercu bacId={id} />}
    </div>
  );
}

function Epreuves({ bacId }) {
  const [liste, setListe] = useState(null);
  const [nouvelle, setNouvelle] = useState({ matiere: '', duree_min: 60, coefficient: 1 });
  const [msg, setMsg] = useState(null);

  const charger = useCallback(async () => {
    const { data } = await supabase.from('bac_blanc_epreuves')
      .select('*, bac_blanc_questions(count), bac_blanc_copies(count)')
      .eq('bac_blanc_id', bacId).order('ordre').order('matiere');
    setListe(data || []);
  }, [bacId]);
  useEffect(() => { charger(); }, [charger]);

  async function ajouter(e) {
    e.preventDefault();
    setMsg(null);
    if (!nouvelle.matiere.trim()) return;
    const { error } = await supabase.from('bac_blanc_epreuves').insert({
      bac_blanc_id: bacId, matiere: nouvelle.matiere.trim(), duree_min: Number(nouvelle.duree_min) || 60,
      coefficient: Number(String(nouvelle.coefficient).replace(',', '.')) || 1, ordre: (liste?.length || 0) + 1,
    });
    if (error) { setMsg({ ok: false, t: error.message }); return; }
    setNouvelle({ matiere: '', duree_min: 60, coefficient: 1 });
    charger();
  }

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <h2 className="brand-font" style={{ marginTop: 0 }}>Épreuves</h2>
      {liste === null && <p className="pl-doux">Chargement...</p>}
      {(liste || []).map((e) => <Epreuve key={e.id} e={e} bacId={bacId} onMaj={charger} />)}
      <form onSubmit={ajouter} style={{ borderTop: '1px solid var(--line)', paddingTop: 14, marginTop: 8 }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Ajouter une épreuve</h3>
        <div className="field"><label>Matière</label><input type="text" value={nouvelle.matiere} onChange={(e) => setNouvelle({ ...nouvelle, matiere: e.target.value })} placeholder="Ex. Mathématiques" maxLength={60} required /></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}><label>Durée (minutes)</label><input type="number" min={5} max={300} value={nouvelle.duree_min} onChange={(e) => setNouvelle({ ...nouvelle, duree_min: e.target.value })} /></div>
          <div className="field" style={{ flex: 1 }}><label>Coefficient</label><input type="text" inputMode="decimal" value={nouvelle.coefficient} onChange={(e) => setNouvelle({ ...nouvelle, coefficient: e.target.value })} /></div>
        </div>
        <button type="submit" className="btn-dark">Ajouter</button>
        {msg && <p className={msg.ok ? 'bb-ok' : 'bb-err'}>{msg.t}</p>}
      </form>
    </div>
  );
}

const EXEMPLE = `{
  "questions": [
    {
      "enonce": "Quelle est la dérivée de x² ?",
      "options": ["x", "2x", "x²", "2"],
      "bonne": "B",
      "explication": "On applique (xⁿ)' = n·xⁿ⁻¹.",
      "points": 1
    }
  ]
}`;

function Epreuve({ e, bacId, onMaj }) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState('');
  const [msg, setMsg] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const nbQ = e.bac_blanc_questions?.[0]?.count || 0;
  const nbC = e.bac_blanc_copies?.[0]?.count || 0;

  async function importer() {
    setMsg(null);
    let data;
    try { data = lireJson(texte); } catch (err) { setMsg({ ok: false, t: 'Le texte n\'est pas du JSON valide.' }); return; }
    const { questions, problemes } = analyserQuestions(data);
    if (!questions.length) { setMsg({ ok: false, t: problemes.join(' ') }); return; }
    if (nbC > 0) { setMsg({ ok: false, t: 'Des élèves ont déjà composé : on ne peut plus changer les questions.' }); return; }
    if (nbQ > 0 && !window.confirm(`Remplacer les ${nbQ} questions actuelles par les ${questions.length} nouvelles ?`)) return;
    setEnvoi(true);
    const del = await supabase.from('bac_blanc_questions').delete().eq('epreuve_id', e.id);
    const ins = del.error ? del : await supabase.from('bac_blanc_questions').insert(questions.map((q, k) => ({ ...q, epreuve_id: e.id, ordre: k + 1 })));
    setEnvoi(false);
    if (ins.error) { setMsg({ ok: false, t: 'Import impossible : ' + ins.error.message }); return; }
    setTexte('');
    setMsg({ ok: true, t: `${questions.length} question(s) importée(s).${problemes.length ? ' Ignorées : ' + problemes.join(' ') : ''}` });
    onMaj();
  }

  async function envoyerPdf(quoi, fichier) {
    if (!fichier) return;
    setMsg(null);
    if (fichier.type !== 'application/pdf') { setMsg({ ok: false, t: 'Choisis un fichier PDF.' }); return; }
    setEnvoi(true);
    const chemin = `bac-blanc/${bacId}/${Date.now()}-${quoi}-${safeFileName(fichier.name)}`;
    const up = await supabase.storage.from('ressources').upload(chemin, fichier, { contentType: 'application/pdf' });
    if (up.error) { setEnvoi(false); setMsg({ ok: false, t: 'Envoi impossible : ' + up.error.message }); return; }
    const ancien = e[quoi === 'sujet' ? 'sujet_pdf' : 'corrige_pdf'];
    const { error } = await supabase.from('bac_blanc_epreuves').update({ [quoi === 'sujet' ? 'sujet_pdf' : 'corrige_pdf']: chemin }).eq('id', e.id);
    if (!error && ancien) await supabase.storage.from('ressources').remove([ancien]);
    setEnvoi(false);
    if (error) { setMsg({ ok: false, t: error.message }); return; }
    setMsg({ ok: true, t: quoi === 'sujet' ? 'Sujet PDF enregistré.' : 'Corrigé PDF enregistré.' });
    onMaj();
  }

  async function modifier(champ, valeur) {
    const { error } = await supabase.from('bac_blanc_epreuves').update({ [champ]: valeur }).eq('id', e.id);
    if (error) setMsg({ ok: false, t: error.message }); else onMaj();
  }

  async function supprimer() {
    if (!window.confirm(`Supprimer l'épreuve « ${e.matiere} »${nbC ? ` et les ${nbC} copies des élèves` : ''} ?`)) return;
    const { error } = await supabase.from('bac_blanc_epreuves').delete().eq('id', e.id);
    if (error) { setMsg({ ok: false, t: error.message }); return; }
    const fichiers = [e.sujet_pdf, e.corrige_pdf].filter(Boolean);
    if (fichiers.length) await supabase.storage.from('ressources').remove(fichiers);
    onMaj();
  }

  return (
    <div className="bb-epreuve" style={{ display: 'block' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span className="bb-matiere">{e.matiere}</span>
          <small>{e.duree_min} min · coef. {note(e.coefficient)} · {nbQ} question(s) · {nbC} copie(s) · sujet {e.sujet_pdf ? 'oui' : 'non'} · corrigé {e.corrige_pdf ? 'oui' : 'non'}</small>
        </div>
        <button type="button" className="btn-light" onClick={() => setOuvert(!ouvert)}>{ouvert ? 'Fermer' : 'Modifier'}</button>
      </div>
      {ouvert && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div className="field" style={{ flex: 1, minWidth: 120 }}><label>Durée (min)</label>
              <input type="number" min={5} max={300} defaultValue={e.duree_min} onBlur={(x) => Number(x.target.value) !== e.duree_min && modifier('duree_min', Number(x.target.value))} /></div>
            <div className="field" style={{ flex: 1, minWidth: 120 }}><label>Coefficient</label>
              <input type="text" inputMode="decimal" defaultValue={note(e.coefficient)} onBlur={(x) => { const v = Number(x.target.value.replace(',', '.')); if (v > 0 && v !== Number(e.coefficient)) modifier('coefficient', v); }} /></div>
            <div className="field" style={{ flex: 1, minWidth: 120 }}><label>Ordre</label>
              <input type="number" min={1} defaultValue={e.ordre} onBlur={(x) => Number(x.target.value) !== e.ordre && modifier('ordre', Number(x.target.value))} /></div>
          </div>
          <div className="field">
            <label>Sujet PDF (ouvert aux élèves après la fermeture)</label>
            <input type="file" accept="application/pdf" disabled={envoi} onChange={(x) => envoyerPdf('sujet', x.target.files?.[0])} />
          </div>
          <div className="field">
            <label>Corrigé PDF (ouvert aux élèves après la fermeture)</label>
            <input type="file" accept="application/pdf" disabled={envoi} onChange={(x) => envoyerPdf('corrige', x.target.files?.[0])} />
          </div>
          <div className="field">
            <label>Questions du QCM (JSON) : colle le fichier ici</label>
            <textarea rows={8} value={texte} onChange={(x) => setTexte(x.target.value)} placeholder={EXEMPLE} style={{ fontFamily: 'monospace', fontSize: 12.5 }} />
            <small className="pl-aide">« bonne » : la lettre de la bonne réponse (A, B, C ou D). « points » est facultatif (1 par défaut). Les réponses ne sont jamais envoyées aux élèves avant la fermeture.</small>
          </div>
          <div className="bb-actions">
            <button type="button" className="btn-dark" onClick={importer} disabled={envoi || !texte.trim()}>{envoi ? 'Envoi...' : 'Importer les questions'}</button>
            <button type="button" className="btn-light" onClick={supprimer}>Supprimer l'épreuve</button>
          </div>
        </div>
      )}
      {msg && <p className={msg.ok ? 'bb-ok' : 'bb-err'}>{msg.t}</p>}
    </div>
  );
}

// Classement provisoire (l'admin le voit à tout moment)
function Apercu({ bacId }) {
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState('');
  async function voir() {
    setErreur('');
    const { data, error } = await supabase.rpc('bac_blanc_classement', { p_bac: bacId });
    if (error) setErreur(/bac_blanc_inconnu/.test(error.message) ? 'Publie le Bac blanc pour voir le classement.' : error.message);
    else setLignes(data || []);
  }
  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2 className="brand-font" style={{ margin: 0 }}>Classement provisoire</h2>
        <button type="button" className="btn-light" onClick={voir}>{lignes ? 'Actualiser' : 'Voir'}</button>
      </div>
      {erreur && <p className="bb-err">{erreur}</p>}
      {lignes && lignes.length === 0 && <p className="pl-doux">Aucune copie corrigée pour l'instant.</p>}
      {lignes && lignes.length > 0 && (
        <ol className="bb-classement" style={{ marginTop: 10 }}>
          {lignes.map((l, i) => (
            <li key={i}><span className="bb-pos">{l.rang}</span><span className="bb-qui">{l.pseudo}<small>{l.lycee || ''}</small></span><span className="bb-moy">{note(l.moyenne)}</span></li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---------- Lycées ----------
function Lycees() {
  const [liste, setListe] = useState(null);
  const [erreur, setErreur] = useState('');
  const [recherche, setRecherche] = useState('');
  const [lot, setLot] = useState('');
  const [msg, setMsg] = useState(null);
  const [cibles, setCibles] = useState({});

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from('lycees').select('id, nom, ville, statut, cree_le').order('nom');
    if (error) { setErreur('Lance d\'abord le script SQL 29 dans Supabase.'); setListe([]); return; }
    setListe(data || []);
  }, []);
  useEffect(() => { charger(); }, [charger]);

  // Une ligne par lycée : « Nom ; Ville »
  async function ajouterLot() {
    setMsg(null);
    const lignes = lot.split('\n').map((l) => l.split(/[;\t]/).map((x) => x.trim())).filter((l) => l[0] && l[0].length >= 3);
    if (!lignes.length) { setMsg({ ok: false, t: 'Écris un lycée par ligne : Nom ; Ville' }); return; }
    let ok = 0, doublons = 0;
    for (const [nom, ville] of lignes) {
      const { error } = await supabase.from('lycees').insert({ nom, ville: ville || '', statut: 'valide', cle: '' });
      if (!error) ok++; else if (error.code === '23505') doublons++;
    }
    setLot('');
    setMsg({ ok: true, t: `${ok} lycée(s) ajouté(s)${doublons ? `, ${doublons} déjà dans la liste` : ''}.` });
    charger();
  }

  async function valider(l) {
    const { error } = await supabase.from('lycees').update({ statut: 'valide' }).eq('id', l.id);
    if (error) setMsg({ ok: false, t: error.code === '23505' ? 'Un lycée avec ce nom existe déjà : utilise « Fusionner ».' : error.message }); else charger();
  }
  async function renommer(l, nom, ville) {
    const { error } = await supabase.from('lycees').update({ nom, ville }).eq('id', l.id);
    if (error) setMsg({ ok: false, t: error.code === '23505' ? 'Un lycée avec ce nom existe déjà : utilise « Fusionner ».' : error.message }); else charger();
  }
  async function fusionner(l) {
    const cible = cibles[l.id];
    if (!cible) return;
    const { error } = await supabase.rpc('admin_lycee_fusionner', { p_source: l.id, p_cible: cible });
    if (error) setMsg({ ok: false, t: error.message }); else { setMsg({ ok: true, t: 'Fusionné : les élèves ont été rattachés au bon lycée.' }); charger(); }
  }
  async function supprimer(l) {
    if (!window.confirm(`Supprimer « ${l.nom} » ? Les élèves rattachés devront choisir à nouveau.`)) return;
    const { error } = await supabase.from('lycees').delete().eq('id', l.id);
    if (error) setMsg({ ok: false, t: error.message }); else charger();
  }

  const proposes = (liste || []).filter((l) => l.statut === 'propose');
  const valides = (liste || []).filter((l) => l.statut === 'valide');
  const k = recherche.toLowerCase();
  const visibles = valides.filter((l) => !k || `${l.nom} ${l.ville}`.toLowerCase().includes(k)).slice(0, 100);

  return (
    <div>
      {erreur && <p className="bb-err">{erreur}</p>}
      {msg && <p className={msg.ok ? 'bb-ok' : 'bb-err'}>{msg.t}</p>}

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 className="brand-font" style={{ marginTop: 0 }}>Propositions des élèves ({proposes.length})</h2>
        {proposes.length === 0 && <p className="pl-doux">Aucune proposition en attente.</p>}
        {proposes.map((l) => (
          <Proposition key={l.id} l={l} valides={valides} cible={cibles[l.id] || ''} setCible={(v) => setCibles({ ...cibles, [l.id]: v })}
            onValider={() => valider(l)} onRenommer={(n, v) => renommer(l, n, v)} onFusionner={() => fusionner(l)} onSupprimer={() => supprimer(l)} />
        ))}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 className="brand-font" style={{ marginTop: 0 }}>Ajouter des lycées</h2>
        <textarea rows={5} value={lot} onChange={(e) => setLot(e.target.value)} placeholder={'Lycée Blaise Diagne ; Dakar\nLycée Malick Sy ; Thiès\nLycée Charles de Gaulle ; Saint-Louis'} />
        <small className="pl-aide">Un lycée par ligne : le nom, un point-virgule, la ville. Les doublons sont ignorés.</small>
        <div className="bb-actions"><button type="button" className="btn-dark" onClick={ajouterLot} disabled={!lot.trim()}>Ajouter</button></div>
      </div>

      <div className="card">
        <h2 className="brand-font" style={{ marginTop: 0 }}>Liste ({valides.length})</h2>
        <input type="text" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un lycée" />
        <ul className="bb-epreuves">
          {visibles.map((l) => (
            <li key={l.id} className="bb-epreuve">
              <div><span className="bb-matiere">{l.nom}</span><small>{l.ville}</small></div>
              <button type="button" className="btn-light" onClick={() => supprimer(l)}>Supprimer</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Proposition({ l, valides, cible, setCible, onValider, onRenommer, onFusionner, onSupprimer }) {
  const [nom, setNom] = useState(l.nom);
  const [ville, setVille] = useState(l.ville);
  const change = nom.trim() !== l.nom || ville.trim() !== l.ville;
  return (
    <div className="bb-epreuve" style={{ display: 'block' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input type="text" value={nom} onChange={(e) => setNom(e.target.value)} style={{ flex: 2, minWidth: 180 }} aria-label="Nom du lycée" />
        <input type="text" value={ville} onChange={(e) => setVille(e.target.value)} style={{ flex: 1, minWidth: 120 }} aria-label="Ville" />
      </div>
      <div className="bb-actions">
        {change
          ? <button type="button" className="btn-dark" onClick={() => onRenommer(nom.trim(), ville.trim())}>Corriger le nom</button>
          : <button type="button" className="btn-dark" onClick={onValider}>Valider</button>}
        <select value={cible} onChange={(e) => setCible(e.target.value)} style={{ width: 'auto', maxWidth: 260 }} aria-label="Lycée existant">
          <option value="">C'est en fait…</option>
          {valides.map((v) => <option key={v.id} value={v.id}>{v.nom}{v.ville ? ` (${v.ville})` : ''}</option>)}
        </select>
        <button type="button" className="btn-light" onClick={onFusionner} disabled={!cible}>Fusionner</button>
        <button type="button" className="btn-light" onClick={onSupprimer}>Supprimer</button>
      </div>
    </div>
  );
}
