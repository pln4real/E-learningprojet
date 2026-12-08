import Link from 'next/link';
import SiteShell from '../components/SiteShell';
import { SITE } from '../../lib/site';
import { listePublique, cheminPublic, sansNumero, LIBELLE, SITE_URL } from '../../lib/annalesPubliques';

export const revalidate = 3600; // la liste est refaite au plus une fois par heure

export const metadata = {
  title: `Annales et exercices corrigés du Bac (Sénégal) | ${SITE.nom}`,
  description: 'Annales et exercices corrigés pour le Bac au Sénégal : Terminale S2 et L2, mathématiques, SVT, physique-chimie, français, philosophie, histoire-géographie. Énoncés en accès libre.',
  alternates: { canonical: `${SITE_URL}/annales` },
  openGraph: { title: 'Annales et exercices corrigés du Bac', description: 'Tous les sujets corrigés, classés par classe et par matière.', url: `${SITE_URL}/annales`, siteName: SITE.nom, locale: 'fr_SN', type: 'website' },
};

const nat = (a, b) => String(a || '').localeCompare(String(b || ''), 'fr', { numeric: true, sensitivity: 'base' });

export default async function Annales() {
  const liste = await listePublique();
  // Regroupement classe > matière, triés comme dans l'application
  const classes = new Map();
  liste.forEach((r) => {
    const m = r.chapitres.matieres, n = m.niveaux;
    const c = classes.get(n.id) || { n, matieres: new Map() };
    const g = c.matieres.get(m.id) || { m, docs: [] };
    g.docs.push(r); c.matieres.set(m.id, g); classes.set(n.id, c);
  });
  const triees = [...classes.values()].sort((a, b) => (a.n.ordre ?? 0) - (b.n.ordre ?? 0) || nat(a.n.nom, b.n.nom));

  return (
    <SiteShell>
      <main className="lp-wrap an">
        <nav className="an-fil" aria-label="Fil d'Ariane"><Link href="/">Accueil</Link> › <span>Annales corrigées</span></nav>
        <h1 className="an-titre">Annales et exercices corrigés du Bac</h1>
        <p className="an-chapo">
          {liste.length} sujets classés par classe et par matière. Les énoncés sont en accès libre ; crée ton compte gratuit pour voir les corrigés détaillés et t'entraîner dans l'Atelier.
        </p>
        {!triees.length && <p className="an-vide">Les sujets arrivent bientôt.</p>}
        {triees.map(({ n, matieres }) => (
          <section key={n.id} className="an-classe">
            <h2>{n.nom}</h2>
            {[...matieres.values()].sort((a, b) => (a.m.ordre ?? 0) - (b.m.ordre ?? 0) || nat(a.m.nom, b.m.nom)).map(({ m, docs }) => (
              <div key={m.id} className="an-matiere">
                <h3>{m.nom} <span>{docs.length}</span></h3>
                <ul className="an-liste">
                  {docs.sort((a, b) => (a.chapitres.ordre ?? 0) - (b.chapitres.ordre ?? 0) || nat(a.chapitres.nom, b.chapitres.nom) || nat(a.titre, b.titre)).map((r) => (
                    <li key={r.id}>
                      <Link href={cheminPublic(r)}>
                        <b>{sansNumero(r.chapitres.nom)}</b>
                        <span>{r.titre}</span>
                      </Link>
                      <em className={`an-type an-${r.type}`}>{LIBELLE[r.type]}</em>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </main>
    </SiteShell>
  );
}
