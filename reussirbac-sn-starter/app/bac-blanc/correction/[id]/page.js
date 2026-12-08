'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../../lib/supabaseClient';
import { messageErreur } from '../../../../lib/bacBlanc';
import Topbar from '../../../components/Topbar';
import Icon from '../../../components/Icon';

const LETTRES = ['A', 'B', 'C', 'D'];

// Correction détaillée d'une épreuve, après la fermeture du Bac blanc
export default function CorrectionPage({ params }) {
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    supabase.rpc('bac_blanc_correction', { p_epreuve: params.id }).then(({ data: d, error }) => {
      if (error || !d) setErreur(messageErreur(error)); else setData(d);
    });
  }, [params.id]);

  const crumbs = [{ label: 'Bac blanc', href: '/bac-blanc' }, { label: data ? `Correction : ${data.matiere}` : 'Correction' }];
  const qs = data?.questions || [];
  const justes = qs.filter((q) => q.mon_choix === q.bonne).length;

  return (
    <>
      <Topbar crumbs={crumbs} />
      <main className="pl-page bb-page">
        {erreur && <div className="empty-box">{erreur}<div className="pl-actions-centre"><Link href="/bac-blanc" className="btn-dark">Retour</Link></div></div>}
        {!erreur && !data && <p className="pl-doux">Chargement de la correction...</p>}
        {data && (
          <>
            <section className="bb-tete">
              <div className="eyebrow">Correction</div>
              <h1 className="brand-font">{data.matiere}</h1>
              <p className="pl-doux">{justes} bonne{justes > 1 ? 's' : ''} réponse{justes > 1 ? 's' : ''} sur {qs.length}.</p>
            </section>
            <ol className="bb-correction">
              {qs.map((q, k) => {
                const ok = q.mon_choix === q.bonne;
                const vide = q.mon_choix === null || q.mon_choix === undefined;
                return (
                  <li key={q.id} className="qz-card">
                    <div className="qz-top"><span>Question {k + 1}</span><span className={`bb-verdict ${ok ? 'ok' : 'ko'}`}>{ok ? 'Juste' : vide ? 'Sans réponse' : 'Faux'}</span></div>
                    <h3 className="qz-q brand-font">{q.enonce}</h3>
                    <div className="qz-options">
                      {(q.options || []).map((o, idx) => {
                        const etat = idx === q.bonne ? 'ok' : idx === q.mon_choix ? 'ko' : 'dim';
                        return (
                          <div key={idx} className={`qz-opt ${etat}`}>
                            <span className="qz-letter">{LETTRES[idx]}</span>
                            <span className="qz-text">{o}</span>
                            {etat === 'ok' && <Icon name="check" size={18} />}
                            {etat === 'ko' && <Icon name="x" size={18} />}
                          </div>
                        );
                      })}
                    </div>
                    {q.explication && <div className={`qz-expl ${ok ? 'ok' : 'ko'}`}><p>{q.explication}</p></div>}
                  </li>
                );
              })}
            </ol>
            <div className="pl-actions-centre"><Link href="/bac-blanc" className="btn-dark">Retour au Bac blanc</Link></div>
          </>
        )}
      </main>
    </>
  );
}
