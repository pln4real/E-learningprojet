// Plan de révision personnalisé : calculs purs (aucun accès réseau), testés dans tests/plan.test.mjs.
//
// Entrées :
//   chapitres : [{ id, nom, ordre, matiere_id, matiere_nom, matiere_ordre,
//                  ressources: [{ id, type, titre, verrouille, duree_min }],
//                  quiz: [{ id, titre, verrouille }] }]
//   suivi : { vus: Map(ressource_id -> date ISO), quiz: Map(quiz_id -> { pct, date }),
//             atelier: Map(ressource_id -> { etat, date }) }
//   reglages : { date_examen: 'AAAA-MM-JJ', jours: [0..6] (0 = dimanche), minutes, prioritaires: [matiere_id] }

export const DUREES = { cours: 30, revision: 10, fiche: 10, quiz: 10, exercice: 25, annale: 60 };
export const SEUIL_MAITRISE = 0.7;   // quiz réussi à 70 % ou plus
export const SEUIL_FAIBLE = 0.5;     // quiz sous 50 % : chapitre à revoir
export const JOURS_FINALE = 7;       // les 7 derniers jours de travail : annales et révisions
export const RAPPEL_APRES = 10;      // un chapitre maîtrisé revient après 10 jours sans y toucher
const MIN_PAR_CHAPITRE = 45;         // temps moyen pour apprendre un chapitre (cours + quiz)
const JOUR = 86400000;

// ---------- Dates (jour local, sans heure) ----------
export function jourIso(d = new Date()) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
function versDate(iso) { const [a, m, j] = String(iso).slice(0, 10).split('-').map(Number); return new Date(a, m - 1, j); }
export function ecartJours(de, a) { return Math.round((versDate(a) - versDate(de)) / JOUR); }
function ajouterJours(iso, n) { const d = versDate(iso); d.setDate(d.getDate() + n); return jourIso(d); }
const jourDe = (date) => (date ? jourIso(new Date(date)) : null);

// Jours de travail entre aujourd'hui (compris) et l'examen (non compris)
export function joursDeTravail(aujourdhui, dateExamen, jours) {
  const n = ecartJours(aujourdhui, dateExamen);
  if (n <= 0) return 0;
  const ok = new Set(jours);
  let total = 0;
  for (let i = 0; i < n; i++) if (ok.has(versDate(ajouterJours(aujourdhui, i)).getDay())) total++;
  return total;
}

// ---------- État d'un chapitre ----------
const ESSENTIELS = ['cours', 'revision', 'fiche'];
const PRATIQUE = ['exercice', 'annale'];

function derniereActivite(ch, suivi) {
  let max = null;
  const voir = (d) => { if (d && (!max || d > max)) max = d; };
  ch.ressources.forEach((r) => { voir(jourDe(suivi.vus.get(r.id))); voir(jourDe(suivi.atelier.get(r.id)?.date)); });
  ch.quiz.forEach((q) => voir(jourDe(suivi.quiz.get(q.id)?.date)));
  return max;
}

// Renvoie { statut: 'a_faire' | 'en_cours' | 'maitrise' | 'faible', quizPct, derniere }
export function etatChapitre(ch, suivi) {
  const accessibles = ch.ressources.filter((r) => !r.verrouille);
  const cours = accessibles.filter((r) => r.type === 'cours');
  const essentiels = cours.length ? cours : accessibles.filter((r) => ESSENTIELS.includes(r.type));
  const quizOuverts = ch.quiz.filter((q) => !q.verrouille);
  const pcts = quizOuverts.map((q) => suivi.quiz.get(q.id)?.pct).filter((p) => typeof p === 'number');
  const quizPct = pcts.length ? Math.max(...pcts) : null;
  const evals = accessibles.map((r) => suivi.atelier.get(r.id)?.etat).filter(Boolean);
  const vusEss = essentiels.filter((r) => suivi.vus.has(r.id)).length;
  const commence = accessibles.some((r) => suivi.vus.has(r.id)) || pcts.length > 0 || evals.length > 0;
  const faible = (quizPct !== null && quizPct < SEUIL_FAIBLE) || evals.some((e) => e === 'rate' || e === 'a_revoir');
  const coursFaits = essentiels.length ? vusEss === essentiels.length : commence;
  const quizOk = quizOuverts.length === 0 || (quizPct !== null && quizPct >= SEUIL_MAITRISE);
  const derniere = derniereActivite(ch, suivi);
  let statut = 'a_faire';
  if (faible) statut = 'faible';
  else if (commence && coursFaits && quizOk) statut = 'maitrise';
  else if (commence) statut = 'en_cours';
  return { statut, quizPct, derniere };
}

