// Plan de révision : lecture des données dans Supabase (contenus de la classe + ce que l'élève a fait).
// Les calculs sont dans plan.js.
import { programmeDuJour, jourIso } from './plan';

export async function lireReglages(supabase, userId) {
  const { data, error } = await supabase.from('plan_revision').select('*').eq('user_id', userId).maybeSingle();
  if (error) return { erreur: error };
  return { reglages: data };
}

// Chapitres de la classe qui ont au moins un contenu publié (lisible ou réservé aux abonnés)
export async function lireChapitres(supabase, niveauId) {
  const [lus, verrou] = await Promise.all([
    supabase.from('chapitres')
      .select('id, nom, ordre, matiere_id, matieres!inner(id, nom, ordre, niveau_id), ressources(id, type, titre, statut, duree_min), quiz(id, titre, statut)')
      .eq('matieres.niveau_id', niveauId),
    supabase.rpc('plan_verrouilles', { p_niveau: niveauId }),
  ]);
  if (lus.error) throw lus.error;
  const verrouilles = Array.isArray(verrou.data) ? verrou.data : [];
  return (lus.data || []).map((c) => {
    const ressources = (c.ressources || []).filter((r) => r.statut === 'publie').map((r) => ({ ...r, verrouille: false }));
    const quiz = (c.quiz || []).filter((q) => q.statut === 'publie').map((q) => ({ ...q, verrouille: false }));
    verrouilles.filter((v) => v.chapitre_id === c.id).forEach((v) => {
      if (v.genre === 'quiz') { if (!quiz.some((q) => q.id === v.id)) quiz.push({ id: v.id, titre: v.titre, verrouille: true }); }
      else if (!ressources.some((r) => r.id === v.id)) ressources.push({ id: v.id, type: v.type, titre: v.titre, duree_min: v.duree_min, verrouille: true });
    });
    return {
      id: c.id, nom: c.nom, ordre: c.ordre ?? 0,
      matiere_id: c.matiere_id, matiere_nom: c.matieres?.nom || '', matiere_ordre: c.matieres?.ordre ?? 0,
      ressources, quiz,
    };
  }).filter((c) => c.ressources.length > 0 || c.quiz.length > 0);
}

// Ce que l'élève a fait : cours ouverts, quiz (meilleur score), atelier (dernière évaluation)
export async function lireSuivi(supabase, userId) {
  const [prog, res, ev] = await Promise.all([
    supabase.from('progression_utilisateur').select('ressource_id, vu, vu_le').eq('user_id', userId),
    supabase.from('quiz_resultats').select('quiz_id, score, total, fait_le').eq('user_id', userId),
    lireEvaluations(supabase, userId),
  ]);
  const vus = new Map();
  (prog.data || []).filter((p) => p.vu).forEach((p) => vus.set(p.ressource_id, p.vu_le));
  const quiz = new Map();
  (res.data || []).forEach((r) => {
    if (!r.total) return;
    const pct = r.score / r.total;
    const avant = quiz.get(r.quiz_id);
    quiz.set(r.quiz_id, {
      pct: Math.max(pct, avant?.pct ?? 0),
      date: !avant || r.fait_le > avant.date ? r.fait_le : avant.date,
    });
  });
  const atelier = new Map();
  ev.forEach((e) => {
    const id = e.ressource_id || e.exercices?.ressource_id;
    if (!id) return;
    const avant = atelier.get(id);
    if (!avant || e.maj > avant.date) atelier.set(id, { etat: e.etat, date: e.maj });
  });
  return { vus, quiz, atelier };
}

async function lireEvaluations(supabase, userId) {
  // Avec la découpe en exercices (script 23), sinon sans
  for (const sel of ['ressource_id, etat, maj, exercices(ressource_id)', 'ressource_id, etat, maj']) {
    const r = await supabase.from('atelier_evaluations').select(sel).eq('user_id', userId);
    if (!r.error) return r.data || [];
  }
  return [];
}

// Programme du jour : le même toute la journée (gardé dans la base), recalculé le lendemain
export async function programmeGarde(supabase, reglages, chapitres, suivi, { recalculer = false } = {}) {
  const aujourdhui = jourIso();
  if (!recalculer && reglages.jour_du_programme === aujourdhui && Array.isArray(reglages.programme)) {
    return { taches: reglages.programme, jour: aujourdhui };
  }
  const taches = programmeDuJour({ chapitres, suivi, reglages, aujourdhui });
  await supabase.from('plan_revision').update({ jour_du_programme: aujourdhui, programme: taches }).eq('user_id', reglages.user_id);
  return { taches, jour: aujourdhui };
}
