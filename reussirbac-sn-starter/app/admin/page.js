'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { toutesLesLignes } from '../../lib/lignes';
import { TYPES, aPdf, aVideo, youtubeId, lienYoutube, safeFileName, storagePathFromUrl } from '../../lib/media';
import Topbar from '../components/Topbar';
import Icon from '../components/Icon';
import QuizAdmin from './QuizAdmin';
import BacBlancAdmin from './BacBlancAdmin';
import MessagesAdmin from './MessagesAdmin';
import AbonnementsAdmin from './AbonnementsAdmin';
import BibliothequeAdmin from './BibliothequeAdmin';
import ImportLot from './ImportLot';
import SignalementsAdmin from './SignalementsAdmin';
import DecoupeAdmin from './DecoupeAdmin';
import SommaireEditor from './SommaireEditor';
import { cleChapitre } from '../../lib/texte';
import ChapitreHint from './ChapitreHint';

export default function AdminPage() {
  const router = useRouter();
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [tab, setTab] = useState('liste'); // 'ajouter' | 'liste'
  const [editing, setEditing] = useState(null); // ressource en cours de modification
  const [preset, setPreset] = useState(null); // chapitre pré-rempli pour ajouter un autre contenu
  const [presetKey, setPresetKey] = useState(0);
  const [niveaux, setNiveaux] = useState([]);

  // Contrôle d'accès côté interface. La vraie protection est dans la base
  // (policies RLS) : même en contournant cette page, un non-admin ne peut rien écrire.
  useEffect(() => {
    async function checkAccess() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push('/login'); return; }
      const { data } = await supabase
        .from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
      setIsAdmin(!!data);
      setCheckingAccess(false);
    }
    checkAccess();
  }, [router]);

  useEffect(() => {
    if (!isAdmin) return;
    supabase.from('niveaux').select('*').order('ordre').then(({ data }) => setNiveaux(data || []));
  }, [isAdmin]);

  if (checkingAccess) {
    return (
      <main className="page">
        <p style={{ color: 'var(--ink-soft)' }}>Vérification des droits d'accès...</p>
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="page">
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ marginBottom: 10, color: 'var(--green)' }}><Icon name="lock" size={32} /></div>
          <h2 className="brand-font" style={{ fontSize: 20, margin: '0 0 8px' }}>Accès réservé</h2>
          <p style={{ color: 'var(--ink-soft)', fontSize: 14 }}>
            Cette page est réservée aux administrateurs de la plateforme.
          </p>
          <button className="btn-primary" style={{ marginTop: 16 }} onClick={() => router.push('/')}>
            Retour au catalogue
          </button>
        </div>
      </main>
    );
  }

  function startEdit(ressource) {
    setEditing(ressource);
    setTab('ajouter');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Ajouter un AUTRE contenu dans le même chapitre : formulaire neuf, chapitre déjà rempli
  function ajouterAutre(ressource) {
    setEditing(null);
    setPreset(ressource.chapitres || null);
    setPresetKey((n) => n + 1);
    setTab('ajouter');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function stopEdit() {
    setEditing(null);
    setTab('liste');
  }

  return (
    <>
      <Topbar
        crumbs={[{ label: 'Espace admin' }]}
        action={<a className="btn-dark" href="/">Voir le site</a>}
      />
      <main className="admin-wrap">
        <div className="eyebrow">Espace Admin</div>
        <h1 className="brand-font" style={{ fontSize: 26, margin: '6px 0 18px' }}>
          Gère tes cours, exercices et annales
        </h1>

        <div className="segmented" style={{ marginBottom: 18 }}>
          <button
            type="button"
            className={tab === 'liste' ? 'active' : ''}
            onClick={() => { setEditing(null); setTab('liste'); }}
          >
            Mes contenus
          </button>
          <button
            type="button"
            className={tab === 'ajouter' ? 'active' : ''}
            onClick={() => { setEditing(null); setPreset(null); setPresetKey((n) => n + 1); setTab('ajouter'); }}
          >
            {editing ? 'Modifier' : 'Ajouter'}
          </button>
          <button
            type="button"
            className={tab === 'eleves' ? 'active' : ''}
            onClick={() => { setEditing(null); setTab('eleves'); }}
          >
            Élèves
          </button>
          <button
            type="button"
            className={tab === 'quiz' ? 'active' : ''}
            onClick={() => { setEditing(null); setTab('quiz'); }}
          >
            Quiz
          </button>
          <button
            type="button"
            className={tab === 'bacblanc' ? 'active' : ''}
            onClick={() => { setEditing(null); setTab('bacblanc'); }}
          >
            Bac blanc
          </button>
          <button
            type="button"
            className={tab === 'messages' ? 'active' : ''}
            onClick={() => { setEditing(null); setTab('messages'); }}
          >
            Messages
          </button>
          <button
            type="button"
            className={tab === 'abonnements' ? 'active' : ''}
            onClick={() => { setEditing(null); setTab('abonnements'); }}
          >
            Abonnements
          </button>
          <button
            type="button"
            className={tab === 'bibliotheque' ? 'active' : ''}
            onClick={() => { setEditing(null); setTab('bibliotheque'); }}
          >
            Bibliothèque
          </button>
          <button
            type="button"
            className={tab === 'import' ? 'active' : ''}
            onClick={() => { setEditing(null); setTab('import'); }}
          >
            Import en lot
          </button>
          <button
            type="button"
            className={tab === 'decoupe' ? 'active' : ''}
            onClick={() => { setEditing(null); setTab('decoupe'); }}
          >
            Découpage
          </button>
          <button
            type="button"
            className={tab === 'signalements' ? 'active' : ''}
            onClick={() => { setEditing(null); setTab('signalements'); }}
          >
            Signalements
          </button>
        </div>

        {tab === 'ajouter' && (
          <ResourceForm
            key={editing ? editing.id : `new-${presetKey}`}
            niveaux={niveaux}
            initial={editing}
            preset={editing ? null : preset}
            onAddOther={ajouterAutre}
            onSaved={() => { setEditing(null); setTab('liste'); }}
            onCancel={editing ? stopEdit : null}
          />
        )}

        {tab === 'liste' && <ResourceList niveaux={niveaux} onEdit={startEdit} onAddOther={ajouterAutre} />}

        {tab === 'eleves' && <StudentList />}

        {tab === 'quiz' && <QuizAdmin niveaux={niveaux} />}

        {tab === 'bacblanc' && <BacBlancAdmin niveaux={niveaux} />}

        {tab === 'messages' && <MessagesAdmin />}

        {tab === 'abonnements' && <AbonnementsAdmin />}

        {tab === 'bibliotheque' && <BibliothequeAdmin niveaux={niveaux} />}

        {tab === 'signalements' && <SignalementsAdmin />}

        {tab === 'decoupe' && <DecoupeAdmin />}

        {tab === 'import' && <ImportLot niveaux={niveaux} onTermine={() => setTab('liste')} />}
      </main>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Formulaire : sert à AJOUTER (initial = null) et à MODIFIER           */
/* ------------------------------------------------------------------ */
// Nom d'origine du fichier, pour que tu voies que chaque contenu a bien son propre PDF
function nomFichier(url) {
  try { return decodeURIComponent(String(url).split('?')[0].split('/').pop()).replace(/^\d+-(?:[a-z0-9]{1,6}-)?/, ''); } catch (e) { return ''; }
}

const TYPE_AIDE = {
  cours: 'Le cours principal : un PDF, un lien YouTube, ou les deux. Un cours avec lien YouTube apparaît aussi dans l\'onglet Vidéo.',
  revision: 'Un résumé ou une fiche de révision (PDF).',
  fiche: 'Une image ou un PDF visuel : schéma, carte mentale, frise.',
  exercice: 'Des exercices, corrigés ou non (PDF).',
  annale: 'Des sujets d\'examen (PDF).',
};

// Ce qui existe déjà dans le chapitre choisi : on voit d'un coup d'oeil ce qui est fait et ce qui manque
function ChapitreContenus({ existants }) {
  const compte = {
    cours: existants.filter((r) => r.type === 'cours' && (r.url_fichier || !r.url_video)).length,
    video: existants.filter((r) => r.type === 'cours' && r.url_video).length,
    revision: existants.filter((r) => r.type === 'revision').length,
    fiche: existants.filter((r) => r.type === 'fiche').length,
    exercice: existants.filter((r) => r.type === 'exercice').length,
    annale: existants.filter((r) => r.type === 'annale').length,
  };
  const cases = [['cours', 'Cours'], ['video', 'Vidéo'], ['revision', 'Résumé'], ['fiche', 'Fiche visuelle'], ['exercice', 'Exercices'], ['annale', 'Annales']];
  return (
    <div className="adm-deja">
      <div className="adm-deja-titre">Déjà dans ce chapitre</div>
      <div className="adm-slots">
        {cases.map(([k, l]) => (
          <span key={k} className={`adm-slot ${compte[k] > 0 ? 'ok' : ''}`}>
            {compte[k] > 0 ? <Icon name="checkCircle" size={14} /> : <Icon name="circle" size={14} />}
            {l}{compte[k] > 0 ? ` (${compte[k]})` : ''}
          </span>
        ))}
      </div>
      {existants.length > 0 && (
        <ul className="adm-deja-liste">
          {existants.map((r) => (
            <li key={r.id}>{(TYPES.find((t) => t.key === r.type)?.label) || r.type} · {r.titre}{r.statut === 'publie' ? '' : ' (brouillon)'}{r.url_fichier ? <span className="adm-fichier"> — {nomFichier(r.url_fichier)}</span> : null}</li>
          ))}
        </ul>
      )}
      <p className="adm-help">Ce que tu ajoutes ici vient s'ajouter à côté de l'existant, il ne remplace jamais rien. Pour changer un contenu qui existe déjà, va dans « Mes contenus » puis « Modifier ».</p>
    </div>
  );
}

function ResourceForm({ niveaux, initial, preset, onAddOther, onSaved, onCancel }) {
  const isEdit = !!initial;
  const init = initial?.chapitres || preset;

  const [matieres, setMatieres] = useState([]);
  const [niveauId, setNiveauId] = useState(init?.matieres?.niveaux?.id || '');
  const [matiereId, setMatiereId] = useState(init?.matieres?.id || '');
  const [chapitreNom, setChapitreNom] = useState(init?.nom || '');
  const [type, setType] = useState(initial?.type || 'cours');
  const [titre, setTitre] = useState(initial?.titre || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [file, setFile] = useState(null);
  const [retirerPdf, setRetirerPdf] = useState(false);
  const [sommaire, setSommaire] = useState(Array.isArray(initial?.sommaire) ? initial.sommaire : []);
  const [videoUrl, setVideoUrl] = useState(initial?.url_video || '');
  // Fiche d'entraînement (exercices et annales) : tout est facultatif
  const [corrigeFile, setCorrigeFile] = useState(null);
  const [retirerCorrige, setRetirerCorrige] = useState(false);
  const [duree, setDuree] = useState(initial?.duree_min ? String(initial.duree_min) : '');
  const [bareme, setBareme] = useState(initial?.bareme ? String(initial.bareme) : '');
  const [difficulte, setDifficulte] = useState(initial?.difficulte ? String(initial.difficulte) : '');
  const [calculatrice, setCalculatrice] = useState(initial?.calculatrice || '');
  const [acces, setAcces] = useState(initial?.acces || 'gratuit');
  const [publie, setPublie] = useState(initial ? initial.statut === 'publie' : false);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [champFichier, setChampFichier] = useState(0); // change après un ajout : vide le champ fichier

  useEffect(() => {
    if (!niveauId) { setMatieres([]); return; }
    supabase.from('matieres').select('*').eq('niveau_id', niveauId).order('ordre')
      .then(({ data }) => setMatieres(data || []));
  }, [niveauId]);

  const [chapitres, setChapitres] = useState([]);
  useEffect(() => {
    if (!matiereId) { setChapitres([]); return; }
    supabase.from('chapitres').select('id, nom, ordre').eq('matiere_id', matiereId).order('ordre')
      .then(({ data }) => setChapitres(data || []));
  }, [matiereId]);

  const [refresh, setRefresh] = useState(0);
  const [existants, setExistants] = useState([]);
  const chapitreTrouve = !isEdit ? chapitres.find((c) => cleChapitre(c.nom) === cleChapitre(chapitreNom)) : null;
  useEffect(() => {
    if (!chapitreTrouve?.id) { setExistants([]); return; }
    let vivant = true;
    supabase.from('ressources').select('id, type, titre, statut, url_fichier, url_video').eq('chapitre_id', chapitreTrouve.id).order('cree_le')
      .then(({ data }) => { if (vivant) setExistants(data || []); });
    return () => { vivant = false; };
  }, [chapitreTrouve?.id, refresh]);

  function fail(text) {
    setIsError(true);
    setMessage(text);
    setSaving(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage(''); setIsError(false);

    if (!matiereId || !chapitreNom.trim()) {
      fail('Choisis d\'abord la matière et le chapitre.');
      return;
    }
    // Titre vide : on en propose un automatiquement (nom du fichier, sinon type + chapitre)
    const libType = TYPES.find((t) => t.key === type)?.label || type;
    const titreAuto = file
      ? file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
      : `${libType} - ${chapitreNom.trim()}`;
    const titreFinal = titre.trim() || titreAuto;
    if (!titre.trim()) setTitre(titreFinal);
    const pdfExistant = isEdit && initial.url_fichier && !retirerPdf;
    if (!file && !pdfExistant && !videoUrl.trim()) {
      fail('Ajoute au moins un support : un fichier PDF, un lien YouTube, ou les deux.');
      return;
    }
    if (videoUrl.trim() && !lienYoutube(videoUrl)) {
      fail("Ce lien n'est pas reconnu comme une vidéo YouTube. Colle le lien d'UNE vidéo (pas une chaîne ni une liste de lecture), par exemple https://youtu.be/xxxxxxxxxxx.");
      return;
    }

    if (isEdit && file && initial.url_fichier
        && !window.confirm(`Remplacer le PDF de « ${initial.titre} » ? L'ancien PDF sera supprimé définitivement. Pour ajouter un autre contenu, annule et utilise « Ajouter un autre contenu dans ce chapitre ».`)) return;
    if (!isEdit) {
      const doublon = existants.find((e) => e.type === type && (e.titre || '').trim().toLowerCase() === titreFinal.toLowerCase());
      if (doublon && !window.confirm(`Un contenu « ${doublon.titre} » de ce type existe déjà dans ce chapitre. L'ajouter quand même en double ?`)) return;
    }
    setSaving(true);
    const nomChapitre = chapitreNom.trim();

    // 1. Trouve le chapitre (même nom, même matière) ou le crée
    const { data: liste } = await supabase.from('chapitres').select('id, nom').eq('matiere_id', matiereId);
    const existant = (liste || []).find((c) => cleChapitre(c.nom) === cleChapitre(nomChapitre));
    let chapitreId = existant?.id;
    if (!chapitreId) {
      const { data: nouveau, error: errChap } = await supabase
        .from('chapitres').insert({ nom: nomChapitre, matiere_id: matiereId }).select().single();
      if (errChap) { fail('Erreur chapitre : ' + errChap.message); return; }
      chapitreId = nouveau.id;
    }

    // 2. Upload du PDF (nom nettoyé : pas d'accents ni d'espaces)
    let urlFichier = pdfExistant ? initial.url_fichier : null;
    let ancienFichier = null;
    if (file) {
      // Un dossier par chapitre et par type, un nom toujours unique : deux fichiers ne peuvent jamais se remplacer
      const path = `${chapitreId}/${type}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeFileName(file.name)}`;
      const { error: errUpload } = await supabase.storage.from('ressources').upload(path, file, { upsert: false });
      if (errUpload) { fail('Erreur upload : ' + errUpload.message); return; }
      urlFichier = supabase.storage.from('ressources').getPublicUrl(path).data.publicUrl;
      if (isEdit) ancienFichier = initial.url_fichier;
    }
    // PDF retiré sans être remplacé : l'ancien fichier devient inutile
    if (isEdit && retirerPdf && !file && initial.url_fichier) ancienFichier = initial.url_fichier;

    // Corrigé (exercices et annales) : un 2e PDF, rangé dans le même bucket
    const estExo = type === 'exercice' || type === 'annale';
    let urlCorrige = estExo && isEdit && initial.url_corrige && !retirerCorrige ? initial.url_corrige : null;
    let ancienCorrige = null;
    if (estExo && corrigeFile) {
      const pathC = `${chapitreId}/corrige/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeFileName(corrigeFile.name)}`;
      const { error: errC } = await supabase.storage.from('ressources').upload(pathC, corrigeFile, { upsert: false });
      if (errC) { fail('Erreur upload du corrigé : ' + errC.message); return; }
      urlCorrige = supabase.storage.from('ressources').getPublicUrl(pathC).data.publicUrl;
      if (isEdit && initial.url_corrige) ancienCorrige = initial.url_corrige;
    }
    if (isEdit && initial.url_corrige && !corrigeFile && (retirerCorrige || !estExo)) ancienCorrige = initial.url_corrige;

    const row = {
      chapitre_id: chapitreId,
      type,
      titre: titreFinal,
      description: description.trim(),
      source: urlFichier ? 'pdf' : 'video',
      url_fichier: urlFichier,
      url_video: lienYoutube(videoUrl) || null,
      statut: publie ? 'publie' : 'brouillon',
      acces,
    };
    // Fiche d'entraînement : les colonnes ne sont écrites que si elles servent (script SQL 21)
    const fiche = {
      duree_min: estExo && duree ? Math.min(360, Math.max(5, parseInt(duree, 10) || 0)) || null : null,
      bareme: estExo && bareme ? Math.min(40, Math.max(1, parseInt(bareme, 10) || 0)) || null : null,
      difficulte: estExo && difficulte ? parseInt(difficulte, 10) : null,
      calculatrice: estExo && calculatrice ? calculatrice : null,
      url_corrige: urlCorrige,
    };
    Object.keys(fiche).forEach((k) => {
      if (fiche[k] !== null || (isEdit && initial[k] != null)) row[k] = fiche[k];
    });
    // Sommaire : seulement pour les cours. La colonne n'est écrite que si nécessaire.
    const sommaireNet = type === 'cours' && urlFichier
      ? sommaire.map((x) => ({ titre: String(x.titre || '').trim(), page: Number(x.page) || 1, niveau: x.niveau === 1 ? 1 : 0 })).filter((x) => x.titre)
      : [];
    if (sommaireNet.length > 0) row.sommaire = sommaireNet;
    else if (isEdit && initial.sommaire) row.sommaire = null;

    // 3. Enregistre
    const { error } = isEdit
      ? await supabase.from('ressources').update(row).eq('id', initial.id)
      : await supabase.from('ressources').insert(row);
    if (error) {
      if (/duree_min|bareme|difficulte|calculatrice|url_corrige|ressources_(duree|bareme)_check/.test(error.message)) {
        fail("La fiche d'entraînement (durée, barème, difficulté, corrigé) n'est pas encore activée dans la base. Lance d'abord le script SQL 21 dans Supabase (SQL Editor), puis réessaie.");
      } else if (/ressources_type_check/.test(error.message)) {
        fail("Ce type de contenu (Résumé ou Fiche visuelle) n'est pas encore activé dans la base. Lance d'abord le script SQL 12 dans Supabase (SQL Editor), puis réessaie.");
      } else fail('Erreur : ' + error.message);
      return;
    }

    // 4. Nettoie l'ancien corrigé, puis l'ancien fichier, une fois la modification réussie
    const ancienCheminC = storagePathFromUrl(ancienCorrige);
    if (ancienCheminC && !(await fichierPartage(ancienCorrige, isEdit ? initial.id : null, 'url_corrige'))) {
      await supabase.storage.from('ressources').remove([ancienCheminC]);
    }
    const ancienChemin = storagePathFromUrl(ancienFichier);
    if (ancienChemin && !(await fichierPartage(ancienFichier, isEdit ? initial.id : null))) {
      await supabase.storage.from('ressources').remove([ancienChemin]);
    }

    setSaving(false);
    if (isEdit) {
      onSaved();
    } else {
      setIsError(false);
      const libelleType = (TYPES.find((t) => t.key === type)?.label || type).toLowerCase();
      setMessage(`Ajouté : « ${titreFinal} » (${libelleType}) dans le chapitre « ${nomChapitre} ». Les contenus déjà présents n'ont pas été touchés. Pour ajouter autre chose au même chapitre, change le type et envoie un nouveau fichier.`);
      // On garde classe, matière, chapitre et type pour enchaîner ; tout le reste repart à zéro
      setTitre(''); setDescription(''); setVideoUrl(''); setFile(null); setRetirerPdf(false); setSommaire([]);
      setCorrigeFile(null); setRetirerCorrige(false); setDuree(''); setBareme(''); setDifficulte(''); setCalculatrice('');
      setChampFichier((n) => n + 1);
      setRefresh((n) => n + 1);
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div className="card">
      {isEdit && (
        <div className="edit-banner">
          <span>Modification de « {initial.titre} »</span>
          <button type="button" className="btn-light" onClick={onCancel}>Annuler</button>
        </div>
      )}
      {isEdit && (
        <div className="adm-alerte">
          <b>Ici, tu corriges ce contenu précis.</b> Tu ne peux pas en faire un autre type, et un nouveau PDF remplace l'ancien.
          Pour ajouter un autre type dans ce chapitre (exercices, résumé, annales…) :
          <button type="button" className="btn-dark" style={{ marginTop: 10 }} onClick={() => onAddOther && onAddOther(initial)}>
            <Icon name="plus" size={15} /> Ajouter un autre contenu dans ce chapitre
          </button>
        </div>
      )}
      {message && <p className={isError ? 'error-text' : 'success-text'}>{message}</p>}

      <form onSubmit={handleSubmit}>
        <h3 className="adm-step"><span>1</span> Où ranger ce contenu ?</h3>
        <div className="admin-field-row">
          <div className="field">
            <label>Niveau</label>
            <select value={niveauId} onChange={(e) => { setNiveauId(e.target.value); setMatiereId(''); }}>
              <option value="">— Choisir —</option>
              {niveaux.map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Matière</label>
            <select value={matiereId} onChange={(e) => setMatiereId(e.target.value)}>
              <option value="">— Choisir —</option>
              {matieres.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
            </select>
          </div>
        </div>

        <div className="field">
          <label>Chapitre</label>
          <input value={chapitreNom} onChange={(e) => setChapitreNom(e.target.value)} placeholder="Choisis dans la liste ou écris un nouveau chapitre" list="liste-chapitres" autoComplete="off" />
          <datalist id="liste-chapitres">{chapitres.map((c) => <option key={c.id} value={c.nom} />)}</datalist>
          <ChapitreHint nom={chapitreNom} chapitres={chapitres} matiereId={matiereId} />
        </div>
        {!isEdit && chapitreTrouve && <ChapitreContenus existants={existants} />}

        <h3 className="adm-step"><span>2</span> Que veux-tu ajouter ?</h3>
        <div className="field">
          <label>Type de contenu</label>
          <div className="segmented">
            {TYPES.map((t) => (
              <button key={t.key} type="button" className={type === t.key ? 'active' : ''} disabled={isEdit && type !== t.key} onClick={() => setType(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
          <p className="adm-help"><b>{TYPES.find((t) => t.key === type)?.label} : </b>{TYPE_AIDE[type]}</p>
          {!isEdit && existants.some((e) => e.type === type) && (
            <p className="adm-help adm-note">Ce chapitre a déjà {existants.filter((e) => e.type === type).length} contenu(s) de ce type. Le nouveau s'ajoutera à côté, il ne remplacera rien.</p>
          )}
          {isEdit && (
            <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', margin: '8px 0 0' }}>
              Le type d'un contenu existant ne peut pas être changé. Pour une fiche visuelle ou un résumé, utilise l'onglet « Ajouter ».
            </p>
          )}
        </div>

        <h3 className="adm-step"><span>3</span> Le contenu</h3>
        <div className="field">
          <label>Titre affiché aux élèves (facultatif : sinon le nom du fichier est utilisé)</label>
          <input value={titre} onChange={(e) => setTitre(e.target.value)} placeholder="Ex. Étude d'une fonction rationnelle" />
        </div>

        <div className="field">
          <label>Description courte (facultatif)</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        <div className="field">
          <label><Icon name="file" size={14} /> {type === 'fiche' ? 'Image ou PDF de la fiche (PNG, JPG, WebP)' : 'Support PDF (facultatif)'}</label>
          <input key={champFichier} type="file" accept={type === 'fiche' ? 'image/png,image/jpeg,image/webp,application/pdf' : 'application/pdf'} onChange={(e) => { setFile(e.target.files[0] || null); setRetirerPdf(false); }} />
          {isEdit && initial.url_fichier && (
            <>
              <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', margin: '8px 0 0' }}>
                {retirerPdf
                  ? 'Le PDF actuel sera supprimé à l\'enregistrement.'
                  : 'Un PDF est déjà enregistré. Choisis un nouveau fichier seulement pour le remplacer.'}
              </p>
              {!file && (
                <label className="checkbox-row" style={{ margin: '8px 0 0' }}>
                  <input type="checkbox" checked={retirerPdf} onChange={(e) => setRetirerPdf(e.target.checked)} />
                  Retirer le PDF actuel
                </label>
              )}
            </>
          )}
        </div>

        {type === 'cours' && (file ? file.type === 'application/pdf' : !!(isEdit && initial.url_fichier && !retirerPdf)) && (
          <SommaireEditor file={file} urlExistante={isEdit && !retirerPdf ? initial.url_fichier : null} value={sommaire} onChange={setSommaire} />
        )}

        {(type === 'exercice' || type === 'annale') && (
          <div className="field adm-fiche">
            <label><Icon name="timer" size={14} /> Fiche d'entraînement (facultatif)</label>
            <p className="adm-help" style={{ marginTop: 0 }}>Ces informations s'affichent dans l'Atelier d'entraînement. Sans durée, l'Atelier compte 60 minutes par sujet.</p>
            <div className="admin-field-row">
              <div className="field">
                <label>Durée conseillée (minutes)</label>
                <input type="number" min="5" max="360" inputMode="numeric" value={duree} onChange={(e) => setDuree(e.target.value)} placeholder="Ex. 45" />
              </div>
              <div className="field">
                <label>Barème (points)</label>
                <input type="number" min="1" max="40" inputMode="numeric" value={bareme} onChange={(e) => setBareme(e.target.value)} placeholder="Ex. 4" />
              </div>
            </div>
            <div className="admin-field-row">
              <div className="field">
                <label>Difficulté</label>
                <select value={difficulte} onChange={(e) => setDifficulte(e.target.value)}>
                  <option value="">Non précisée</option>
                  <option value="1">Accessible</option>
                  <option value="2">Abordable</option>
                  <option value="3">Exigeant</option>
                </select>
              </div>
              <div className="field">
                <label>Calculatrice</label>
                <select value={calculatrice} onChange={(e) => setCalculatrice(e.target.value)}>
                  <option value="">Non précisée</option>
                  <option value="autorisee">Autorisée</option>
                  <option value="interdite">Interdite</option>
                </select>
              </div>
            </div>
            <label style={{ marginTop: 6 }}><Icon name="eye" size={14} /> Corrigé en PDF (facultatif)</label>
            <input key={'c' + champFichier} type="file" accept="application/pdf" onChange={(e) => { setCorrigeFile(e.target.files[0] || null); setRetirerCorrige(false); }} />
            {isEdit && initial.url_corrige && (
              <>
                <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', margin: '8px 0 0' }}>
                  {retirerCorrige ? 'Le corrigé actuel sera supprimé à l\'enregistrement.' : 'Un corrigé est déjà enregistré. Choisis un nouveau fichier seulement pour le remplacer.'}
                </p>
                {!corrigeFile && (
                  <label className="checkbox-row" style={{ margin: '8px 0 0' }}>
                    <input type="checkbox" checked={retirerCorrige} onChange={(e) => setRetirerCorrige(e.target.checked)} />
                    Retirer le corrigé actuel
                  </label>
                )}
              </>
            )}
          </div>
        )}

        <div className="field">
          <label><Icon name="play" size={14} /> Vidéo YouTube (facultatif)</label>
          <input value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://youtube.com/watch?v=..." inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          {videoUrl.trim() && (youtubeId(videoUrl)
            ? <p className="success-text" style={{ margin: '8px 0 0', display: 'flex', alignItems: 'center', gap: 10 }}>
                <img src={`https://i.ytimg.com/vi/${youtubeId(videoUrl)}/default.jpg`} alt="" width="64" height="48" style={{ borderRadius: 6 }} /> Vidéo reconnue.
              </p>
            : <p className="error-text" style={{ margin: '8px 0 0' }}>Lien non reconnu. Colle le lien d'une vidéo YouTube (le lien d'une chaîne ou d'une liste de lecture ne marche pas).</p>)}
          <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', margin: '8px 0 0' }}>
            Tu peux ajouter le PDF, la vidéo, ou les deux pour le même contenu. Vider le champ retire la vidéo.
          </p>
        </div>

        <div className="field">
          <label>Qui peut ouvrir ce contenu ?</label>
          <div className="segmented">
            <button type="button" className={acces === 'gratuit' ? 'active' : ''} onClick={() => setAcces('gratuit')}>Gratuit pour tous</button>
            <button type="button" className={acces === 'abonne' ? 'active' : ''} onClick={() => setAcces('abonne')}>Abonnés seulement</button>
          </div>
        </div>

        <h3 className="adm-step"><span>4</span> Publication</h3>
        <label className="checkbox-row">
          <input type="checkbox" checked={publie} onChange={(e) => setPublie(e.target.checked)} />
          Publier maintenant (sinon le contenu reste en brouillon, invisible pour les élèves)
        </label>

        {message && <p className={isError ? 'error-text' : 'success-text'} role="status">{message}</p>}
        <button className="btn-primary" type="submit" disabled={saving}>
          {saving ? 'Enregistrement...' : isEdit ? 'Enregistrer les modifications' : 'Ajouter le contenu'}
        </button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Liste : voir, publier / dépublier, modifier, supprimer              */
/* ------------------------------------------------------------------ */
// Vrai si un AUTRE contenu utilise encore ce PDF (contenu réutilisé dans plusieurs classes)
async function fichierPartage(url, sauf, colonne = 'url_fichier') {
  if (!url) return false;
  let q = supabase.from('ressources').select('id', { count: 'exact', head: true }).eq(colonne, url);
  if (sauf) q = q.neq('id', sauf);
  const { count } = await q;
  return (count || 0) > 0;
}

// Réutiliser les contenus d'un chapitre dans une autre classe / matière / chapitre, sans renvoyer les PDF
function CopieModal({ niveaux, source, contenus, onClose, onDone }) {
  const [niveauId, setNiveauId] = useState('');
  const [matieres, setMatieres] = useState([]);
  const [matiereId, setMatiereId] = useState('');
  const [chapitres, setChapitres] = useState([]);
  const [chapitreNom, setChapitreNom] = useState('');
  const [choisis, setChoisis] = useState(() => new Set([source.id]));
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    setMatiereId(''); setMatieres([]); setChapitres([]);
    if (!niveauId) return;
    supabase.from('matieres').select('id, nom').eq('niveau_id', niveauId).order('ordre').then(({ data }) => setMatieres(data || []));
  }, [niveauId]);
  useEffect(() => {
    setChapitres([]);
    if (!matiereId) return;
    supabase.from('chapitres').select('id, nom').eq('matiere_id', matiereId).order('ordre').then(({ data }) => setChapitres(data || []));
  }, [matiereId]);

  const cible = chapitres.find((c) => cleChapitre(c.nom) === cleChapitre(chapitreNom));
  const bascule = (id) => setChoisis((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function copier() {
    setErreur('');
    if (!matiereId || !chapitreNom.trim()) { setErreur('Choisis la classe, la matière et le chapitre de destination.'); return; }
    const aCopier = contenus.filter((c) => choisis.has(c.id));
    if (aCopier.length === 0) { setErreur('Coche au moins un contenu à réutiliser.'); return; }
    setBusy(true);
    let chapitreId = cible?.id;
    if (!chapitreId) {
      const { data: crees, error } = await supabase.from('chapitres').insert({ nom: chapitreNom.trim(), matiere_id: matiereId }).select().single();
      if (error) { setErreur('Erreur : ' + error.message); setBusy(false); return; }
      chapitreId = crees.id;
    }
    // Ne copie pas deux fois : même type + même fichier (ou même titre) déjà présent dans le chapitre de destination
    const { data: deja } = await supabase.from('ressources').select('type, titre, url_fichier, url_video').eq('chapitre_id', chapitreId);
    const existe = (c) => (deja || []).some((d) => d.type === c.type && (
      (c.url_fichier && d.url_fichier === c.url_fichier) || (!c.url_fichier && c.url_video && d.url_video === c.url_video) || (d.titre || '').trim().toLowerCase() === (c.titre || '').trim().toLowerCase()));
    const nouveaux = aCopier.filter((c) => !existe(c));
    if (nouveaux.length === 0) { setErreur('Ces contenus existent déjà dans ce chapitre : rien à copier.'); setBusy(false); return; }
    const lignes = nouveaux.map((c) => {
      const l = {
        chapitre_id: chapitreId, type: c.type, titre: c.titre, description: c.description || '',
        source: c.source, url_fichier: c.url_fichier, url_video: c.url_video, statut: c.statut, acces: c.acces,
      };
      if (c.sommaire) l.sommaire = c.sommaire;
      ['duree_min', 'bareme', 'difficulte', 'calculatrice', 'url_corrige'].forEach((k) => { if (c[k] != null) l[k] = c[k]; });
      return l;
    });
    const { error } = await supabase.from('ressources').insert(lignes);
    if (error) { setErreur('Erreur : ' + error.message); setBusy(false); return; }
    const ignores = aCopier.length - nouveaux.length;
    onDone(`${nouveaux.length} contenu${nouveaux.length > 1 ? 's' : ''} réutilisé${nouveaux.length > 1 ? 's' : ''} dans « ${chapitreNom.trim()} »${ignores ? ` (${ignores} déjà présent${ignores > 1 ? 's' : ''}, ignoré${ignores > 1 ? 's' : ''})` : ''}. Les PDF ne sont pas dupliqués.`);
  }

  return (
    <div className="cm-fond" role="dialog" aria-modal="true" aria-label="Réutiliser dans une autre classe" onClick={onClose}>
      <div className="cm-panneau" onClick={(e) => e.stopPropagation()}>
        <h3>Réutiliser dans une autre classe</h3>
        <p className="adm-help">Le même PDF apparaît aussi dans la destination : tu ne le renvoies pas. Chaque classe garde ensuite sa propre progression.</p>

        <div className="field">
          <label>Contenus du chapitre « {source.chapitres?.nom} » à réutiliser</label>
          <div className="cm-liste">
            {contenus.map((c) => (
              <label key={c.id} className="checkbox-row">
                <input type="checkbox" checked={choisis.has(c.id)} onChange={() => bascule(c.id)} />
                <span className={`lc-type t-${c.type}`}>{TYPES.find((t) => t.key === c.type)?.label || c.type}</span> {c.titre}
              </label>
            ))}
          </div>
          {contenus.length > 1 && (
            <button type="button" className="lc-lien" onClick={() => setChoisis(choisis.size === contenus.length ? new Set() : new Set(contenus.map((c) => c.id)))}>
              {choisis.size === contenus.length ? 'Tout décocher' : 'Tout cocher'}
            </button>
          )}
        </div>

        <div className="admin-field-row">
          <div className="field">
            <label>Classe de destination</label>
            <select value={niveauId} onChange={(e) => setNiveauId(e.target.value)}>
              <option value="">— Choisir —</option>
              {niveaux.map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Matière</label>
            <select value={matiereId} onChange={(e) => setMatiereId(e.target.value)} disabled={!niveauId}>
              <option value="">— Choisir —</option>
              {matieres.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label>Chapitre de destination</label>
          <input list="liste-chapitres-copie" value={chapitreNom} onChange={(e) => setChapitreNom(e.target.value)}
            placeholder="Choisis dans la liste ou écris un nouveau chapitre" disabled={!matiereId} />
          <datalist id="liste-chapitres-copie">{chapitres.map((c) => <option key={c.id} value={c.nom} />)}</datalist>
          {matiereId && chapitreNom.trim() && (
            <p className="adm-help" style={{ marginTop: 6 }}>
              {cible ? 'Chapitre existant : les contenus y seront ajoutés.' : 'Nouveau chapitre : il sera créé.'}
            </p>
          )}
        </div>
        {niveauId && matieres.length === 0 && (
          <p className="adm-help">Cette classe n'a pas encore cette matière : crée-la d'abord (voir le script SQL des matières).</p>
        )}

        {erreur && <p className="error-text">{erreur}</p>}
        <div className="cm-actions">
          <button type="button" className="btn-light" onClick={onClose} disabled={busy}>Annuler</button>
          <button type="button" className="btn-primary" onClick={copier} disabled={busy} style={{ width: 'auto' }}>
            {busy ? 'Copie...' : 'Réutiliser ici'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ResourceList({ niveaux, onEdit, onAddOther }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtreNiveau, setFiltreNiveau] = useState('');
  const [filtreMatiere, setFiltreMatiere] = useState('');
  const [filtreStatut, setFiltreStatut] = useState('');
  const [filtreType, setFiltreType] = useState('');
  const [recherche, setRecherche] = useState('');
  const [fermes, setFermes] = useState({});
  const [menuId, setMenuId] = useState(null);
  const [copie, setCopie] = useState(null);
  const [info, setInfo] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    // par pages : Supabase s'arrête à 1 000 lignes, et il y a plus de contenus que cela
    const { data, error } = await toutesLesLignes(() => supabase
      .from('ressources')
      .select('*, chapitres(id, nom, ordre, matieres(id, nom, ordre, niveaux(id, nom, ordre)))')
      .order('cree_le', { ascending: true }).order('id'));
    if (error) setError(error.message);
    setItems(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  // ferme le menu « ... » au clic ailleurs
  useEffect(() => {
    if (!menuId) return;
    const fermer = () => setMenuId(null);
    document.addEventListener('click', fermer);
    return () => document.removeEventListener('click', fermer);
  }, [menuId]);

  async function toggleStatut(r) {
    setBusyId(r.id);
    const statut = r.statut === 'publie' ? 'brouillon' : 'publie';
    const { error } = await supabase.from('ressources').update({ statut }).eq('id', r.id);
    if (error) setError(error.message);
    else setItems((prev) => prev.map((x) => (x.id === r.id ? { ...x, statut } : x)));
    setBusyId(null);
  }

  async function remove(r) {
    if (!window.confirm(`Supprimer « ${r.titre} » ? Cette action est définitive.`)) return;
    setBusyId(r.id);
    const { error } = await supabase.from('ressources').delete().eq('id', r.id);
    if (error) { setError(error.message); setBusyId(null); return; }
    const chemin = storagePathFromUrl(r.url_fichier);
    if (chemin && !(await fichierPartage(r.url_fichier, r.id))) await supabase.storage.from('ressources').remove([chemin]);
    const cheminC = storagePathFromUrl(r.url_corrige);
    if (cheminC && !(await fichierPartage(r.url_corrige, r.id, 'url_corrige'))) await supabase.storage.from('ressources').remove([cheminC]);
    setItems((prev) => prev.filter((x) => x.id !== r.id));
    setBusyId(null);
  }

  const nomsMatieres = [...new Set(items
    .filter((r) => !filtreNiveau || r.chapitres?.matieres?.niveaux?.id === filtreNiveau)
    .map((r) => r.chapitres?.matieres?.nom).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  const matiereActive = nomsMatieres.includes(filtreMatiere) ? filtreMatiere : '';
  const q = recherche.trim().toLowerCase();
  const horsType = items.filter((r) => {
    const niv = r.chapitres?.matieres?.niveaux?.id;
    if (filtreNiveau && niv !== filtreNiveau) return false;
    if (matiereActive && r.chapitres?.matieres?.nom !== matiereActive) return false;
    if (filtreStatut && r.statut !== filtreStatut) return false;
    if (q && !`${r.titre} ${r.chapitres?.nom || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const visibles = filtreType ? horsType.filter((r) => r.type === filtreType) : horsType;

  // Tri : niveau > matière > chapitre (ordre naturel 1, 2, 10) > type
  const ORDRE_TYPES = ['cours', 'exercice', 'annale', 'revision', 'fiche'];
  const nat = (a, b) => String(a || '').localeCompare(String(b || ''), 'fr', { numeric: true, sensitivity: 'base' });
  const tries = [...visibles].sort((a, b) => {
    const ca = a.chapitres, cb = b.chapitres;
    const ma = ca?.matieres, mb = cb?.matieres;
    const na = ma?.niveaux, nb = mb?.niveaux;
    return ((na?.ordre ?? 0) - (nb?.ordre ?? 0))
      || nat(na?.nom, nb?.nom)
      || ((ma?.ordre ?? 0) - (mb?.ordre ?? 0))
      || nat(ma?.nom, mb?.nom)
      || ((ca?.ordre ?? 0) - (cb?.ordre ?? 0))
      || nat(ca?.nom, cb?.nom)
      || (ORDRE_TYPES.indexOf(a.type) - ORDRE_TYPES.indexOf(b.type))
      || nat(a.titre, b.titre);
  });

  // Regroupement matière > chapitre
  const matieres = [];
  tries.forEach((r) => {
    const chap = r.chapitres;
    const mat = chap?.matieres;
    const cleMat = `${mat?.niveaux?.nom}|${mat?.nom}`;
    let gm = matieres[matieres.length - 1];
    if (!gm || gm.cle !== cleMat) {
      gm = { cle: cleMat, titre: `${mat?.niveaux?.nom || ''} · ${mat?.nom || ''}`, chapitres: [] };
      matieres.push(gm);
    }
    let gc = gm.chapitres[gm.chapitres.length - 1];
    if (!gc || gc.id !== chap?.id) {
      gc = { id: chap?.id || r.id, nom: chap?.nom || 'Sans chapitre', rows: [] };
      gm.chapitres.push(gc);
    }
    gc.rows.push(r);
  });

  const nbPublies = items.filter((r) => r.statut === 'publie').length;
  const tousIds = matieres.flatMap((m) => m.chapitres.map((c) => c.id));
  const toutReplier = () => setFermes(Object.fromEntries(tousIds.map((id) => [id, true])));
  const toutDeplier = () => setFermes({});
  const compte = (t) => horsType.filter((r) => r.type === t).length;

  return (
    <>
      <div className="lc-bar">
        <div className="lc-search">
          <Icon name="search" size={16} />
          <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un titre ou un chapitre" aria-label="Rechercher" />
        </div>
        <select value={filtreNiveau} onChange={(e) => setFiltreNiveau(e.target.value)} aria-label="Filtrer par niveau">
          <option value="">Tous les niveaux</option>
          {niveaux.map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}
        </select>
        <select value={matiereActive} onChange={(e) => setFiltreMatiere(e.target.value)} aria-label="Filtrer par matière">
          <option value="">Toutes les matières</option>
          {nomsMatieres.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <select value={filtreStatut} onChange={(e) => setFiltreStatut(e.target.value)} aria-label="Filtrer par statut">
          <option value="">Tous les statuts</option>
          <option value="publie">Publiés</option>
          <option value="brouillon">Brouillons</option>
        </select>
      </div>

      <div className="lc-pills" role="tablist" aria-label="Filtrer par type">
        <button type="button" className={`lc-pill${filtreType === '' ? ' on' : ''}`} onClick={() => setFiltreType('')}>Tous <b>{horsType.length}</b></button>
        {TYPES.map((t) => (
          <button type="button" key={t.key} className={`lc-pill t-${t.key}${filtreType === t.key ? ' on' : ''}`} onClick={() => setFiltreType(filtreType === t.key ? '' : t.key)}>
            {t.plural} <b>{compte(t.key)}</b>
          </button>
        ))}
      </div>

      {!loading && (
        <div className="lc-resume">
          <span>
            {items.length} contenu{items.length > 1 ? 's' : ''} · {nbPublies} publié{nbPublies > 1 ? 's' : ''} ·{' '}
            {items.length - nbPublies} brouillon{items.length - nbPublies > 1 ? 's' : ''}
          </span>
          {tousIds.length > 1 && (
            <span className="lc-plier">
              <button type="button" onClick={toutDeplier}>Tout déplier</button>
              <button type="button" onClick={toutReplier}>Tout replier</button>
            </span>
          )}
        </div>
      )}

      {info && <p className="success-text">{info}</p>}
      {copie && (
        <CopieModal
          niveaux={niveaux}
          source={copie}
          contenus={items.filter((x) => x.chapitres?.id === copie.chapitres?.id)}
          onClose={() => setCopie(null)}
          onDone={(msg) => { setCopie(null); setInfo(msg); load(); }}
        />
      )}
      {error && <p className="error-text">Erreur : {error}</p>}
      {loading && <p style={{ color: 'var(--ink-soft)' }}>Chargement...</p>}
      {!loading && tries.length === 0 && (
        <div className="empty-box">
          {items.length === 0
            ? "Tu n'as encore rien ajouté. Passe à l'onglet « Ajouter » pour créer ton premier contenu."
            : 'Aucun contenu ne correspond à ce filtre.'}
        </div>
      )}

      {matieres.map((gm) => (
        <section key={gm.cle} className="lc-matiere">
          <h3 className="liste-matiere">{gm.titre}</h3>
          {gm.chapitres.map((gc) => {
            const ferme = !!fermes[gc.id];
            const typesPresents = ORDRE_TYPES.filter((t) => gc.rows.some((r) => r.type === t));
            return (
              <div className="lc-chap" key={gc.id}>
                <button type="button" className="lc-chap-head" aria-expanded={!ferme}
                  onClick={() => setFermes((f) => ({ ...f, [gc.id]: !f[gc.id] }))}>
                  <Icon name="chevron" size={16} className={ferme ? 'lc-chev ferme' : 'lc-chev'} />
                  <span className="lc-chap-nom">{gc.nom}</span>
                  <span className="lc-chap-types">
                    {typesPresents.map((t) => <i key={t} className={`lc-dot t-${t}`} title={TYPES.find((x) => x.key === t)?.label} />)}
                    <em>{gc.rows.length}</em>
                  </span>
                </button>
                {!ferme && gc.rows.map((r) => {
                  const typeInfo = TYPES.find((t) => t.key === r.type);
                  const publie = r.statut === 'publie';
                  const occupe = busyId === r.id;
                  return (
                    <div className="lc-row" key={r.id}>
                      <span className={`lc-type t-${r.type}`}>{typeInfo?.label || r.type}</span>
                      <p className="lc-titre">
                        {aPdf(r) && <Icon name="file" size={14} />}{aVideo(r) && <Icon name="play" size={14} />}
                        <span>{r.titre}</span>
                        {r.acces === 'abonne' && <span className="badge abonne"><Icon name="lock" size={11} /> Abonnés</span>}
                      </p>
                      <span className={`badge ${publie ? 'publie' : 'brouillon'}`}>{publie ? 'Publié' : 'Brouillon'}</span>
                      <div className="lc-actions">
                        <button type="button" className="lc-ico" disabled={occupe} onClick={() => toggleStatut(r)}
                          title={publie ? 'Dépublier (repasser en brouillon)' : 'Publier'} aria-label={publie ? 'Dépublier' : 'Publier'}>
                          <Icon name={publie ? 'eyeOff' : 'eye'} size={16} />
                        </button>
                        <button type="button" className="lc-ico" disabled={occupe} onClick={() => onEdit(r)} title="Modifier" aria-label="Modifier">
                          <Icon name="pencil" size={16} />
                        </button>
                        <div className="lc-menu-wrap">
                          <button type="button" className="lc-ico" aria-label="Plus d'actions" aria-haspopup="menu" aria-expanded={menuId === r.id}
                            onClick={(e) => { e.stopPropagation(); setMenuId(menuId === r.id ? null : r.id); }}>
                            <Icon name="more" size={16} />
                          </button>
                          {menuId === r.id && (
                            <div className="lc-menu" role="menu">
                              <button type="button" role="menuitem" onClick={() => { setMenuId(null); setInfo(''); setCopie(r); }}>
                                <Icon name="link" size={14} /> Réutiliser dans une autre classe
                              </button>
                              <button type="button" role="menuitem" onClick={() => { setMenuId(null); onAddOther(r); }}>
                                <Icon name="plus" size={14} /> Autre type dans ce chapitre
                              </button>
                              <button type="button" role="menuitem" className="danger" disabled={occupe} onClick={() => { setMenuId(null); remove(r); }}>
                                <Icon name="trash" size={14} /> Supprimer
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Élèves : voir les comptes, changer le palier, fixer une date de fin  */
/* ------------------------------------------------------------------ */
const PALIERS = [
  { key: 'gratuit', label: 'Gratuit' },
  { key: 'abonne', label: 'Abonné' },
  { key: 'premium', label: 'Premium' },
];

function dansJours(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function StudentList() {
  const [eleves, setEleves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState('');
  const [brouillons, setBrouillons] = useState({}); // modifications non enregistrées, par élève
  const [busyId, setBusyId] = useState(null);
  const [okId, setOkId] = useState(null);

  useEffect(() => {
    toutesLesLignes(() => supabase.from('profils').select('*').order('cree_le', { ascending: false }).order('id'))
      .then(({ data, error }) => {
        if (error) setError(error.message);
        setEleves(data || []);
        setLoading(false);
      });
  }, []);

  function valeur(e, champ) {
    const b = brouillons[e.id];
    if (b && champ in b) return b[champ];
    return champ === 'palier_jusqu_au' ? (e.palier_jusqu_au || '') : e[champ];
  }

  function modifier(id, champ, v) {
    setOkId(null);
    setBrouillons((prev) => ({ ...prev, [id]: { ...prev[id], [champ]: v } }));
  }

  async function enregistrer(e) {
    const palier = valeur(e, 'palier');
    const jusqu = valeur(e, 'palier_jusqu_au') || null;
    setBusyId(e.id); setError('');
    const { error } = await supabase
      .from('profils').update({ palier, palier_jusqu_au: palier === 'gratuit' ? null : jusqu }).eq('id', e.id);
    setBusyId(null);
    if (error) { setError(error.message); return; }
    setEleves((prev) => prev.map((x) => (x.id === e.id ? { ...x, palier, palier_jusqu_au: palier === 'gratuit' ? null : jusqu } : x)));
    setBrouillons((prev) => { const n = { ...prev }; delete n[e.id]; return n; });
    setOkId(e.id);
  }

  const aujourdhui = new Date().toISOString().slice(0, 10);
  const q = recherche.trim().toLowerCase();
  const visibles = eleves.filter((e) => {
    if (filtre && e.palier !== filtre) return false;
    if (!q) return true;
    return (e.nom_complet || '').toLowerCase().includes(q) || (e.email || '').toLowerCase().includes(q);
  });
  const nb = (p) => eleves.filter((e) => e.palier === p).length;

  return (
    <>
      <div className="admin-filters">
        <input
          type="text" value={recherche} onChange={(e) => setRecherche(e.target.value)}
          placeholder="Nom ou e-mail" aria-label="Chercher un élève"
        />
        <select value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Filtrer par palier">
          <option value="">Tous les paliers</option>
          {PALIERS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
      </div>

      {!loading && (
        <p style={{ fontSize: 13, color: 'var(--ink-soft)', margin: '0 0 12px' }}>
          {eleves.length} élève{eleves.length > 1 ? 's' : ''} : {nb('gratuit')} gratuit, {nb('abonne')} abonné{nb('abonne') > 1 ? 's' : ''}, {nb('premium')} premium
        </p>
      )}

      {error && <p className="error-text">Erreur : {error}</p>}
      {loading && <p style={{ color: 'var(--ink-soft)' }}>Chargement...</p>}
      {!loading && visibles.length === 0 && (
        <div className="empty-box">
          {eleves.length === 0
            ? "Aucun élève pour l'instant. Les comptes apparaissent ici dès qu'un élève s'inscrit."
            : 'Aucun élève ne correspond à cette recherche.'}
        </div>
      )}

      {visibles.map((e) => {
        const palier = valeur(e, 'palier');
        const jusqu = valeur(e, 'palier_jusqu_au');
        const expire = e.palier !== 'gratuit' && e.palier_jusqu_au && e.palier_jusqu_au < aujourdhui;
        const modifie = !!brouillons[e.id];
        return (
          <div className="item-card" key={e.id}>
            <div className="item-top">
              <div>
                <p className="item-title">{e.nom_complet || 'Sans nom'}</p>
                <div className="item-meta">
                  {e.email || 'E-mail inconnu'}
                  <br />
                  Inscrit le {new Date(e.cree_le).toLocaleDateString('fr-FR')}
                </div>
              </div>
              {expire ? (
                <span className="badge brouillon">Expiré</span>
              ) : (
                <span className={`badge ${e.palier === 'gratuit' ? 'brouillon' : 'publie'}`}>
                  {PALIERS.find((p) => p.key === e.palier)?.label}
                </span>
              )}
            </div>

            <div className="student-edit">
              <div className="field">
                <label>Palier</label>
                <select value={palier} onChange={(ev) => modifier(e.id, 'palier', ev.target.value)}>
                  {PALIERS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Valable jusqu'au (facultatif)</label>
                <input type="date" value={jusqu} disabled={palier === 'gratuit'} onChange={(ev) => modifier(e.id, 'palier_jusqu_au', ev.target.value)} />
              </div>
            </div>

            <div className="item-actions">
              <button className="btn-light" disabled={palier === 'gratuit'} onClick={() => modifier(e.id, 'palier_jusqu_au', dansJours(30))}>+ 30 jours</button>
              <button className="btn-light" disabled={palier === 'gratuit'} onClick={() => modifier(e.id, 'palier_jusqu_au', dansJours(365))}>+ 1 an</button>
              <button className="btn-dark" disabled={!modifie || busyId === e.id} onClick={() => enregistrer(e)}>
                {busyId === e.id ? 'Enregistrement...' : 'Enregistrer'}
              </button>
              {okId === e.id && <span className="success-text" style={{ margin: 0, alignSelf: 'center' }}>Enregistré</span>}
            </div>
          </div>
        );
      })}
    </>
  );
}