// ---------- Tâches ----------
function tacheRessource(ch, r, raison) {
  return {
    cle: 'r:' + r.id, type: r.type, titre: r.titre, chapitre_id: ch.id, chapitre: ch.nom, matiere: ch.matiere_nom,
    minutes: r.duree_min || DUREES[r.type] || 20, verrouille: !!r.verrouille, raison,
    lien: `/chapitre/${ch.id}?r=${r.id}`,
  };
}
function tacheQuiz(ch, q, raison) {
  return {
    cle: 'q:' + q.id, type: 'quiz', titre: q.titre, chapitre_id: ch.id, chapitre: ch.nom, matiere: ch.matiere_nom,
    minutes: DUREES.quiz, verrouille: !!q.verrouille, raison, lien: `/chapitre/${ch.id}?quiz=${q.id}`,
  };
}
function tacheAtelier(ch, r, raison) {
  return {
    cle: 'a:' + r.id, type: r.type, titre: r.titre, chapitre_id: ch.id, chapitre: ch.nom, matiere: ch.matiere_nom,
    minutes: r.duree_min || DUREES[r.type] || 25, verrouille: !!r.verrouille, raison,
    lien: `/atelier?chapitre=${ch.id}`,
  };
}

// Une tâche est faite si l'élève l'a faite le jour du programme (ou après)
export function tacheFaite(t, suivi, jour) {
  const id = t.cle.slice(2);
  let d = null;
  if (t.cle.startsWith('r:')) d = suivi.vus.get(id);
  else if (t.cle.startsWith('q:')) d = suivi.quiz.get(id)?.date;
  else if (t.cle.startsWith('a:')) d = suivi.atelier.get(id)?.date;
  const j = jourDe(d);
  return !!j && j >= jour;
}

// Tâches pour APPRENDRE un chapitre : cours pas encore ouverts, résumés, quiz pas encore tenté, un exercice
function tachesApprendre(ch, suivi) {
  const out = [];
  const ouverts = ch.ressources.filter((r) => !r.verrouille);
  ouverts.filter((r) => r.type === 'cours' && !suivi.vus.has(r.id)).forEach((r) => out.push(tacheRessource(ch, r, 'nouveau')));
  ouverts.filter((r) => (r.type === 'revision' || r.type === 'fiche') && !suivi.vus.has(r.id)).slice(0, 1).forEach((r) => out.push(tacheRessource(ch, r, 'nouveau')));
  const q = ch.quiz.find((x) => !x.verrouille && !suivi.quiz.has(x.id)) || ch.quiz.find((x) => !x.verrouille && (suivi.quiz.get(x.id)?.pct ?? 1) < SEUIL_MAITRISE);
  if (q) out.push(tacheQuiz(ch, q, 'nouveau'));
  const ex = ouverts.find((r) => r.type === 'exercice' && !suivi.atelier.has(r.id));
  if (ex) out.push(tacheAtelier(ch, ex, 'nouveau'));
  // Tout est réservé aux abonnés : on montre le premier contenu (cadenas), pour que l'élève sache quoi débloquer
  if (out.length === 0 && ouverts.length === 0) {
    const r = ch.ressources.find((x) => x.type === 'cours') || ch.ressources[0];
    if (r) out.push(tacheRessource(ch, r, 'nouveau'));
  }
  return out;
}

// Tâche pour REVOIR un chapitre : refaire le quiz, sinon un exercice, sinon relire le résumé
function tacheRevoir(ch, suivi, raison) {
  const ouverts = ch.ressources.filter((r) => !r.verrouille);
  const q = ch.quiz.filter((x) => !x.verrouille).sort((a, b) => (suivi.quiz.get(a.id)?.pct ?? 0) - (suivi.quiz.get(b.id)?.pct ?? 0))[0];
  if (q) return tacheQuiz(ch, q, raison);
  const ex = ouverts.find((r) => r.type === 'exercice' && ['rate', 'a_revoir'].includes(suivi.atelier.get(r.id)?.etat))
    || ouverts.find((r) => r.type === 'exercice');
  if (ex) return tacheAtelier(ch, ex, raison);
  const res = ouverts.find((r) => r.type === 'revision' || r.type === 'fiche') || ouverts.find((r) => r.type === 'cours');
  return res ? tacheRessource(ch, res, raison) : null;
}

