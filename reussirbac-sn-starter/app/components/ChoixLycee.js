'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { messageErreur } from '../../lib/bacBlanc';

const aLycee = (a) => !!(a && a.id);
const cle = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

// Choix du lycée (pour le classement du Bac blanc par lycée).
// Liste gérée par l'admin ; l'élève peut proposer le sien s'il n'y est pas.
export default function ChoixLycee({ actuel, onChange }) {
  const [liste, setListe] = useState(null);
  const [recherche, setRecherche] = useState('');
  const [proposer, setProposer] = useState(false);
  const [nom, setNom] = useState('');
  const [ville, setVille] = useState('');
  const [msg, setMsg] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [modifier, setModifier] = useState(!aLycee(actuel));

  useEffect(() => {
    supabase.rpc('lycees_liste').then(({ data, error }) => setListe(error ? [] : (data || [])));
  }, []);

  const trouves = useMemo(() => {
    const k = cle(recherche);
    if (!liste) return [];
    const l = k ? liste.filter((x) => cle(`${x.nom} ${x.ville}`).includes(k)) : liste;
    return l.slice(0, 30);
  }, [liste, recherche]);

  async function choisir(l) {
    setEnvoi(true); setMsg(null);
    const { error } = await supabase.rpc('choisir_lycee', { p_lycee: l.id });
    setEnvoi(false);
    if (error) { setMsg({ ok: false, t: messageErreur(error) }); return; }
    setModifier(false); setRecherche('');
    onChange && onChange(l);
  }

  async function envoyerProposition(e) {
    e.preventDefault();
    setEnvoi(true); setMsg(null);
    const { data, error } = await supabase.rpc('proposer_lycee', { p_nom: nom, p_ville: ville });
    setEnvoi(false);
    if (error) { setMsg({ ok: false, t: messageErreur(error) }); return; }
    const l = { id: data, nom: nom.trim(), ville: ville.trim(), statut: 'propose' };
    setListe((x) => (x || []).some((y) => y.id === data) ? x : [...(x || []), l]);
    setProposer(false); setModifier(false); setNom(''); setVille('');
    setMsg({ ok: true, t: 'Merci ! Ton lycée est enregistré. Nous vérifions son nom très vite.' });
    onChange && onChange(l);
  }

  if (!modifier && aLycee(actuel)) {
    return (
      <div className="bb-lycee">
        <div>
          <span className="bb-lycee-nom">{actuel.nom}{actuel.ville ? `, ${actuel.ville}` : ''}</span>
          {actuel.statut === 'propose' && <span className="bb-pastille">en vérification</span>}
        </div>
        <button type="button" className="btn-light" onClick={() => setModifier(true)}>Changer</button>
        {msg && <p className={msg.ok ? 'bb-ok' : 'bb-err'}>{msg.t}</p>}
      </div>
    );
  }

  if (proposer) {
    return (
      <form className="bb-proposer" onSubmit={envoyerProposition}>
        <div className="field">
          <label htmlFor="bb-nom">Nom du lycée</label>
          <input id="bb-nom" type="text" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. Lycée Seydina Limamou Laye" maxLength={120} required />
        </div>
        <div className="field">
          <label htmlFor="bb-ville">Ville</label>
          <input id="bb-ville" type="text" value={ville} onChange={(e) => setVille(e.target.value)} placeholder="Ex. Guédiawaye" maxLength={60} required />
        </div>
        <div className="bb-actions">
          <button type="submit" className="btn-dark" disabled={envoi}>{envoi ? 'Envoi...' : 'Ajouter mon lycée'}</button>
          <button type="button" className="btn-light" onClick={() => setProposer(false)}>Retour à la liste</button>
        </div>
        {msg && <p className={msg.ok ? 'bb-ok' : 'bb-err'}>{msg.t}</p>}
      </form>
    );
  }

  return (
    <div className="bb-choix">
      <label htmlFor="bb-recherche">Cherche ton lycée</label>
      <input id="bb-recherche" type="text" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom ou ville" autoComplete="off" />
      {liste === null && <p className="pl-doux">Chargement des lycées...</p>}
      {liste && (
        <ul className="bb-liste">
          {trouves.map((l) => (
            <li key={l.id}>
              <button type="button" onClick={() => choisir(l)} disabled={envoi} className={actuel?.id === l.id ? 'actif' : ''}>
                <span>{l.nom}</span><small>{l.ville}{l.statut === 'propose' ? ' · en vérification' : ''}</small>
              </button>
            </li>
          ))}
          {trouves.length === 0 && <li className="bb-vide">Aucun lycée trouvé.</li>}
        </ul>
      )}
      <div className="bb-actions">
        <button type="button" className="btn-light" onClick={() => { setProposer(true); setNom(recherche); }}>Mon lycée n'est pas dans la liste</button>
        {aLycee(actuel) && <button type="button" className="btn-light" onClick={() => setModifier(false)}>Annuler</button>}
      </div>
      {msg && <p className={msg.ok ? 'bb-ok' : 'bb-err'}>{msg.t}</p>}
    </div>
  );
}
