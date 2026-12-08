// Pages publiques « annales et exercices corrigés » (pour Google) : lecture des données côté SERVEUR uniquement.
// Ne jamais importer dans un composant client (utilise la clé serveur quand elle existe).
import { createClient } from '@supabase/supabase-js';
import { serviceClient } from './serveur';
import { toutesLesLignes } from './lignes';
import { cheminStockage } from './media';

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://reussirbac-sn.vercel.app').replace(/\/$/, '');
export const TYPES_PUBLICS = ['annale', 'exercice'];
export const LIBELLE = { annale: 'Annale corrigée', exercice: 'Exercices corrigés' };

const CHAMPS = 'id, titre, type, acces, url_fichier, decoupe, chapitre_id, cree_le, chapitres(id, nom, ordre, matieres(id, nom, ordre, niveaux(id, nom, ordre)))';

// Clé serveur si elle est configurée (on voit aussi les titres des contenus réservés aux abonnés),
// sinon la clé publique (contenus gratuits seulement). Aucune des deux n'est envoyée au navigateur.
function client() {
  try { return serviceClient(); } catch (e) {
    return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  }
}

// « 9. La décolonisation en Afrique noire » -> « La décolonisation en Afrique noire »
export const sansNumero = (t) => String(t || '').replace(/^\s*\d+\s*[.)\-–]\s*/, '').trim();

export function slugifier(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/['’]/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90).replace(/-+$/, '');
}

// Adresse lisible et stable : classe, matière, chapitre, titre, puis le début de l'identifiant
export function slugDe(r) {
  const m = r.chapitres?.matieres;
  return `${slugifier(`${m?.niveaux?.nom || ''} ${m?.nom || ''} ${sansNumero(r.chapitres?.nom)} ${r.titre}`)}-${r.id.slice(0, 8)}`;
}

export const cheminPublic = (r) => `/annales/${slugDe(r)}`;

export async function listePublique() {
  const { data } = await toutesLesLignes(() => client().from('ressources').select(CHAMPS)
    .eq('statut', 'publie').in('type', TYPES_PUBLICS).not('url_fichier', 'is', null)
    .order('cree_le').order('id'));
  return (data || []).filter((r) => r.chapitres?.matieres?.niveaux);
}

// Retrouve un contenu à partir de la fin de son adresse (8 premiers caractères de l'identifiant)
export async function trouverParSlug(slug) {
  const p = String(slug || '').slice(-8);
  if (!/^[0-9a-f]{8}$/.test(p)) return null;
  const { data } = await client().from('ressources').select(CHAMPS)
    .eq('statut', 'publie').in('type', TYPES_PUBLICS).not('url_fichier', 'is', null)
    .gte('id', `${p}-0000-0000-0000-000000000000`).lte('id', `${p}-ffff-ffff-ffff-ffffffffffff`)
    .limit(1);
  const r = data && data[0];
  return r && r.chapitres?.matieres?.niveaux ? r : null;
}

export async function exercicesDe(id) {
  const { data } = await client().from('exercices').select('numero, titre, segments').eq('ressource_id', id).order('numero');
  return data || [];
}

// ---------------------------------------------------------------------------
// Texte des ÉNONCÉS seulement (jamais le corrigé) : les zones d'énoncé viennent du découpage de l'Atelier.
// Un PDF scanné (images) ne donne aucun texte : la page s'affiche alors sans.
async function pdfjsServeur() {
  // Le « worker » de pdf.js est chargé ici explicitement : sinon Vercel ne l'embarque pas
  // et pdf.js échoue en cherchant le fichier au moment de lire le PDF.
  if (!globalThis.pdfjsWorker) {
    const w = await import('pdfjs-dist/legacy/build/pdf.worker.js');
    globalThis.pdfjsWorker = w.default || w;
  }
  const m = await import('pdfjs-dist/legacy/build/pdf.js');
  return m.default || m;
}

function enParagraphes(lignes) {
  const out = [];
  lignes.forEach((t) => {
    const prec = out[out.length - 1];
    const nouveau = !prec || /[.?!:»]$/.test(prec) || /^(\d+\s*[.)°-]|[a-hA-H]\s*[).]|[-•–·]|Document|DOCUMENT|Texte|TEXTE)/.test(t);
    if (nouveau) out.push(t); else out[out.length - 1] = `${prec} ${t}`;
  });
  return out;
}

export async function enoncesTexte(ressource, exercices, max = 20000) {
  const chemin = cheminStockage(ressource.url_fichier);
  if (!chemin || !exercices.length) return [];
  try {
    const { data: blob, error } = await client().storage.from('ressources').download(chemin);
    if (error || !blob) return [];
    return await texteDesZones(new Uint8Array(await blob.arrayBuffer()), exercices, max);
  } catch (err) {
    console.error('enoncesTexte', ressource.id, err && err.message);
    return [];
  }
}

// Texte des zones d'énoncé d'un PDF (octets), exercice par exercice, en paragraphes
export async function texteDesZones(octets, exercices, max = 20000) {
    const pdfjs = await pdfjsServeur();
    const pdf = await pdfjs.getDocument({ data: octets, disableFontFace: true, isEvalSupported: false, verbosity: 0 }).promise;
    const pages = new Map();
    const lignesPage = async (p) => {
      if (pages.has(p)) return pages.get(p);
      const page = await pdf.getPage(p);
      const { width: W, height: H } = page.getViewport({ scale: 1 });
      const g = new Map();
      (await page.getTextContent()).items.forEach((it) => {
        if (!it.str || !it.str.trim()) return;
        const k = Math.round(it.transform[5] / 3);
        const l = g.get(k) || { haut: (H - it.transform[5] - (it.height || 10) * 0.9) / H, items: [] };
        l.items.push({ x: it.transform[4] / W, s: it.str });
        g.set(k, l);
      });
      const lignes = [...g.values()].map((l) => ({ haut: l.haut, items: l.items.sort((a, b) => a.x - b.x) })).sort((a, b) => a.haut - b.haut);
      pages.set(p, lignes);
      return lignes;
    };
    let total = 0;
    const res = [];
    for (const e of exercices) {
      const lignes = [];
      for (const s of (e.segments || []).filter((x) => x.d === 's' && x.p <= pdf.numPages)) {
        for (const l of await lignesPage(s.p)) {
          if (l.haut < s.y0 - 0.003 || l.haut >= s.y1 - 0.006) continue;
          const items = s.x0 === undefined ? l.items : l.items.filter((i) => i.x >= s.x0 - 0.01 && i.x < s.x1);
          const t = items.map((i) => i.s).join(' ')
            .replace(/\u001c/g, 'fi').replace(/\u001d/g, 'fl').replace(/[\u0000-\u001f]/g, ' ') // ligatures « fi », « fl » de certains PDF
            .replace(/\s+/g, ' ').trim();
          if (t) lignes.push(t);
        }
      }
      let paras = enParagraphes(lignes);
      const n = paras.join(' ').length;
      if (total + n > max) paras = paras.slice(0, Math.max(1, Math.floor(paras.length * (max - total) / Math.max(n, 1))));
      total += Math.min(n, max - total);
      res.push({ numero: e.numero, titre: e.titre, paragraphes: paras });
      if (total >= max) break;
    }
    return res;
}