// ---------- Le programme du jour ----------
export function programmeDuJour({ chapitres, suivi, reglages, aujourdhui = jourIso() }) {
  const budget = Math.max(15, Number(reglages.minutes) || 60);
  const prio = new Set(reglages.prioritaires || []);
  const restants = joursDeTravail(aujourdhui, reglages.date_examen, reglages.jours);
  if (restants <= 0) return [];

  const etats = new Map(chapitres.map((ch) => [ch.id, etatChapitre(ch, suivi)]));
  const finale = restants <= JOURS_FINALE || chapitres.every((ch) => etats.get(ch.id).statut === 'maitrise');
  const taches = [];
  let temps = 0;
  const pris = new Set();
  const ajouter = (t) => {
    if (!t || pris.has(t.cle)) return false;
    if (taches.length > 0 && temps + t.minutes > budget) return false;
    taches.push(t); pris.add(t.cle); temps += t.minutes;
    return true;
  };
  const anciennete = (ch) => { const d = etats.get(ch.id).derniere; return d ? ecartJours(d, aujourdhui) : 999; };

  // 1. Revoir un chapitre faible (matière prioritaire d'abord, puis celui qu'on n'a pas touché depuis longtemps)
  const faibles = chapitres.filter((ch) => etats.get(ch.id).statut === 'faible')
    .sort((a, b) => (prio.has(b.matiere_id) - prio.has(a.matiere_id)) || (anciennete(b) - anciennete(a)));
  const maxRevision = finale ? budget : Math.ceil(budget * 0.35);
  for (const ch of faibles) {
    if (temps >= maxRevision) break;
    if (anciennete(ch) < 1) continue; // déjà travaillé aujourd'hui : on le laisse reposer
    const t = tacheRevoir(ch, suivi, 'a_revoir');
    if (t && temps + t.minutes <= Math.max(maxRevision, t.minutes)) ajouter(t);
  }

  // 2. Dernière ligne droite : une annale (ou un exercice) dans la matière la moins travaillée récemment
  if (finale) {
    const parMatiere = grouperParMatiere(chapitres);
    const matieres = [...parMatiere.values()].sort((a, b) => (prio.has(b.id) - prio.has(a.id)) || (ancienneteMatiere(b, etats, aujourdhui) - ancienneteMatiere(a, etats, aujourdhui)));
    for (const m of matieres) {
      const ch = m.chapitres.find((c) => c.ressources.some((r) => !r.verrouille && r.type === 'annale'))
        || m.chapitres.find((c) => c.ressources.some((r) => !r.verrouille && r.type === 'exercice'));
      if (!ch) continue;
      const r = ch.ressources.find((x) => !x.verrouille && x.type === 'annale') || ch.ressources.find((x) => !x.verrouille && x.type === 'exercice');
      if (ajouter(tacheAtelier(ch, r, 'bac_blanc'))) break;
    }
  }

  // 3. Apprendre : on choisit la matière qui a le plus de retard (plus de chapitres restants,
  //    priorité x2, et plus longtemps sans y travailler), puis son prochain chapitre dans l'ordre du programme
  const parMatiere = grouperParMatiere(chapitres);
  const candidates = [...parMatiere.values()].map((m) => {
    const aFaire = m.chapitres.filter((c) => ['a_faire', 'en_cours'].includes(etats.get(c.id).statut));
    const score = aFaire.length * (prio.has(m.id) ? 2 : 1) * (1 + Math.min(ancienneteMatiere(m, etats, aujourdhui), 14) / 3);
    return { m, aFaire, score };
  }).filter((x) => x.aFaire.length > 0).sort((a, b) => b.score - a.score || a.m.ordre - b.m.ordre);

  for (const { aFaire } of candidates) {
    if (temps >= budget) break;
    const enCours = aFaire.find((c) => etats.get(c.id).statut === 'en_cours');
    const ch = enCours || aFaire[0];
    let ajoute = false;
    for (const t of tachesApprendre(ch, suivi)) {
      if (ajouter(t)) ajoute = true;
      else if (ajoute) break;
      if (t.verrouille) break; // un seul contenu verrouillé par chapitre
    }
  }

  // 4. Rappel espacé : un chapitre maîtrisé pas revu depuis 10 jours (s'il reste du temps)
  if (temps < budget) {
    const rappel = chapitres.filter((ch) => etats.get(ch.id).statut === 'maitrise' && anciennete(ch) >= RAPPEL_APRES)
      .sort((a, b) => anciennete(b) - anciennete(a))[0];
    if (rappel) ajouter(tacheRevoir(rappel, suivi, 'rappel'));
  }
  return taches;
}

