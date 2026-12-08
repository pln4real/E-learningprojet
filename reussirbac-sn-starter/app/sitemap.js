import { listePublique, cheminPublic, SITE_URL } from '../lib/annalesPubliques';

export const revalidate = 3600;

// Plan du site pour Google : pages publiques + une page par annale / exercice corrigé
export default async function sitemap() {
  const fixes = ['', '/annales', '/tarifs', '/bibliotheque', '/moyenne', '/contact'].map((p) => ({
    url: `${SITE_URL}${p}`, changeFrequency: 'weekly', priority: p === '' ? 1 : p === '/annales' ? 0.9 : 0.5,
  }));
  const docs = (await listePublique()).map((r) => ({
    url: `${SITE_URL}${cheminPublic(r)}`, lastModified: r.cree_le, changeFrequency: 'monthly', priority: 0.7,
  }));
  return [...fixes, ...docs];
}
