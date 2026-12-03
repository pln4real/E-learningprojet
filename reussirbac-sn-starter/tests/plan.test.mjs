// Tests du calcul du plan de révision. Lancer depuis reussirbac-sn-starter :
//   node --experimental-detect-module --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { programmeDuJour, bilanPlan, etatChapitre, joursDeTravail, tacheFaite, semaine } from '../lib/plan.js';

const LUNDI = '2027-03-01'; // un lundi
const tousLesJours = [0, 1, 2, 3, 4, 5, 6];

function chap(id, matiere, ordre, { cours = 1, quiz = 1, exercice = 1, verrouille = false, annale = 0 } = {}) {
  const ressources = [];
  for (let i = 0; i < cours; i++) ressources.push({ id: `${id}-c${i}`, type: 'cours', titre: `Cours ${id}`, verrouille });
  for (let i = 0; i < exercice; i++) ressources.push({ id: `${id}-e${i}`, type: 'exercice', titre: `Exo ${id}`, verrouille });
  for (let i = 0; i < annale; i++) ressources.push({ id: `${id}-a${i}`, type: 'annale', titre: `Annale ${id}`, verrouille, duree_min: 120 });
  return {
    id, nom: `Chapitre ${id}`, ordre, matiere_id: matiere, matiere_nom: matiere.toUpperCase(), matiere_ordre: matiere === 'maths' ? 1 : 2,
    ressources, quiz: Array.from({ length: quiz }, (_, i) => ({ id: `${id}-q${i}`, titre: `Quiz ${id}`, verrouille })),
  };
}
const vide = () => ({ vus: new Map(), quiz: new Map(), atelier: new Map() });
const reglages = (x = {}) => ({ date_examen: '2027-07-01', jours: [1, 2, 3, 4, 5, 6], minutes: 60, prioritaires: [], ...x });

test('jours de travail : seulement les jours choisis, examen exclu', () => {
  assert.equal(joursDeTravail(LUNDI, '2027-03-08', [1, 3, 5]), 3);      // lun, mer, ven
  assert.equal(joursDeTravail(LUNDI, '2027-03-08', tousLesJours), 7);
  assert.equal(joursDeTravail(LUNDI, LUNDI, tousLesJours), 0);
  assert.equal(joursDeTravail(LUNDI, '2027-02-01', tousLesJours), 0);  // examen passé
});

test('état d\'un chapitre', () => {
  const ch = chap('m1', 'maths', 1);
  const s = vide();
  assert.equal(etatChapitre(ch, s).statut, 'a_faire');
  s.vus.set('m1-c0', '2027-02-27T10:00:00Z');
  assert.equal(etatChapitre(ch, s).statut, 'en_cours');               // cours lu, quiz pas fait
  s.quiz.set('m1-q0', { pct: 0.8, date: '2027-02-28T10:00:00Z' });
  assert.equal(etatChapitre(ch, s).statut, 'maitrise');
  s.quiz.set('m1-q0', { pct: 0.3, date: '2027-02-28T10:00:00Z' });
  assert.equal(etatChapitre(ch, s).statut, 'faible');
  s.quiz.set('m1-q0', { pct: 0.8, date: '2027-02-28T10:00:00Z' });
  s.atelier.set('m1-e0', { etat: 'rate', date: '2027-02-28T10:00:00Z' });
  assert.equal(etatChapitre(ch, s).statut, 'faible');                 // exercice raté à l'atelier
});

test('débutant : commence par le premier chapitre, dans le temps choisi', () => {
  const chapitres = [chap('m1', 'maths', 1), chap('m2', 'maths', 2), chap('p1', 'physique', 1)];
  const p = programmeDuJour({ chapitres, suivi: vide(), reglages: reglages({ minutes: 45 }), aujourdhui: LUNDI });
  assert.ok(p.length >= 1);
  assert.equal(p[0].cle, 'r:m1-c0');                                   // cours du chapitre 1 de maths
  assert.ok(p.reduce((t, x) => t + x.minutes, 0) <= 45);
  assert.ok(!p.some((t) => t.chapitre_id === 'm2'));                   // pas de chapitre 2 avant le 1
});

test('matière prioritaire choisie en premier', () => {
  const chapitres = [chap('m1', 'maths', 1), chap('p1', 'physique', 1)];
  const p = programmeDuJour({ chapitres, suivi: vide(), reglages: reglages({ minutes: 30, prioritaires: ['physique'] }), aujourdhui: LUNDI });
  assert.equal(p[0].chapitre_id, 'p1');
});

