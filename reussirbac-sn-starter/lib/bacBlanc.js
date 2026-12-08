// Bac blanc national : petites fonctions partagées par les pages (sans React).

// Date montrée aux élèves tant qu'aucun Bac blanc n'est programmé dans l'admin.
export const DEBLOCAGE_PAR_DEFAUT = '2027-04-01';

export const MESSAGES = {
  non_connecte: 'Connecte-toi pour composer.',
  bac_blanc_ferme: 'Les épreuves ne sont pas ouvertes en ce moment.',
  reserve_abonnes: 'Ce Bac blanc est réservé aux abonnés.',
  lycee_requis: 'Choisis d\'abord ton lycée (pour le classement par lycée).',
  deja_compose: 'Tu as déjà composé cette épreuve : une seule copie par élève.',
  temps_ecoule: 'Le temps est écoulé : ta copie a été ramassée.',
  copie_inconnue: 'Copie introuvable.',
  epreuve_inconnue: 'Épreuve introuvable.',
  resultats_pas_encore: 'Les résultats sont publiés à la fermeture des épreuves.',
  trop_de_propositions: 'Tu as déjà proposé 3 lycées : attends qu\'ils soient vérifiés.',
  nom_trop_court: 'Écris le nom complet du lycée.',
  lycee_inconnu: 'Ce lycée n\'est pas dans la liste.',
};

export function messageErreur(error, defaut = 'Une erreur est survenue. Vérifie ta connexion, puis réessaie.') {
  const t = `${error?.message || ''} ${error?.details || ''}`;
  const cle = Object.keys(MESSAGES).find((k) => t.includes(k));
  return cle ? MESSAGES[cle] : defaut;
}

// Écart entre l'horloge du téléphone et celle du serveur (ms), pour un chrono juste
export function decalage(maintenantServeur) {
  const s = Date.parse(maintenantServeur);
  return Number.isFinite(s) ? s - Date.now() : 0;
}

// "1 h 05 min 12 s" -> format court pour le chrono : 1:05:12 ou 05:12
export function chrono(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

// Compte à rebours lisible : "dans 12 jours", "dans 3 h 20", "dans 8 min"
export function dans(ms) {
  if (ms <= 0) return 'maintenant';
  const min = Math.ceil(ms / 60000);
  if (min < 60) return `dans ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `dans ${h} h${min % 60 ? ' ' + String(min % 60).padStart(2, '0') : ''}`;
  return `dans ${Math.round(h / 24)} jours`;
}

export function dateHeure(iso) {
  try {
    return new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  } catch (e) { return iso; }
}

export function dateLongue(iso) {
  try { return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return iso; }
}

export function duree(min) {
  const m = Number(min) || 0;
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}` : `${m} min`;
}

export function note(n) {
  return n === null || n === undefined ? '-' : String(Number(n).toFixed(2)).replace(/\.?0+$/, '').replace('.', ',');
}

// Nombre de questions répondues dans une copie
export function nbRepondues(reponses, questions) {
  const ids = new Set((questions || []).map((q) => q.id));
  return Object.keys(reponses || {}).filter((k) => ids.has(k)).length;
}

// Lecture du fichier de questions importé par l'admin :
// { "questions": [ { "enonce": "...", "options": ["..", ".."], "bonne": "B", "explication": "...", "points": 1 } ] }
const LETTRES = ['A', 'B', 'C', 'D'];
export function analyserQuestions(data) {
  const liste = Array.isArray(data) ? data : data?.questions;
  if (!Array.isArray(liste) || !liste.length) return { questions: [], problemes: ['Aucune question trouvée : le fichier doit contenir une liste « questions ».'] };
  const problemes = [];
  const questions = [];
  liste.forEach((x, i) => {
    const options = Array.isArray(x?.options) ? x.options.map((o) => String(o ?? '').trim()) : [];
    const enonce = String(x?.enonce ?? '').trim();
    let bonne = -1;
    if (typeof x?.bonne === 'number') bonne = Number.isInteger(x.bonne) && x.bonne >= 0 && x.bonne < options.length ? x.bonne : -1;
    else {
      const s = String(x?.bonne ?? '').trim().toUpperCase();
      const k = LETTRES.indexOf(s.charAt(0));
      bonne = s.length <= 2 && k >= 0 && k < options.length ? k : -1;
    }
    const points = x?.points === undefined || x?.points === null || x?.points === '' ? 1 : Number(x.points);
    if (!enonce) return problemes.push(`Question ${i + 1} : énoncé vide (ignorée).`);
    if (options.length < 2 || options.length > 4 || options.some((o) => !o)) return problemes.push(`Question ${i + 1} : il faut 2 à 4 réponses non vides (ignorée).`);
    if (bonne < 0) return problemes.push(`Question ${i + 1} : bonne réponse illisible (ignorée).`);
    if (!(points > 0 && points <= 100)) return problemes.push(`Question ${i + 1} : points invalides (ignorée).`);
    questions.push({ enonce, options, bonne_reponse: bonne, explication: String(x?.explication ?? '').trim() || null, points });
  });
  return { questions, problemes };
}
