import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import SiteShell from '../../components/SiteShell';
import BoutonCorrige from '../BoutonCorrige';
import { SITE } from '../../../lib/site';
import {
  trouverParSlug, slugDe, cheminPublic, exercicesDe, enoncesTexte, listePublique, sansNumero, LIBELLE, SITE_URL,
} from '../../../lib/annalesPubliques';

// Page faite à la première visite puis gardée un jour (aucun calcul au moment de la mise en ligne)
export const revalidate = 86400;
export const dynamicParams = true;
export async function generateStaticParams() { return []; }

async function charger(slug) {
  const r = await trouverParSlug(slug);
  if (!r) return null;
  const exercices = await exercicesDe(r.id);
  return { r, exercices };
}

function infos(r, nbEx) {
  const m = r.chapitres.matieres, niveau = m.niveaux.nom;
  const chap = sansNumero(r.chapitres.nom);
  const type = LIBELLE[r.type];
  return {
    m, niveau, chap, type,
    titre: `${chap} : ${type.toLowerCase()} ${m.nom} ${niveau}`,
    description: `${type} de ${m.nom} (${niveau}, Bac Sénégal) sur « ${chap} »${nbEx > 1 ? ` : ${nbEx} exercices` : ''}. Énoncés en accès libre, corrigé détaillé sur ${SITE.nom}.`,
  };
}

export async function generateMetadata({ params }) {
  const d = await charger(params.slug);
  if (!d) return { title: `Sujet introuvable | ${SITE.nom}`, robots: { index: false } };
  const i = infos(d.r, d.exercices.length);
  const url = `${SITE_URL}${cheminPublic(d.r)}`;
  return {
    title: `${i.titre} | ${SITE.nom}`,
    description: i.description,
    alternates: { canonical: url },
    openGraph: { title: i.titre, description: i.description, url, siteName: SITE.nom, locale: 'fr_SN', type: 'article' },
  };
}

export default async function PageAnnale({ params }) {
  const d = await charger(params.slug);
  if (!d) notFound();
  const { r, exercices } = d;
  if (params.slug !== slugDe(r)) permanentRedirect(cheminPublic(r)); // ancienne adresse ou titre modifié

  const i = infos(r, exercices.length);
  const reserve = r.acces !== 'gratuit';
  const chemin = `/chapitre/${r.chapitre_id}?r=${r.id}`;
  const enonces = await enoncesTexte(r, exercices);
  const voisins = (await listePublique())
    .filter((x) => x.id !== r.id && x.chapitres.matieres.id === i.m.id)
    .sort((a, b) => (a.chapitre_id === r.chapitre_id ? -1 : 0) - (b.chapitre_id === r.chapitre_id ? -1 : 0))
    .slice(0, 8);
  const libelleCorrige = reserve ? 'Voir le corrigé (abonnés)' : 'Voir le corrigé gratuitement';

  const jsonld = [
    {
      '@context': 'https://schema.org', '@type': 'LearningResource',
      name: i.titre, description: i.description, inLanguage: 'fr',
      educationalLevel: i.niveau, about: i.m.nom, learningResourceType: r.type === 'annale' ? 'Annale' : 'Exercice',
      isAccessibleForFree: !reserve, url: `${SITE_URL}${cheminPublic(r)}`,
      provider: { '@type': 'Organization', name: SITE.nom, url: SITE_URL },
    },
    {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Accueil', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Annales corrigées', item: `${SITE_URL}/annales` },
        { '@type': 'ListItem', position: 3, name: i.chap, item: `${SITE_URL}${cheminPublic(r)}` },
      ],
    },
  ];

  return (
    <SiteShell>
      <main className="lp-wrap an">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonld).replace(/</g, '\\u003c') }} />
        <nav className="an-fil" aria-label="Fil d'Ariane">
          <Link href="/">Accueil</Link> › <Link href="/annales">Annales corrigées</Link> › <span>{i.niveau} · {i.m.nom}</span>
        </nav>
        <p className="eyebrow">{i.type} · {i.m.nom} · {i.niveau}</p>
        <h1 className="an-titre">{i.chap}</h1>
        <p className="an-chapo">
          Document : <b>{r.titre}</b>{exercices.length > 1 ? ` · ${exercices.length} exercices` : ''}. Pour le Bac au Sénégal.
        </p>

        <div className="an-appel">
          <div>
            <b>{reserve ? 'Corrigé détaillé réservé aux abonnés' : 'Corrigé détaillé inclus, gratuit'}</b>
            <span>{reserve ? 'Abonne-toi pour voir chaque correction pas à pas.' : 'Crée ton compte en 1 minute pour voir chaque correction et t\'entraîner dans l\'Atelier.'}</span>
          </div>
          <BoutonCorrige chemin={chemin} reserve={reserve}>{libelleCorrige}</BoutonCorrige>
        </div>

        {enonces.length > 0 ? (
          <div className="an-enonces">
            {enonces.map((e) => (
              <section key={e.numero} className="an-ex" id={`exercice-${e.numero}`}>
                <h2>Exercice {e.numero}{e.titre ? ` : ${e.titre}` : ''}</h2>
                {e.paragraphes.map((p, k) => <p key={k}>{p}</p>)}
                <div className="an-verrou">
                  <span>Corrigé de l'exercice {e.numero}</span>
                  <BoutonCorrige chemin={chemin} reserve={reserve} className="an-lien">{reserve ? 'Réservé aux abonnés' : 'Voir le corrigé'}</BoutonCorrige>
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="an-enonces">
            {exercices.length > 0 && (
              <ul className="an-sommaire">
                {exercices.map((e) => <li key={e.numero}>Exercice {e.numero}{e.titre ? ` : ${e.titre}` : ''}</li>)}
              </ul>
            )}
            <p className="an-vide">L'énoncé de ce sujet se lit dans l'application (document scanné). Ouvre-le avec le bouton ci-dessus.</p>
          </div>
        )}

        {voisins.length > 0 && (
          <section className="an-voisins">
            <h2>Autres sujets de {i.m.nom} ({i.niveau})</h2>
            <ul className="an-liste">
              {voisins.map((v) => (
                <li key={v.id}>
                  <Link href={cheminPublic(v)}><b>{sansNumero(v.chapitres.nom)}</b><span>{v.titre}</span></Link>
                  <em className={`an-type an-${v.type}`}>{LIBELLE[v.type]}</em>
                </li>
              ))}
            </ul>
            <p><Link href="/annales">Voir toutes les annales corrigées</Link></p>
          </section>
        )}
      </main>
    </SiteShell>
  );
}
