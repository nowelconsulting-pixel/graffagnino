/* CRM › Liste de prospection : tableau d'appels façon Excel (table prospection, migration 012).
   Une ligne = un prospect à appeler ; chaque cellule se modifie sur place et s'enregistre seule.
   Import d'un fichier Excel (.xlsx) ou CSV, ou collage depuis Excel ; une ligne « Opportunité » devient une fiche CRM en un clic. */
GA.prospectionView = (function () {
  const { $, $$, esc, run, toast, modal, confirmBox } = GA.ui;
  const STATUTS = [['a_appeler', 'À appeler', '#6b7280'], ['appele', 'Appelé', '#1f6fd1'], ['a_relancer', 'À relancer', '#c77700'],
    ['opportunite', 'Opportunité', '#2b8a3e'], ['non_interesse', 'Non intéressé', '#9aa0a6'], ['injoignable', 'Injoignable', '#c92a2a']];
  const ST = Object.fromEntries(STATUTS.map(s => [s[0], s]));
  const COLS = [['liste', 'Liste', 150], ['categorie', 'Catégorie', 150], ['prospect', 'Prospect', 190], ['telephone', 'Téléphone', 165], ['type_acteur', 'Type d’acteur', 170],
    ['secteur', 'Secteur / sites identifiés', 190], ['statut', 'Statut', 130], ['interlocuteur', 'Interlocuteur', 150], ['dernier_contact', 'Dernier contact', 130],
    ['notes', 'Prochaine action / notes', 240]];
  const PRINCIPALE = 'Liste principale', NOUVELLE = '\u0001nouvelle';
  let lignes = [], categories = [], charge = false, erreur = '';
  // shortcut: une liste créée sans ligne n'existe que dans cette page ; elle est enregistrée avec son premier prospect. Table dédiée si l'équipe veut des listes vides partagées.
  const listesVides = [];
  const f = { q: '', categorie: '', statut: '', liste: '' };
  const aujourdhui = () => new Date().toISOString().slice(0, 10);
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  async function charger() {
    const absente = e => /does not exist|could not find|schema cache/i.test(e.message);
    try { lignes = await GA.repo.lister('prospection', { order: 'created_at', asc: true }); erreur = ''; }
    catch (e) { lignes = []; erreur = absente(e) ? 'migration' : e.message; }
    if (!erreur) {
      try { categories = await GA.repo.lister('prospection_categories', { order: 'nom', asc: true }); }
      catch (e) { categories = []; erreur = absente(e) ? 'migration13' : e.message; }
    }
    charge = true;
  }
  const tri = a => a.sort((x, y) => x.localeCompare(y, 'fr'));
  // Catégories : celles de la table, plus celles déjà écrites dans des lignes (import ancien).
  const nomsCats = () => tri([...new Set([...categories.map(c => c.nom), ...lignes.map(l => l.categorie)].filter(Boolean))]);
  const nomsListes = () => { const n = tri([...new Set([...lignes.map(l => l.liste || PRINCIPALE), ...listesVides])]); return n.includes(PRINCIPALE) ? n : [PRINCIPALE, ...n]; };
  const base = () => f.liste ? lignes.filter(l => (l.liste || PRINCIPALE) === f.liste) : lignes;
  // Étiquette de catégorie colorée (couleur stable tirée du nom, comme les étiquettes Notion).
  const teinte = n => { let h = 0; for (const c of String(n)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const tag = n => n ? `<span class="ps-tag" style="--h:${teinte(n)}">${esc(n)}</span>` : '';
  async function ajouterCategorie(nom) {
    nom = String(nom || '').trim(); if (!nom || nomsCats().some(c => norm(c) === norm(nom))) return nomsCats().find(c => norm(c) === norm(nom)) || nom;
    const r = await GA.repo.upserter('prospection_categories', [{ nom }], 'nom').catch(e => { toast('Catégorie non enregistrée : ' + e.message, 'err'); return []; });
    categories.push(...r); return nom;
  }
  async function render() {
    const el = $('#prosp-body'); if (!el) return;
    if (!charge) { el.innerHTML = '<p class="muted">Chargement…</p>'; await charger(); }
    dessiner();
  }

  function visibles() {
    const q = norm(f.q);
    return base().filter(l => (!f.categorie || l.categorie === f.categorie) && (!f.statut || (f.statut === 'appels' ? !!l.dernier_contact : l.statut === f.statut))
      && (!q || norm([l.categorie, l.prospect, l.telephone, l.type_acteur, l.secteur, l.interlocuteur, l.notes].join(' ')).includes(q)));
  }
  const compte = (ls, st) => ls.filter(l => l.statut === st).length;

  function dessiner() {
    const el = $('#prosp-body');
    if (erreur === 'migration') { el.innerHTML = '<div class="bandeau warn">La liste de prospection a besoin de la mise à jour de la base : exécutez <b>supabase/012_liste_prospection.sql</b> dans Supabase (SQL Editor → New query → coller → Run), puis rechargez la page.</div>'; return; }
    if (erreur === 'migration13') { el.innerHTML = '<div class="bandeau warn">Les listes et les catégories ont besoin de la mise à jour de la base : exécutez <b>supabase/013_prospection_listes_categories.sql</b> dans Supabase (SQL Editor → New query → coller → Run), puis rechargez la page.</div>'; return; }
    if (erreur) { el.innerHTML = `<div class="bandeau warn">${esc(erreur)}</div>`; return; }
    const listes = nomsListes();
    if (f.liste && !listes.includes(f.liste)) f.liste = '';
    const tous = lignes, lignesL = base();
    const cats = nomsCats(), catsL = tri([...new Set(lignesL.map(l => l.categorie).filter(Boolean))]);
    const vis = visibles();
    $('#prosp-count').textContent = tous.length + ' contact' + (tous.length > 1 ? 's' : '') + (listes.length > 1 ? ' · ' + listes.length + ' listes' : '');
    const nbListe = n => tous.filter(l => (l.liste || PRINCIPALE) === n).length;
    const puce = (v, lab, n) => `<button class="ps-chip${f.liste === v ? ' on' : ''}" data-liste="${esc(v)}">${esc(lab)} <span>${n}</span></button>`;
    const kpi = (v, l, st) => `<button class="kpi kpi-btn${f.statut === st && st ? ' on' : ''}" data-kst="${st}"><div class="kpi-l">${l}</div><div class="kpi-v">${v}</div></button>`;
    el.innerHTML = `<div class="ps-listes" role="tablist" aria-label="Listes">${listes.length > 1 ? puce('', 'Toutes les listes', tous.length) : ''}${listes.map(n => puce(n, n, nbListe(n))).join('')}<button class="ps-chip ps-chip-new" id="ps-nliste">＋ Nouvelle liste</button></div><div class="kpis">${kpi(lignesL.length, 'Contacts', '')}${kpi(lignesL.filter(l => l.dernier_contact).length, 'Appels réalisés', 'appels')}
        ${kpi(compte(lignesL, 'a_relancer'), 'À relancer', 'a_relancer')}${kpi(compte(lignesL, 'opportunite'), 'Opportunités', 'opportunite')}</div>
      ${catsL.length ? `<details class="ps-syn"><summary>Synthèse par catégorie</summary><table class="ps-syn-t"><thead><tr><th>Catégorie</th><th>Contacts</th><th>Appels réalisés</th><th>Opportunités</th></tr></thead><tbody>
        ${catsL.map(c => { const ls = lignesL.filter(l => l.categorie === c); return `<tr><td>${esc(c)}</td><td>${ls.length}</td><td>${ls.filter(l => l.dernier_contact).length}</td><td>${compte(ls, 'opportunite')}</td></tr>`; }).join('')}
        <tr class="tot"><td>Total</td><td>${lignesL.length}</td><td>${lignesL.filter(l => l.dernier_contact).length}</td><td>${compte(lignesL, 'opportunite')}</td></tr></tbody></table></details>` : ''}
      <div class="toolbar ps-tb"><div class="search"><span aria-hidden="true">⌕</span><input type="search" id="ps-q" placeholder="Prospect, secteur, interlocuteur…" value="${esc(f.q)}"></div>
        <select id="ps-cat"><option value="">Toutes les catégories</option>${cats.map(c => `<option ${f.categorie === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <select id="ps-st"><option value="">Tous les statuts</option><option value="appels" ${f.statut === 'appels' ? 'selected' : ''}>Déjà appelés (${lignesL.filter(l => l.dernier_contact).length})</option>${STATUTS.map(([k, l]) => `<option value="${k}" ${f.statut === k ? 'selected' : ''}>${l} (${compte(lignesL, k)})</option>`).join('')}</select>
        <span class="muted small">${vis.length} sur ${lignesL.length}</span></div>
      ${lignesL.length ? '' : `<div class="bandeau">${f.liste ? `La liste « ${esc(f.liste)} » est vide` : 'Liste vide'} : ajoutez un prospect ci-dessous ou importez un fichier Excel (bouton « Importer Excel / CSV »).</div>`}
      ${vis.length ? `<div class="ps-list" role="table" aria-label="Liste de prospection">
        <div class="ps-row ps-head" role="row"><span>Prospect</span><span>Secteur / sites</span><span>Contact</span><span>Statut</span><span>Dernier contact</span><span>Prochaine action / notes</span><span></span></div>
        ${vis.map(ligneHtml).join('')}</div>` : (lignesL.length ? '<p class="muted">Aucun prospect ne correspond aux filtres.</p>' : '')}
      <form class="ps-add" autocomplete="off"><span aria-hidden="true">＋</span><input id="ps-add" placeholder="Ajouter un prospect : tapez son nom puis Entrée" aria-label="Nom du nouveau prospect"><button class="btn primary">Ajouter</button><button type="button" class="btn ghost" data-detail title="Saisir tous les champs">Fiche complète</button></form>`;
    lier(el);
  }

  const jour = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: d.slice(0, 4) === aujourdhui().slice(0, 4) ? undefined : 'numeric' }) : '';
  const telHref = t => 'tel:' + String(t || '').replace(/[^\d+]/g, '');
  const statutSel = l => { const s = ST[l.statut] || ST.a_appeler; return `<select class="ps-pill" data-statut aria-label="Statut" style="--c:${s[2]}">${STATUTS.map(([k, lab]) => `<option value="${k}" ${k === l.statut ? 'selected' : ''}>${lab}</option>`).join('')}</select>`; };

  // Ligne en lecture : textes complets (deux lignes au plus) ; un clic ouvre la fiche de modification.
  function ligneHtml(l) {
    const sous = [tag(l.categorie), esc(l.type_acteur || '')].filter(Boolean).join(' '), autre = !f.liste && l.liste && l.liste !== PRINCIPALE ? `<em class="ps-lst">${esc(l.liste)}</em>` : '';
    return `<div class="ps-row" role="row" data-id="${l.id}" tabindex="0">
      <span class="ps-nom"><b>${esc(l.prospect || 'Sans nom')}</b>${sous || autre ? `<small>${sous}${autre}</small>` : ''}</span>
      <span class="ps-sect" title="${esc(l.secteur)}">${esc(l.secteur) || '<i class="muted">—</i>'}</span>
      <span class="ps-cont">${l.interlocuteur ? `<span>${esc(l.interlocuteur)}</span>` : ''}${l.telephone ? `<a class="ps-tel" href="${telHref(l.telephone)}" data-appel title="Appeler : l’appel du jour est noté">📞 ${esc(l.telephone)}</a>` : (l.interlocuteur ? '' : '<i class="muted">—</i>')}</span>
      <span class="ps-stat">${statutSel(l)}</span>
      <span class="ps-date">${l.dernier_contact ? esc(jour(l.dernier_contact)) : '<i class="muted">Jamais</i>'}</span>
      <span class="ps-notes" title="${esc(l.notes)}">${esc(l.notes) || '<i class="muted">—</i>'}</span>
      <span class="ps-act">${l.prospect_id ? '<button class="btn ghost" data-fiche>Fiche CRM</button>' : `<button class="btn ${l.statut === 'opportunite' ? 'primary' : 'ghost'}" data-crm title="Créer la fiche dans le pipeline">→ Pipeline</button>`}</span></div>`;
  }

  async function enregistrer(l, patch) {
    Object.assign(l, patch);
    try { const r = await GA.repo.modifier('prospection', l.id, patch); if (r) Object.assign(l, r); }
    catch (e) { toast('Non enregistré : ' + e.message, 'err'); }
  }

  function lier(el) {
    $$('[data-kst]', el).forEach(b => b.addEventListener('click', () => { f.statut = f.statut === b.dataset.kst ? '' : b.dataset.kst; dessiner(); }));
    const q = $('#ps-q', el); q.addEventListener('input', () => { f.q = q.value; const pos = q.selectionStart; dessiner(); const n = $('#ps-q'); n.focus(); n.setSelectionRange(pos, pos); });
    $('#ps-nliste', el).addEventListener('click', nouvelleListe);
    $$('[data-liste]', el).forEach(b => b.addEventListener('click', () => { f.liste = b.dataset.liste; f.categorie = ''; dessiner(); }));
    const add = $('.ps-add', el);
    add.addEventListener('submit', async e => {
      e.preventDefault(); const nom = $('#ps-add', add).value.trim();
      if (!nom) { $('#ps-add', add).focus(); return; }
      const r = await run(() => GA.repo.inserer('prospection', { prospect: nom, liste: f.liste || PRINCIPALE, categorie: f.categorie || '', statut: 'a_appeler' }), 'Prospect ajouté');
      if (!r) return; lignes.push(r); f.q = ''; dessiner(); $('#ps-add').focus();
    });
    $('[data-detail]', add).addEventListener('click', () => editer(null, $('#ps-add', add).value.trim()));
    $('#ps-cat', el).addEventListener('change', e => { f.categorie = e.target.value; dessiner(); });
    $('#ps-st', el).addEventListener('change', e => { f.statut = e.target.value; dessiner(); });
    $$('.ps-row[data-id]', el).forEach(row => {
      const l = lignes.find(x => x.id === row.dataset.id); if (!l) return;
      row.addEventListener('click', e => { if (!e.target.closest('a,button,select')) editer(l); });
      row.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === row) editer(l); });
      $('[data-statut]', row).addEventListener('change', e => { enregistrer(l, { statut: e.target.value }).then(dessiner); });
      const call = $('[data-appel]', row); if (call) call.addEventListener('click', () => {
        enregistrer(l, Object.assign({ dernier_contact: aujourdhui() }, l.statut === 'a_appeler' ? { statut: 'appele' } : {})).then(dessiner);
      });
      const fi = $('[data-fiche]', row); if (fi) fi.addEventListener('click', () => GA.app.openProspect(l.prospect_id));
      const crm = $('[data-crm]', row); if (crm) crm.addEventListener('click', () => versPipeline(l));
    });
  }

  // Fiche de modification (aussi pour un nouveau prospect) : tous les champs en clair, enregistrés en une fois.
  const choix = (name, lab, valeurs, v, vide, nouv) => `<label class="fld"><span>${lab}</span><select name="${name}" data-choix>${vide != null ? `<option value="">${vide}</option>` : ''}
      ${valeurs.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}<option value="${NOUVELLE}">＋ ${nouv}…</option></select>
      <input name="${name}_nouv" placeholder="${nouv}" hidden></label>`;
  function lierChoix(form) {
    $$('[data-choix]', form).forEach(sel => sel.addEventListener('change', () => {
      const inp = form.elements[sel.name + '_nouv']; inp.hidden = sel.value !== NOUVELLE; if (!inp.hidden) inp.focus();
    }));
  }
  const valeurChoix = (d, k) => { const v = d[k] === NOUVELLE ? d[k + '_nouv'] : d[k]; delete d[k + '_nouv']; d[k] = (v || '').trim(); };

  function editer(l, nomInitial) {
    const nouveau = !l, v = l || { prospect: nomInitial || '', categorie: f.categorie || '', liste: f.liste || PRINCIPALE, statut: 'a_appeler' };
    const listes = nomsListes(), cats = nomsCats();
    if (v.categorie && !cats.includes(v.categorie)) cats.push(v.categorie);
    const ch = (k, lab, extra = '') => `<label class="fld"><span>${lab}</span><input name="${k}" value="${esc(v[k] || '')}" ${extra}></label>`;
    const m = modal(nouveau ? 'Nouveau prospect' : v.prospect || 'Prospect', `<form class="ps-form" novalidate>
      ${ch('prospect', 'Prospect *', 'required')}
      <div class="ps-2">${choix('categorie', 'Catégorie', cats, v.categorie || '', 'Sans catégorie', 'Nouvelle catégorie')}${ch('type_acteur', 'Type d’acteur')}</div>
      ${ch('secteur', 'Secteur / sites identifiés')}
      <div class="ps-2">${ch('interlocuteur', 'Interlocuteur')}${ch('telephone', 'Téléphone', 'inputmode="tel"')}</div>
      <div class="ps-2">${ch('email', 'Email', 'type="email"')}<label class="fld"><span>Statut</span><select name="statut">${STATUTS.map(([k, lab]) => `<option value="${k}" ${k === v.statut ? 'selected' : ''}>${lab}</option>`).join('')}</select></label></div>
      <div class="ps-2"><label class="fld"><span>Dernier contact</span><input type="date" name="dernier_contact" value="${esc(v.dernier_contact || '')}"></label>${choix('liste', 'Liste', listes, v.liste || PRINCIPALE, null, 'Nouvelle liste')}</div>
      <label class="fld"><span>Prochaine action / notes</span><textarea name="notes" rows="4">${esc(v.notes || '')}</textarea></label>
      <div class="modal-actions">${nouveau ? '' : '<button type="button" class="btn ghost danger" data-suppr>Supprimer</button><span class="grow"></span>'}<button type="button" class="btn" data-close>Annuler</button><button class="btn primary">Enregistrer</button></div></form>`);
    const form = $('.ps-form', m.el);
    lierChoix(form);
    if (nouveau) setTimeout(() => form.elements[v.prospect ? 'telephone' : 'prospect'].focus(), 50);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const d = Object.fromEntries([...new FormData(form)].map(([k, x]) => [k, String(x).trim()]));
      if (!d.prospect) { toast('Indiquez le nom du prospect.', 'err'); return; }
      valeurChoix(d, 'categorie'); valeurChoix(d, 'liste'); d.liste = d.liste || PRINCIPALE;
      if (d.categorie) d.categorie = await ajouterCategorie(d.categorie);
      d.dernier_contact = d.dernier_contact || null;
      if (nouveau) { const r = await run(() => GA.repo.inserer('prospection', d), 'Prospect ajouté'); if (!r) return; lignes.push(r); }
      else await enregistrer(l, d);
      m.close(); dessiner();
    });
    const sup = $('[data-suppr]', m.el); if (sup) sup.addEventListener('click', async () => {
      if (!await confirmBox('Supprimer le prospect', `Supprimer « ${l.prospect || 'sans nom'} » de la liste de prospection ?`, 'Supprimer', true)) return;
      if (await run(() => GA.repo.supprimer('prospection', l.id).then(() => true), 'Prospect supprimé')) { lignes = lignes.filter(x => x !== l); m.close(); dessiner(); }
    });
  }

  // Une ligne intéressante devient une fiche du pipeline (sans double saisie) ; la ligne garde le lien vers la fiche.
  async function versPipeline(l) {
    if (!l.prospect) { toast('Indiquez le nom du prospect.', 'err'); return; }
    if (!await confirmBox('Passer dans le pipeline', `Créer la fiche « ${l.prospect} » dans le pipeline, avec le téléphone, l’interlocuteur et les notes de cette ligne ?`, 'Créer la fiche')) return;
    const notes = [l.categorie && 'Catégorie : ' + l.categorie, l.type_acteur && 'Type d’acteur : ' + l.type_acteur, l.secteur && 'Secteur / sites : ' + l.secteur, l.notes].filter(Boolean).join('\n');
    const p = await run(() => GA.svc.createProspect({ nom: l.prospect, telephone: l.telephone || '', email: l.email || '', decideur_nom: l.interlocuteur || '', notes }), 'Fiche créée dans le pipeline');
    if (!p) return;
    await enregistrer(l, { prospect_id: p.id, statut: 'opportunite' });
    await GA.app.reload().catch(() => {});
    dessiner();
  }

  const ajouter = () => editer(null);

  function nouvelleListe() {
    const m = modal('Nouvelle liste', `<form class="ps-form"><label class="fld"><span>Nom de la liste</span><input name="nom" required placeholder="Ex. Salon franchise 2027, Mairies du 95…"></label>
      <p class="muted small">Ajoutez ensuite des prospects un par un ou importez un fichier Excel dans cette liste.</p>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary">Créer la liste</button></div></form>`);
    const form = $('form', m.el);
    form.addEventListener('submit', e => {
      e.preventDefault(); const nom = form.elements.nom.value.trim(); if (!nom) return;
      const ex = nomsListes().find(n => norm(n) === norm(nom));
      if (!ex) listesVides.push(nom);
      f.liste = ex || nom; f.categorie = ''; f.statut = ''; f.q = ''; m.close(); dessiner();
      const i = $('#ps-add'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); }
    });
  }

  /* ---------- Import : .xlsx (lu dans le navigateur), .csv, ou collage depuis Excel ---------- */
  const ENTETES = { categorie: /^categorie|^segment/, prospect: /^prospect|^nom|^entreprise|^societe|^organisme/, telephone: /^tel/, email: /mail/, type_acteur: /^type/,
    secteur: /^secteur|^sites?\b|^ville|^commune/, statut: /^statut|^etat/, interlocuteur: /^interlocuteur|^contact\b|^nom du contact/, dernier_contact: /^dernier|^date/, notes: /^prochaine|^notes?|^commentaire/ };
  function versStatut(v) { const n = norm(v); const s = STATUTS.find(([k, l]) => norm(l) === n || k.replace('_', ' ') === n); return s ? s[0] : 'a_appeler'; }
  function versDate(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' || /^\d+(\.\d+)?$/.test(String(v))) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(+v) * 864e5); return d.toISOString().slice(0, 10); }   // date Excel
    const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const iso = String(v).match(/^\d{4}-\d{2}-\d{2}/); return iso ? iso[0] : null;
  }
  // Tableau de lignes (tableaux de cellules) → lignes de prospection : on cherche la ligne d'en-têtes (celle qui contient « Prospect »).
  function versLignes(table) {
    const h = table.findIndex(r => r.some(c => ENTETES.prospect.test(norm(c))));
    if (h < 0) throw new Error('Colonne « Prospect » introuvable dans le fichier.');
    const idx = {}; table[h].forEach((c, i) => { const n = norm(c); for (const [k, re] of Object.entries(ENTETES)) if (!(k in idx) && re.test(n)) { idx[k] = i; break; } });
    return table.slice(h + 1).map(r => {
      const g = k => idx[k] == null || r[idx[k]] == null ? '' : String(r[idx[k]]).trim();
      return { categorie: g('categorie'), prospect: g('prospect'), telephone: g('telephone'), email: g('email'), type_acteur: g('type_acteur'), secteur: g('secteur'),
        statut: versStatut(g('statut')), interlocuteur: g('interlocuteur'), dernier_contact: versDate(idx.dernier_contact == null ? '' : r[idx.dernier_contact]), notes: g('notes') };
    }).filter(l => l.prospect);
  }
  function lireTexte(t) {
    const sep = t.includes('\t') ? '\t' : (t.split('\n')[0].match(/;/g) || []).length >= (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) { if (ch === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  // Lecteur .xlsx minimal : archive zip (DecompressionStream du navigateur), textes partagés et première feuille.
  async function lireXlsx(buf) {
    const b = new Uint8Array(buf), dv = new DataView(buf), td = new TextDecoder();
    let e = b.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Fichier Excel illisible.');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const fichiers = {};
    for (let i = 0; i < n; i++) {
      const meth = dv.getUint16(p + 10, true), taille = dv.getUint32(p + 20, true), ln = dv.getUint16(p + 28, true), lx = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      fichiers[td.decode(b.subarray(p + 46, p + 46 + ln))] = { meth, taille, off }; p += 46 + ln + lx + lc;
    }
    const lire = async nom => {
      const x = fichiers[nom]; if (!x) return null;
      const deb = x.off + 30 + dv.getUint16(x.off + 26, true) + dv.getUint16(x.off + 28, true), brut = b.subarray(deb, deb + x.taille);
      if (x.meth === 0) return td.decode(brut);
      return new Response(new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    };
    const xml = async nom => { const t = await lire(nom); return t ? new DOMParser().parseFromString(t, 'application/xml') : null; };
    const ss = await xml('xl/sharedStrings.xml'), textes = ss ? [...ss.getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
    const wb = await xml('xl/workbook.xml'), rels = await xml('xl/_rels/workbook.xml.rels');
    const feuilles = wb ? [...wb.getElementsByTagName('sheet')] : [];
    const premiere = feuilles.find(s => /prospect/i.test(s.getAttribute('name'))) || feuilles[0];
    let cible = 'xl/worksheets/sheet1.xml';
    if (premiere && rels) { const rid = premiere.getAttribute('r:id') || premiere.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'); const r = [...rels.getElementsByTagName('Relationship')].find(x => x.getAttribute('Id') === rid); if (r) cible = 'xl/' + r.getAttribute('Target').replace(/^\/?xl\//, ''); }
    const sh = await xml(cible); if (!sh) throw new Error('Feuille introuvable dans le fichier Excel.');
    const col = ref => { let c = 0; for (const ch of ref.replace(/\d+$/, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
    return [...sh.getElementsByTagName('row')].map(r => {
      const out = [];
      [...r.getElementsByTagName('c')].forEach(c => {
        const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0];
        out[col(c.getAttribute('r'))] = t === 's' ? textes[+(v && v.textContent)] : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : v ? (t ? v.textContent : +v.textContent) : '';
      });
      return out;
    });
  }

  function importer() {
    const m = modal('Importer une liste de prospection', `<div class="ps-imp">
      <p>Fichier <b>Excel (.xlsx)</b> ou <b>CSV</b> avec une ligne d’en-têtes : Catégorie, Prospect, Téléphone, Type d’acteur, Secteur, Statut, Interlocuteur, Dernier contact, Prochaine action / notes. Les colonnes absentes restent vides.</p>
      <label class="fld"><span>Fichier</span><input type="file" id="ps-file" accept=".xlsx,.csv,.txt"></label>
      <label class="fld"><span>… ou collez des lignes copiées depuis Excel (en-têtes compris)</span><textarea id="ps-coll" rows="5"></textarea></label>
      <form class="ps-dest">${choix('liste', 'Ajouter les lignes à', nomsListes(), f.liste || PRINCIPALE, null, 'Nouvelle liste')}</form>
      <div id="ps-apercu" class="muted small"></div>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" id="ps-go" disabled>Importer</button></div></div>`);
    let lus = [], tout = [];
    const dest = $('.ps-dest', m.el); lierChoix(dest);
    const cible = () => { const d = { liste: dest.elements.liste.value, liste_nouv: dest.elements.liste_nouv.value }; valeurChoix(d, 'liste'); return d.liste; };
    $('#ps-file', m.el).addEventListener('change', e => { const fi = e.target.files[0]; if (fi && dest.elements.liste.value === NOUVELLE && !dest.elements.liste_nouv.value) dest.elements.liste_nouv.value = fi.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '); });
    dest.addEventListener('change', () => apercu(tout)); dest.addEventListener('input', () => apercu(tout));
    dest.addEventListener('submit', e => e.preventDefault());
    const apercu = ls => {
      tout = ls; if (!ls.length && !$('#ps-apercu', m.el).textContent) return;
      const nomListe = cible() || PRINCIPALE;
      const cles = new Set(lignes.filter(l => (l.liste || PRINCIPALE) === nomListe).map(cleDoublon));
      lus = ls.filter(l => !cles.has(cleDoublon(l)));
      const dbl = ls.length - lus.length;
      $('#ps-apercu', m.el).innerHTML = `${ls.length} ligne(s) lue(s)${dbl ? ` · ${dbl} déjà dans « ${esc(nomListe)} » (ignorée${dbl > 1 ? 's' : ''})` : ''} · <b>${lus.length} à ajouter à « ${esc(nomListe)} »</b>`;
      $('#ps-go', m.el).disabled = !lus.length;
    };
    const echec = e => { $('#ps-apercu', m.el).textContent = e.message || String(e); $('#ps-go', m.el).disabled = true; };
    $('#ps-file', m.el).addEventListener('change', async e => {
      const fi = e.target.files[0]; if (!fi) return;
      try { apercu(versLignes(/\.xlsx$/i.test(fi.name) ? await lireXlsx(await fi.arrayBuffer()) : lireTexte(await fi.text()))); } catch (err) { echec(err); }
    });
    $('#ps-coll', m.el).addEventListener('input', e => { try { apercu(versLignes(lireTexte(e.target.value))); } catch (err) { echec(err); } });
    $('#ps-go', m.el).addEventListener('click', async () => {
      $('#ps-go', m.el).disabled = true;
      const nomListe = cible() || PRINCIPALE; lus.forEach(l => { l.liste = nomListe; });
      for (const c of new Set(lus.map(l => l.categorie).filter(Boolean))) await ajouterCategorie(c);
      const r = await run(async () => { const out = []; for (let i = 0; i < lus.length; i += 200) out.push(...await GA.repo.upserter('prospection', lus.slice(i, i + 200))); return out; }, lus.length + ' ligne(s) importée(s)');
      if (r) { lignes.push(...r); f.liste = nomListe; f.categorie = ''; m.close(); dessiner(); } else $('#ps-go', m.el).disabled = false;
    });
  }
  // Doublon : même prospect et même téléphone (chiffres seuls), ou même prospect sans téléphone.
  const cleDoublon = l => norm(l.prospect) + '|' + String(l.telephone || '').replace(/\D/g, '').slice(-9);

  // Export Excel de la liste affichée (même présentation que le fichier d'origine).
  function exporter() {
    const rows = visibles().map(l => Object.assign({}, l, { statut: (ST[l.statut] || ST.a_appeler)[1], dernier_contact: l.dernier_contact || '' }));
    const blob = GA.xlsx.workbook([{ name: 'Prospection', columns: COLS.map(([key, label, w]) => ({ key, label, width: Math.round(w / 7) })), rows }]);
    GA.xlsx.download(blob, 'GRAFFAGNINO_Liste_prospection_' + aujourdhui() + '.xlsx');
  }

  function init() {
    $('#prosp-import').addEventListener('click', importer);
    $('#prosp-new').addEventListener('click', ajouter);
    $('#prosp-export').addEventListener('click', exporter);
  }

  return { render, init, recharger: async () => { charge = false; await render(); }, _versLignes: versLignes, _lireXlsx: lireXlsx };
})();
