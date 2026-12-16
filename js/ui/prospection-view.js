/* CRM › Liste de prospection : tableau d'appels façon Excel (table prospection, migration 012).
   Une ligne = un prospect à appeler ; chaque cellule se modifie sur place et s'enregistre seule.
   Import d'un fichier Excel (.xlsx) ou CSV, ou collage depuis Excel ; une ligne « Opportunité » devient une fiche CRM en un clic. */
GA.prospectionView = (function () {
  const { $, $$, esc, run, toast, modal, confirmBox } = GA.ui;
  const STATUTS = [['a_appeler', 'À appeler', '#6b7280'], ['appele', 'Appelé', '#1f6fd1'], ['a_relancer', 'À relancer', '#c77700'],
    ['opportunite', 'Opportunité', '#2b8a3e'], ['non_interesse', 'Non intéressé', '#9aa0a6'], ['injoignable', 'Injoignable', '#c92a2a']];
  const ST = Object.fromEntries(STATUTS.map(s => [s[0], s]));
  const COLS = [['categorie', 'Catégorie', 150], ['prospect', 'Prospect', 190], ['telephone', 'Téléphone', 165], ['type_acteur', 'Type d’acteur', 170],
    ['secteur', 'Secteur / sites identifiés', 190], ['statut', 'Statut', 130], ['interlocuteur', 'Interlocuteur', 150], ['dernier_contact', 'Dernier contact', 130],
    ['notes', 'Prochaine action / notes', 240]];
  let lignes = [], charge = false, erreur = '';
  const f = { q: '', categorie: '', statut: '' };
  const aujourdhui = () => new Date().toISOString().slice(0, 10);
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  async function charger() {
    try { lignes = await GA.repo.lister('prospection', { order: 'created_at', asc: true }); erreur = ''; }
    catch (e) { lignes = []; erreur = /does not exist|could not find|schema cache/i.test(e.message) ? 'migration' : e.message; }
    charge = true;
  }
  async function render() {
    const el = $('#prosp-body'); if (!el) return;
    if (!charge) { el.innerHTML = '<p class="muted">Chargement…</p>'; await charger(); }
    dessiner();
  }

  function visibles() {
    const q = norm(f.q);
    return lignes.filter(l => (!f.categorie || l.categorie === f.categorie) && (!f.statut || l.statut === f.statut)
      && (!q || norm([l.categorie, l.prospect, l.telephone, l.type_acteur, l.secteur, l.interlocuteur, l.notes].join(' ')).includes(q)));
  }
  const compte = (ls, st) => ls.filter(l => l.statut === st).length;

  function dessiner() {
    const el = $('#prosp-body');
    if (erreur === 'migration') { el.innerHTML = '<div class="bandeau warn">La liste de prospection a besoin de la mise à jour de la base : exécutez <b>supabase/012_liste_prospection.sql</b> dans Supabase (SQL Editor → New query → coller → Run), puis rechargez la page.</div>'; return; }
    if (erreur) { el.innerHTML = `<div class="bandeau warn">${esc(erreur)}</div>`; return; }
    const cats = [...new Set(lignes.map(l => l.categorie).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    const vis = visibles();
    $('#prosp-count').textContent = lignes.length + ' contact' + (lignes.length > 1 ? 's' : '');
    const kpi = (v, l, st) => `<button class="kpi kpi-btn${f.statut === st && st ? ' on' : ''}" data-kst="${st}"><div class="kpi-l">${l}</div><div class="kpi-v">${v}</div></button>`;
    el.innerHTML = `<div class="kpis">${kpi(lignes.length, 'Contacts', '')}${kpi(lignes.filter(l => l.dernier_contact).length, 'Appels réalisés', 'appele')}
        ${kpi(compte(lignes, 'a_relancer'), 'À relancer', 'a_relancer')}${kpi(compte(lignes, 'opportunite'), 'Opportunités', 'opportunite')}</div>
      ${cats.length ? `<details class="ps-syn"><summary>Synthèse par catégorie</summary><table class="ps-syn-t"><thead><tr><th>Catégorie</th><th>Contacts</th><th>Appels réalisés</th><th>Opportunités</th></tr></thead><tbody>
        ${cats.map(c => { const ls = lignes.filter(l => l.categorie === c); return `<tr><td>${esc(c)}</td><td>${ls.length}</td><td>${ls.filter(l => l.dernier_contact).length}</td><td>${compte(ls, 'opportunite')}</td></tr>`; }).join('')}
        <tr class="tot"><td>Total</td><td>${lignes.length}</td><td>${lignes.filter(l => l.dernier_contact).length}</td><td>${compte(lignes, 'opportunite')}</td></tr></tbody></table></details>` : ''}
      <div class="toolbar ps-tb"><input type="search" id="ps-q" placeholder="Rechercher un prospect, un secteur, un interlocuteur…" value="${esc(f.q)}">
        <select id="ps-cat"><option value="">Toutes les catégories</option>${cats.map(c => `<option ${f.categorie === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <select id="ps-st"><option value="">Tous les statuts</option>${STATUTS.map(([k, l]) => `<option value="${k}" ${f.statut === k ? 'selected' : ''}>${l} (${compte(lignes, k)})</option>`).join('')}</select>
        <span class="muted small">${vis.length} ligne${vis.length > 1 ? 's' : ''} affichée${vis.length > 1 ? 's' : ''}</span></div>
      ${lignes.length ? '' : '<div class="bandeau">Liste vide : importez votre fichier Excel (bouton « Importer Excel / CSV ») ou ajoutez une ligne.</div>'}
      <div class="ps-wrap"><table class="ps-t"><thead><tr>${COLS.map(([, l, w]) => `<th style="min-width:${w}px">${l}</th>`).join('')}<th></th></tr></thead>
        <tbody>${vis.map(ligneHtml).join('')}</tbody></table></div>
      <datalist id="ps-cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
    lier(el);
  }

  function ligneHtml(l) {
    const s = ST[l.statut] || ST.a_appeler;
    const inp = (k, extra = '') => `<input class="ps-c" data-k="${k}" value="${esc(l[k] || '')}" ${extra}>`;
    return `<tr data-id="${l.id}">
      <td data-l="Catégorie" class="ps-f-cat">${inp('categorie', 'list="ps-cats" placeholder="Catégorie"')}</td><td data-l="Prospect" class="ps-f-nom">${inp('prospect', 'placeholder="Nom du prospect"')}</td>
      <td data-l="Téléphone" class="ps-f-tel"><div class="ps-tel">${inp('telephone', 'inputmode="tel"')}${l.telephone ? `<a class="ps-call" href="tel:${esc(l.telephone.replace(/[^\d+]/g, ''))}" title="Appeler (note l’appel d’aujourd’hui)">📞</a>` : ''}</div></td>
      <td data-l="Type d’acteur">${inp('type_acteur')}</td><td data-l="Secteur / sites">${inp('secteur')}</td>
      <td data-l="Statut" class="ps-f-st"><select class="ps-c ps-st" data-k="statut" style="--c:${s[2]}">${STATUTS.map(([k, lab]) => `<option value="${k}" ${k === l.statut ? 'selected' : ''}>${lab}</option>`).join('')}</select></td>
      <td data-l="Interlocuteur">${inp('interlocuteur')}</td><td data-l="Dernier contact"><input class="ps-c" type="date" data-k="dernier_contact" value="${esc(l.dernier_contact || '')}"></td>
      <td data-l="Prochaine action / notes" class="ps-f-notes">${inp('notes')}</td>
      <td class="ps-act">${l.prospect_id ? `<button class="btn ghost sm" data-fiche title="Ouvrir la fiche CRM">Fiche CRM</button>` : `<button class="btn sm ${l.statut === 'opportunite' ? 'primary' : 'ghost'}" data-crm title="Créer une fiche dans le pipeline">→ Pipeline</button>`}
        <button class="icon-btn" data-suppr title="Supprimer la ligne" aria-label="Supprimer la ligne">🗑</button></td></tr>`;
  }

  async function enregistrer(l, patch) {
    Object.assign(l, patch);
    try { const r = await GA.repo.modifier('prospection', l.id, patch); if (r) Object.assign(l, r); }
    catch (e) { toast('Non enregistré : ' + e.message, 'err'); }
  }

  function lier(el) {
    $$('[data-kst]', el).forEach(b => b.addEventListener('click', () => { f.statut = f.statut === b.dataset.kst ? '' : b.dataset.kst; dessiner(); }));
    const q = $('#ps-q', el); q.addEventListener('input', () => { f.q = q.value; const pos = q.selectionStart; dessiner(); const n = $('#ps-q'); n.focus(); n.setSelectionRange(pos, pos); });
    $('#ps-cat', el).addEventListener('change', e => { f.categorie = e.target.value; dessiner(); });
    $('#ps-st', el).addEventListener('change', e => { f.statut = e.target.value; dessiner(); });
    $$('tr[data-id]', el).forEach(tr => {
      const l = lignes.find(x => x.id === tr.dataset.id); if (!l) return;
      $$('.ps-c', tr).forEach(c => c.addEventListener('change', async () => {
        const k = c.dataset.k, v = c.value.trim();
        if ((l[k] || '') === v) return;
        await enregistrer(l, { [k]: v });
        if (k === 'statut' || k === 'categorie' || k === 'dernier_contact' || k === 'telephone') dessiner();   // compteurs, couleur, bouton d'appel
      }));
      const call = $('.ps-call', tr); if (call) call.addEventListener('click', () => {
        enregistrer(l, Object.assign({ dernier_contact: aujourdhui() }, l.statut === 'a_appeler' ? { statut: 'appele' } : {})).then(dessiner);
      });
      const fi = $('[data-fiche]', tr); if (fi) fi.addEventListener('click', () => GA.app.openProspect(l.prospect_id));
      const crm = $('[data-crm]', tr); if (crm) crm.addEventListener('click', () => versPipeline(l));
      $('[data-suppr]', tr).addEventListener('click', async () => {
        if (!await confirmBox('Supprimer la ligne', `Supprimer « ${l.prospect || 'sans nom'} » de la liste de prospection ?`, 'Supprimer', true)) return;
        if (await run(() => GA.repo.supprimer('prospection', l.id), 'Ligne supprimée') !== undefined) { lignes = lignes.filter(x => x !== l); dessiner(); }
      });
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

  async function ajouter() {
    const r = await run(() => GA.repo.inserer('prospection', { categorie: f.categorie || '', prospect: '', statut: 'a_appeler' }));
    if (!r) return;
    lignes.push(r); f.q = ''; f.statut = ''; dessiner();
    const tr = $(`tr[data-id="${r.id}"]`); if (tr) { tr.scrollIntoView({ block: 'center' }); $('[data-k="prospect"]', tr).focus(); }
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
      <div id="ps-apercu" class="muted small"></div>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" id="ps-go" disabled>Importer</button></div></div>`);
    let lus = [];
    const apercu = ls => {
      const cles = new Set(lignes.map(cleDoublon));
      lus = ls.filter(l => !cles.has(cleDoublon(l)));
      const dbl = ls.length - lus.length;
      $('#ps-apercu', m.el).innerHTML = `${ls.length} ligne(s) lue(s)${dbl ? ` · ${dbl} déjà dans la liste (ignorée${dbl > 1 ? 's' : ''})` : ''} · <b>${lus.length} à importer</b>`;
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
      const r = await run(async () => { const out = []; for (let i = 0; i < lus.length; i += 200) out.push(...await GA.repo.upserter('prospection', lus.slice(i, i + 200))); return out; }, lus.length + ' ligne(s) importée(s)');
      if (r) { lignes.push(...r); m.close(); dessiner(); } else $('#ps-go', m.el).disabled = false;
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
