'use client';

import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { memoriserSuite } from '../../lib/abonnement';

// « Voir le corrigé » : l'élève connecté va droit au document ; sinon il crée son compte
// (ou se connecte) puis revient automatiquement sur le document.
export default function BoutonCorrige({ chemin, reserve, children, className = 'lp-btn lp-btn-main' }) {
  const router = useRouter();
  async function ouvrir() {
    const { data } = await supabase.auth.getSession();
    if (data?.session) { router.push(reserve ? '/tarifs' : chemin); return; }
    memoriserSuite(chemin);
    router.push('/inscription');
  }
  return <button type="button" className={className} onClick={ouvrir}>{children}</button>;
}
