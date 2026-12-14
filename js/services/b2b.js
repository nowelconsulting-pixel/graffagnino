/* Section B2B restaurateurs : vente de pizzas en marque blanche.
   Tables b2b_comptes et b2b_echanges (supabase/011_b2b.sql), séparées du pipeline des emplacements.
   Mêmes droits que les fiches : la base les applique, ces contrôles servent au confort de l'interface. */
window.GA = window.GA || {};

GA.b2b = (function () {
  const me = () => GA.auth.current();
  const deny = () => { throw new Error('Action non autorisée pour votre rôle.'); };
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const CHAMPS = ['nom', 'type_etablissement', 'adresse', 'commune', 'contact_nom', 'contact_fonction', 'telephone', 'email',
    'statut', 'motif_perte', 'motif_perte_precision', 'produits', 'volume_semaine', 'prix_unitaire_ht', 'conditions', 'logistique',
    'frequence_livraison', 'date_degustation', 'date_premiere_commande', 'responsable_id', 'prochaine_action', 'date_relance', 'notes'];
  const NOMBRES = ['volume_semaine', 'prix_unitaire_ht'];

  const etape = key => GA.B2B_STATUTS.find(s => s.key === key) || GA.B2B_STATUTS[0];
  const estOuvert = c => etape(c.statut).ouvert;
  const getCompte = id => GA.store.b2b.find(c => c.id === id) || null;

  function nettoyer(patch) {
    const d = {};
    for (const k of CHAMPS) if (k in patch) {
      let v = patch[k];
      if (typeof v === 'string') v = v.trim();
      if (NOMBRES.includes(k)) {
        v = v === '' || v == null ? null : Number(String(v).replace(',', '.'));
        if (v != null && (!isFinite(v) || v < 0)) throw new Error('Saisissez un nombre positif.');
        if (k === 'volume_semaine' && v != null) v = Math.round(v);
      }
      d[k] = v;
    }
    if ('nom' in d && !d.nom) throw new Error('Le nom de l’établissement est obligatoire.');
    if (d.statut && !GA.B2B_STATUTS.some(s => s.key === d.statut)) throw new Error('Étape inconnue.');
    if (d.email && !EMAIL.test(d.email)) throw new Error('Adresse email invalide.');
    return d;
  }

  // Estimation : volume par semaine × prix HT × 52 / 12. null si une des deux valeurs manque.
  function caMensuelEstime(c) {
    if (c.volume_semaine == null || c.prix_unitaire_ht == null) return null;
    return Math.round(c.volume_semaine * c.prix_unitaire_ht * 52 / 12);
  }
  console.assert(caMensuelEstime({ volume_semaine: 100, prix_unitaire_ht: 6 }) === 2600 && caMensuelEstime({ volume_semaine: 100, prix_unitaire_ht: null }) === null, 'caMensuelEstime');

  return {
    etape, estOuvert, caMensuelEstime,
    peutModifier: c => GA.perm.canEditProspect(me(), c),
    peutSupprimer: () => GA.perm.isAdmin(me()),

    lister: () => GA.repo.lister('b2b_comptes', { order: 'updated_at' }),

    async creer(data) {
      const d = nettoyer({ statut: 'interesse', ...data });
      if (!d.nom) throw new Error('Le nom de l’établissement est obligatoire.');
      d.responsable_id = me().id;
      return GA.repo.inserer('b2b_comptes', d);
    },

    async modifier(id, patch) {
      const c = getCompte(id);
      if (!c || !this.peutModifier(c)) deny();
      const d = nettoyer(patch);
      if ('responsable_id' in d && d.responsable_id !== c.responsable_id && !GA.perm.canAssignOthers(me()) && d.responsable_id !== me().id) deny();
      if (d.statut === 'perdu' && !(d.motif_perte || c.motif_perte)) throw new Error('Choisissez un motif pour passer en « Sans suite ».');
      if (d.statut && d.statut !== 'perdu') d.motif_perte = null;
      return GA.repo.modifier('b2b_comptes', id, d);
    },

    // Changement d'étape : une étape ouverte demande la prochaine action ; « Sans suite » demande un motif.
    async changerEtape(id, statut, { prochaine_action, date_relance, motif_perte, motif_perte_precision } = {}) {
      const patch = { statut };
      if (etape(statut).ouvert) {
        if (!String(prochaine_action || '').trim()) throw new Error('Indiquez la prochaine action.');
        Object.assign(patch, { prochaine_action, date_relance: date_relance || null });
      } else {
        Object.assign(patch, { date_relance: null });
        if (statut === 'perdu') {
          if (!motif_perte) throw new Error('Choisissez un motif pour passer en « Sans suite ».');
          Object.assign(patch, { motif_perte, motif_perte_precision: motif_perte_precision || '' });
        }
      }
      return this.modifier(id, patch);
    },

    async supprimer(id) {
      if (!this.peutSupprimer()) deny();
      return GA.repo.supprimer('b2b_comptes', id);
    },

    /* ---- Échanges ---- */
    echanges: id => GA.repo.lister('b2b_echanges', { eq: { compte_id: id }, order: 'date' }),
    async ajouterEchange(id, { type, date, commentaire }) {
      const c = getCompte(id);
      if (!c || !this.peutModifier(c)) deny();
      if (!GA.TYPES_ECHANGE.some(t => t.key === type)) throw new Error('Type d’échange inconnu.');
      const txt = String(commentaire || '').trim();
      if (!txt) throw new Error('Ajoutez un commentaire.');
      return GA.repo.inserer('b2b_echanges', { compte_id: id, type, date: date || GA.svc.today(), commentaire: txt, auteur_id: me().id });
    },
    async supprimerEchange(c, e) {
      if (!(GA.perm.isAdmin(me()) || e.auteur_id === me().id)) deny();
      return GA.repo.supprimer('b2b_echanges', e.id);
    },
  };
})();
