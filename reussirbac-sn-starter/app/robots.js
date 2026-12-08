import { SITE_URL } from '../lib/annalesPubliques';

// Ce que Google peut visiter : tout sauf l'espace admin, les comptes et les paiements
export default function robots() {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/api/', '/profil', '/paiement', '/hors-ligne', '/nouveau-mot-de-passe'] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