test('chapitre faible : revu en premier (quiz à refaire)', () => {
  const chapitres = [chap('m1', 'maths', 1), chap('m2', 'maths', 2)];
  const s = vide();
  s.vus.set('m1-c0', '2027-02-20T10:00:00Z');
  s.quiz.set('m1-q0', { pct: 0.25, date: '2027-02-20T10:00:00Z' });
  const p = programmeDuJour({ chapitres, suivi: s, reglages: reglages(), aujourdhui: LUNDI });
  assert.equal(p[0].cle, 'q:m1-q0');
  assert.equal(p[0].raison, 'a_revoir');
  assert.ok(p.some((t) => t.chapitre_id === 'm2' && t.raison === 'nouveau'));  // et on avance quand même
});

test('chapitre en cours : on termine ce qui manque (le quiz), sans relire le cours', () => {
  const chapitres = [chap('m1', 'maths', 1), chap('m2', 'maths', 2)];
  const s = vide();
  s.vus.set('m1-c0', '2027-02-27T10:00:00Z');
  const p = programmeDuJour({ chapitres, suivi: s, reglages: reglages({ minutes: 15 }), aujourdhui: LUNDI });
  assert.equal(p[0].cle, 'q:m1-q0');
});

test('contenu réservé aux abonnés : une seule tâche avec cadenas par chapitre', () => {
  const chapitres = [chap('m1', 'maths', 1, { verrouille: true })];
  const p = programmeDuJour({ chapitres, suivi: vide(), reglages: reglages(), aujourdhui: LUNDI });
  assert.equal(p.length, 1);
  assert.equal(p[0].verrouille, true);
});

test('dernière semaine : une annale au programme', () => {
  const chapitres = [chap('m1', 'maths', 1, { annale: 1 }), chap('p1', 'physique', 1)];
  const p = programmeDuJour({ chapitres, suivi: vide(), reglages: reglages({ date_examen: '2027-03-05', minutes: 180 }), aujourdhui: LUNDI });
  assert.ok(p.some((t) => t.raison === 'bac_blanc' && t.cle === 'a:m1-a0'));
});

test('examen passé ou jour de l\'examen : rien au programme', () => {
  const chapitres = [chap('m1', 'maths', 1)];
  assert.deepEqual(programmeDuJour({ chapitres, suivi: vide(), reglages: reglages({ date_examen: LUNDI }), aujourdhui: LUNDI }), []);
});

test('rappel espacé d\'un chapitre maîtrisé depuis longtemps', () => {
  const chapitres = [chap('m1', 'maths', 1)];
  const s = vide();
  s.vus.set('m1-c0', '2027-02-01T10:00:00Z');
  s.quiz.set('m1-q0', { pct: 0.9, date: '2027-02-01T10:00:00Z' });
  s.atelier.set('m1-e0', { etat: 'reussi', date: '2027-02-01T10:00:00Z' });
  const p = programmeDuJour({ chapitres, suivi: s, reglages: reglages(), aujourdhui: LUNDI });
  assert.ok(p.some((t) => t.raison === 'rappel' && t.cle === 'q:m1-q0'));   // refaire le quiz
  assert.ok(p.some((t) => t.raison === 'bac_blanc'));                       // tout est maîtrisé : entraînement
});

test('tâche faite : seulement si faite le jour du programme ou après', () => {
  const s = vide();
  s.vus.set('x', '2027-02-27T10:00:00Z');
  assert.equal(tacheFaite({ cle: 'r:x' }, s, LUNDI), false);
  s.vus.set('x', `${LUNDI}T12:00:00`);
  assert.equal(tacheFaite({ cle: 'r:x' }, s, LUNDI), true);
  s.quiz.set('q', { pct: 1, date: `${LUNDI}T12:00:00` });
  assert.equal(tacheFaite({ cle: 'q:q' }, s, LUNDI), true);
});

test('bilan : rythme serré si trop de chapitres pour le temps restant', () => {
  const chapitres = Array.from({ length: 40 }, (_, i) => chap('m' + i, 'maths', i));
  const serre = bilanPlan({ chapitres, suivi: vide(), reglages: reglages({ date_examen: '2027-03-20', minutes: 30 }), aujourdhui: LUNDI });
  assert.equal(serre.rythme, 'serre');
  assert.ok(serre.minutesConseillees > 30);
  const large = bilanPlan({ chapitres, suivi: vide(), reglages: reglages({ minutes: 120 }), aujourdhui: LUNDI });
  assert.equal(large.rythme, 'large');
  assert.equal(large.total, 40);
  assert.equal(large.restants, 40);
});

test('semaine : du lundi au dimanche, jours travaillés marqués', () => {
  const s = vide();
  s.vus.set('x', `${LUNDI}T09:00:00`);
  const sem = semaine({ suivi: s, reglages: reglages({ jours: [1, 3] }), aujourdhui: '2027-03-03' });
  assert.equal(sem.length, 7);
  assert.equal(sem[0].jour, LUNDI);
  assert.equal(sem[0].fait, true);
  assert.equal(sem[2].aujourdhui, true);
  assert.deepEqual(sem.map((j) => j.travail), [true, false, true, false, false, false, false]);
});