function grouperParMatiere(chapitres) {
  const map = new Map();
  [...chapitres].sort((a, b) => (a.matiere_ordre ?? 0) - (b.matiere_ordre ?? 0) || (a.ordre ?? 0) - (b.ordre ?? 0))
    .forEach((ch) => {
      if (!map.has(ch.matiere_id)) map.set(ch.matiere_id, { id: ch.matiere_id, nom: ch.matiere_nom, ordre: ch.matiere_ordre ?? 0, chapitres: [] });
      map.get(ch.matiere_id).chapitres.push(ch);
    });
  return map;
}
function ancienneteMatiere(m, etats, aujourdhui) {
  const dates = m.chapitres.map((c) => etats.get(c.id).derniere).filter(Boolean).sort();
  return dates.length ? ecartJours(dates[dates.length - 1], aujourdhui) : 999;
}

// ---------- Bilan : où en est l'élève, et est-ce que ça passe avant l'examen ? ----------
export function bilanPlan({ chapitres, suivi, reglages, aujourdhui = jourIso() }) {
  const etats = chapitres.map((ch) => ({ ch, ...etatChapitre(ch, suivi) }));
  const compte = (s) => etats.filter((e) => e.statut === s).length;
  const total = chapitres.length;
  const maitrises = compte('maitrise');
  const restants = total - maitrises;
  const joursAvantExamen = ecartJours(aujourdhui, reglages.date_examen);
  const joursTravail = joursDeTravail(aujourdhui, reglages.date_examen, reglages.jours);
  const joursApprentissage = Math.max(0, joursTravail - JOURS_FINALE);
  const capaciteParJour = Math.max(0.2, (Number(reglages.minutes) || 60) / MIN_PAR_CHAPITRE);
  const besoinParJour = restants === 0 ? 0 : restants / Math.max(1, joursApprentissage);
  let rythme = 'large';
  if (joursAvantExamen <= 0) rythme = 'termine';
  else if (restants > 0 && joursApprentissage === 0) rythme = 'serre';
  else if (besoinParJour > capaciteParJour) rythme = 'serre';
  else if (besoinParJour > capaciteParJour * 0.6) rythme = 'juste';
  // Temps par jour qu'il faudrait pour tout voir (arrondi à 15 min)
  const minutesConseillees = restants === 0 ? 0 : Math.min(480, Math.ceil((besoinParJour * MIN_PAR_CHAPITRE) / 15) * 15);

  const parMatiere = [...grouperParMatiere(chapitres).values()].map((m) => {
    const es = etats.filter((e) => e.ch.matiere_id === m.id);
    return {
      id: m.id, nom: m.nom, total: es.length,
      maitrises: es.filter((e) => e.statut === 'maitrise').length,
      enCours: es.filter((e) => e.statut === 'en_cours').length,
      faibles: es.filter((e) => e.statut === 'faible').map((e) => ({ id: e.ch.id, nom: e.ch.nom })),
    };
  });
  return {
    total, maitrises, restants, faibles: compte('faible'), enCours: compte('en_cours'),
    joursAvantExamen, joursTravail, rythme, minutesConseillees, parMatiere,
  };
}

// Les 7 prochains jours : jour de travail ou de repos, et jours déjà travaillés
export function semaine({ suivi, reglages, aujourdhui = jourIso() }) {
  const actifs = new Set();
  suivi.vus.forEach((d) => actifs.add(jourDe(d)));
  suivi.quiz.forEach((x) => actifs.add(jourDe(x.date)));
  suivi.atelier.forEach((x) => actifs.add(jourDe(x.date)));
  const ok = new Set(reglages.jours);
  const lundi = ajouterJours(aujourdhui, -((versDate(aujourdhui).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const j = ajouterJours(lundi, i);
    return { jour: j, travail: ok.has(versDate(j).getDay()), fait: actifs.has(j), aujourdhui: j === aujourdhui, passe: j < aujourdhui };
  });
}
