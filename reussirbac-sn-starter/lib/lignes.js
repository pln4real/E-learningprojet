// Supabase ne renvoie jamais plus de 1 000 lignes par requête : au-delà, la liste est coupée
// sans erreur. Ces deux fonctions lisent donc par pages (et par paquets d'identifiants).

const PAGE = 1000;

// construire() doit rendre une requête neuve, triée de façon stable (ex. .order('cree_le').order('id')).
export async function toutesLesLignes(construire) {
  const lignes = [];
  for (let debut = 0; ; debut += PAGE) {
    const { data, error } = await construire().range(debut, debut + PAGE - 1);
    if (error) return { data: lignes.length ? lignes : null, error };
    lignes.push(...(data || []));
    if (!data || data.length < PAGE) return { data: lignes, error: null };
  }
}

// Pour un filtre .in() sur beaucoup d'identifiants : l'adresse de la requête resterait trop longue.
// construire(paquet) rend une requête neuve filtrée sur ce paquet, triée de façon stable.
export async function parPaquets(ids, construire, taille = 150) {
  const lignes = [];
  for (let i = 0; i < ids.length; i += taille) {
    const paquet = ids.slice(i, i + taille);
    const { data, error } = await toutesLesLignes(() => construire(paquet));
    if (error) return { data: lignes.length ? lignes : null, error };
    lignes.push(...(data || []));
  }
  return { data: lignes, error: null };
}
