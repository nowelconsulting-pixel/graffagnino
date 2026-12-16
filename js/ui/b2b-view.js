/* Onglet B2B : restaurateurs intéressés par les pizzas en marque blanche.
   Kanban ou tableau, fiche latérale à enregistrement automatique, historique des échanges. */
window.GA = window.GA || {};

GA.b2bView = (function () {
  const { $, $$, esc, fmtDate, fmtDateTime, avatar, overdue, run, modal, confirmBox } = GA.ui;
  const st = { q: '', statut: '', resp: '', mode: 'kanban' };
  try { const m = localStorage.getItem('ga.b2b.mode'); if (m) st.mode = m; } catch (e) {}
  let currentId = null, exType = 'appel', visible = [];

  const userById = id => GA.store.users.find(u => u.id === id);
  const lib = (list, k) => (list.find(x => x.key === k) || {}).label || '';
  const pill = k => { const s = GA.b2b.etape(k); return `<span class="pill" style="--c:${s.color}">${esc(s.label)}</span>`; };
  const euros = n => n == null ? '' : n.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' €';
  const enRetard = c => GA.b2b.estOuvert(c) && overdue(c.date_relance);
  const panel = () => $('#b2b-panel');

  function filtered() {
    const me = GA.auth.current(), q = st.q.toLowerCase();
    return GA.store.b2b.filter(c => {
      if (st.statut && c.statut !== st.statut) return false;
      if (st.resp === '__me' && c.responsable_id !== me.id) return false;
      if (st.resp && st.resp !== '__me' && c.responsable_id !== st.resp) return false;
      if (q && ![c.nom, c.commune, c.adresse, c.contact_nom, c.produits, c.prochaine_action, c.notes].join(' ').toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function kpis() {
    const ouverts = GA.store.b2b.filter(GA.b2b.estOuvert);
    const clients = GA.store.b2b.filter(c => c.statut === 'client');
    const cas = clients.map(GA.b2b.caMensuelEstime).filter(v => v != null);
    const ca = cas.reduce((a, b) => a + b, 0);
    const kpi = (l, v, s) => `<div class="kpi"><div class="kpi-l">${l}</div><div class="kpi-v">${v}</div>${s ? `<div class="kpi-s">${s}</div>` : ''}</div>`;
    return `<div class="kpis">${kpi('Prospects en cours', ouverts.length)}${kpi('Clients actifs', clients.length)}
      ${kpi('CA mensuel estimé des clients', cas.length ? euros(ca) : '—', clients.length ? `Estimation sur ${cas.length} client${cas.length > 1 ? 's' : ''} renseigné${cas.length > 1 ? 's' : ''} sur ${clients.length}` : 'Aucun client pour l’instant')}</div>`;
  }

  function toolbar() {
    return `<div class="toolbar">
      <div class="search"><span aria-hidden="true">⌕</span><input id="b2b-q" type="search" placeholder="Rechercher un restaurant, une commune, un contact…" value="${esc(st.q)}"></div>
      <select id="b2b-statut" aria-label="Étape"><option value="">Toutes les étapes</option>${GA.B2B_STATUTS.map(s => `<option value="${s.key}" ${st.statut === s.key ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>
      <select id="b2b-resp" aria-label="Responsable"><option value="">Tous les responsables</option><option value="__me" ${st.resp === '__me' ? 'selected' : ''}>Mes restaurateurs</option>${GA.store.users.map(u => `<option value="${esc(u.id)}" ${st.resp === u.id ? 'selected' : ''}>${esc(u.nom)}</option>`).join('')}</select>
    </div>`;
  }

  function relance(c) {
    if (!c.date_relance) return '<span class="muted">—</span>';
    return `<span class="${enRetard(c) ? 'late' : 'muted'}">${fmtDate(c.date_relance)}</span>`;
  }

  function kanban(list) {
    return `<div class="kanban">${GA.B2B_STATUTS.map(s => {
      const items = list.filter(c => c.statut === s.key);
      return `<div class="kcol" data-col="${s.key}"><div class="kcol-h"><span class="kdot" style="background:${s.color}"></span>${esc(s.label)}<span class="kcount">${items.length}</span></div>
        <div class="kcards">${items.map(c => {
          const ca = GA.b2b.caMensuelEstime(c);
          return `<div class="kcard" data-id="${esc(c.id)}" draggable="${GA.b2b.peutModifier(c)}" tabindex="0">
            <div class="kc-t">${esc(c.nom)}</div>
            <div class="kc-m"><span>${esc(lib(GA.B2B_TYPES, c.type_etablissement))}</span>${c.commune ? '<span>· ' + esc(c.commune) + '</span>' : ''}</div>
            ${ca != null ? `<div class="kc-m"><span>≈ ${euros(ca)} / mois (estimation)</span></div>` : ''}
            ${c.prochaine_action ? `<div class="kc-n">${esc(c.prochaine_action)}</div>` : ''}
            <div class="kc-f">${avatar(userById(c.responsable_id), 'sm')}${c.date_relance ? ' ' + relance(c) : ''}</div></div>`;
        }).join('')}</div></div>`;
    }).join('')}</div>`;
  }

  function table(list) {
    return `<div class="table-wrap"><table class="crm-table"><thead><tr><th>Établissement</th><th>Type</th><th>Commune</th><th>Étape</th><th>Responsable</th>
      <th>Pizzas / sem.</th><th>Prix HT</th><th>CA mensuel estimé</th><th>Prochaine action</th><th>Relance</th></tr></thead>
      <tbody>${list.map(c => { const u = userById(c.responsable_id), ca = GA.b2b.caMensuelEstime(c); return `<tr data-id="${esc(c.id)}" tabindex="0">
        <td><b>${esc(c.nom)}</b></td><td>${esc(lib(GA.B2B_TYPES, c.type_etablissement))}</td><td>${esc(c.commune)}</td><td>${pill(c.statut)}</td>
        <td class="t-user">${avatar(u)} ${u ? esc(u.nom) : '<span class="muted">Non attribué</span>'}</td>
        <td>${c.volume_semaine ?? '<span class="muted">—</span>'}</td><td>${c.prix_unitaire_ht != null ? euros(c.prix_unitaire_ht) : '<span class="muted">—</span>'}</td>
        <td>${ca != null ? euros(ca) : '<span class="muted">—</span>'}</td><td class="t-next">${esc(c.prochaine_action) || '<span class="muted">—</span>'}</td><td>${relance(c)}</td></tr>`; }).join('')}</tbody></table></div>`;
  }

  function render() {
    const body = $('#b2b-body');
    $$('#b2b-mode button').forEach(b => b.classList.toggle('on', b.dataset.mode === st.mode));
    if (GA.store.b2bAbsent) {
      $('#b2b-count').textContent = '';
      body.innerHTML = `<div class="empty"><p>${esc(GA.B2B_ABSENT)}</p>${GA.perm.isAdmin(GA.auth.current())
        ? '<p class="small">Ouvrez <a href="https://github.com/nowelconsulting-pixel/graffagnino/blob/main/supabase/011_b2b.sql" target="_blank" rel="noopener">supabase/011_b2b.sql</a>, copiez son contenu, puis dans Supabase : <b>SQL Editor → New query</b>, collez et <b>Run</b>. Rechargez ensuite la page.</p>'
        : '<p class="small">Prévenez l’administrateur.</p>'}</div>`;
      return;
    }
    const list = filtered();
    visible = list.map(c => c.id);
    $('#b2b-count').textContent = GA.store.b2b.length + ' restaurateur' + (GA.store.b2b.length > 1 ? 's' : '');
    body.innerHTML = kpis() + toolbar() + (GA.store.b2b.length
      ? (list.length ? (st.mode === 'table' ? table(list) : kanban(list)) : '<div class="empty"><p>Aucun restaurateur ne correspond à ces filtres.</p></div>')
      : '<div class="empty"><p>Aucun restaurateur pour l’instant.</p><button class="btn primary" data-new>+ Nouveau restaurateur</button></div>');
    bind(body);
    markActive();
  }

  function bind(body) {
    const q = $('#b2b-q', body);
    if (q) q.addEventListener('input', () => { st.q = q.value; const pos = q.selectionStart; render(); const n = $('#b2b-q'); n.focus(); n.setSelectionRange(pos, pos); });
    const fs = $('#b2b-statut', body); if (fs) fs.addEventListener('change', () => { st.statut = fs.value; render(); });
    const fr = $('#b2b-resp', body); if (fr) fr.addEventListener('change', () => { st.resp = fr.value; render(); });
    $$('[data-new]', body).forEach(b => b.addEventListener('click', nouveau));
    $$('tr[data-id], .kcard', body).forEach(r => {
      r.addEventListener('click', () => ouvrir(r.dataset.id));
      r.addEventListener('keydown', e => { if (e.key === 'Enter') ouvrir(r.dataset.id); });
    });
    $$('.kcard[draggable="true"]', body).forEach(c => {
      c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', c.dataset.id); c.classList.add('dragging'); });
      c.addEventListener('dragend', () => c.classList.remove('dragging'));
    });
    $$('.kcol', body).forEach(col => {
      col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', e => {
        e.preventDefault(); col.classList.remove('over');
        const c = GA.store.b2b.find(x => x.id === e.dataTransfer.getData('text/plain'));
        if (c && c.statut !== col.dataset.col) etapeDialog(c, col.dataset.col);
      });
    });
  }

  function nouveau() {
    const m = modal('Nouveau restaurateur', `<form id="b2b-new" novalidate>
      <label class="fld"><span>Nom de l’établissement *</span><input id="bn-nom" required></label>
      <label class="fld"><span>Type</span><select id="bn-type">${GA.B2B_TYPES.map(t => `<option value="${t.key}" ${t.key === 'restaurant' ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
      <label class="fld"><span>Commune</span><input id="bn-com"></label>
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Créer et ouvrir</button></div></form>`);
    $('#b2b-new', m.el).addEventListener('submit', async e => {
      e.preventDefault();
      const c = await run(() => GA.b2b.creer({ nom: $('#bn-nom', m.el).value, type_etablissement: $('#bn-type', m.el).value, commune: $('#bn-com', m.el).value }), 'Restaurateur ajouté');
      if (c) { m.close(); await GA.app.reload(); GA.app.openB2b(c.id); }
    });
  }

  // Changement d'étape : prochaine action (étape ouverte) ou motif (sans suite), comme le pipeline des emplacements.
  function etapeDialog(c, statut) {
    const s = GA.b2b.etape(statut);
    const in7 = (() => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toISOString().slice(0, 10); })();
    const m = modal('Passer à « ' + s.label + ' »', `<form id="b2b-etape" novalidate>
      <p class="muted" style="margin-top:0"><b>${esc(c.nom)}</b></p>
      ${s.ouvert ? `<label class="fld"><span>Prochaine action *</span><input id="be-next" value="${esc(c.prochaine_action)}" placeholder="Ex. : envoyer la grille tarifaire"></label>
        <label class="fld"><span>Date de relance</span><input id="be-date" type="date" value="${esc(c.date_relance && c.date_relance >= GA.svc.today() ? c.date_relance : in7)}"></label>`
      : statut === 'perdu' ? `<label class="fld"><span>Motif *</span><select id="be-motif"><option value="">Choisir…</option>${GA.B2B_MOTIFS_PERTE.map(x => `<option value="${x.key}">${esc(x.label)}</option>`).join('')}</select></label>
        <label class="fld"><span>Précision</span><input id="be-prec"></label>`
      : '<p>Bravo : ce restaurateur devient client. La date de relance est retirée ; vous pourrez en remettre une pour le suivi.</p>'}
      <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Valider</button></div></form>`);
    const v = sel => { const x = $(sel, m.el); return x ? x.value : undefined; };
    $('#b2b-etape', m.el).addEventListener('submit', async e => {
      e.preventDefault();
      const r = await run(() => GA.b2b.changerEtape(c.id, statut, { prochaine_action: v('#be-next'), date_relance: v('#be-date'), motif_perte: v('#be-motif'), motif_perte_precision: v('#be-prec') }), 'Étape : ' + s.label);
      if (r) { m.close(); await GA.app.reload({ keepPanel: true }); if (currentId === c.id) renderPanel(); }
    });
  }

  /* ---- Fiche latérale ---- */
  function prop(label, f, c, ed, type, extra) {
    const v = c[f] == null ? '' : c[f];
    const input = type === 'select' ? `<select data-f="${f}" ${ed ? '' : 'disabled'}>${extra}</select>`
      : type === 'textarea' ? `<textarea data-f="${f}" rows="1" ${ed ? '' : 'disabled'} placeholder="Vide">${esc(v)}</textarea>`
      : `<input data-f="${f}" type="${type || 'text'}" ${type === 'number' ? 'min="0" step="' + (f === 'prix_unitaire_ht' ? '0.01' : '1') + '"' : ''} value="${esc(v)}" ${ed ? '' : 'disabled'} placeholder="Vide">`;
    return `<div class="prop"><label>${label}</label><div class="pv">${input}</div></div>`;
  }
  const opts = (list, v, vide) => (vide ? `<option value="">${vide}</option>` : '') + list.map(x => `<option value="${x.key}" ${x.key === v ? 'selected' : ''}>${esc(x.label)}</option>`).join('');

  async function renderPanel() {
    const c = GA.store.b2b.find(x => x.id === currentId);
    if (!c) { fermer(); return; }
    const me = GA.auth.current(), ed = GA.b2b.peutModifier(c);
    const ex = (await run(() => GA.b2b.echanges(c.id))) || [];
    ex.sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at));
    const ca = GA.b2b.caMensuelEstime(c), resp = userById(c.responsable_id);
    const i = visible.indexOf(c.id);
    const respOpts = GA.perm.canAssignOthers(me)
      ? '<option value="">Non attribué</option>' + GA.store.users.filter(u => u.actif || u.id === c.responsable_id).map(u => `<option value="${esc(u.id)}" ${u.id === c.responsable_id ? 'selected' : ''}>${esc(u.nom)}</option>`).join('')
      : c.responsable_id ? `<option>${esc(resp ? resp.nom : '?')}</option>` : `<option value="">Non attribué</option><option value="${esc(me.id)}">${esc(me.nom)} (moi)</option>`;
    panel().innerHTML = `
    <div class="panel-top">
      <button class="icon-btn" data-nav="-1" ${i <= 0 ? 'disabled' : ''} aria-label="Restaurateur précédent">↑</button>
      <button class="icon-btn" data-nav="1" ${i < 0 || i >= visible.length - 1 ? 'disabled' : ''} aria-label="Restaurateur suivant">↓</button>
      <span class="grow"></span>
      ${GA.b2b.peutSupprimer() ? '<button class="btn ghost danger-t" data-del>Supprimer</button>' : ''}
      <button class="icon-btn" data-x aria-label="Fermer">✕</button>
    </div>
    <div class="panel-body">
      <textarea class="title-input" data-f="nom" rows="1" ${ed ? '' : 'disabled'} aria-label="Nom de l’établissement">${esc(c.nom)}</textarea>
      <div class="meta-line">B2B restaurateur · créé le ${fmtDate(c.created_at)} · mis à jour ${fmtDateTime(c.updated_at)}</div>
      ${ed ? '' : `<div class="ro">Lecture seule : ce restaurateur est suivi par ${esc(resp ? resp.nom : 'un autre utilisateur')}.</div>`}
      <div class="props">
        <div class="prop"><label>Étape</label><div class="pv"><select id="b2b-step" ${ed ? '' : 'disabled'}>${opts(GA.B2B_STATUTS, c.statut)}</select></div></div>
        ${c.statut === 'perdu' ? `<div class="prop"><label>Motif</label><div class="pv">${esc(lib(GA.B2B_MOTIFS_PERTE, c.motif_perte))}${c.motif_perte_precision ? ' · ' + esc(c.motif_perte_precision) : ''}</div></div>` : ''}
        <div class="prop"><label>Responsable</label><div class="pv"><select data-f="responsable_id" ${ed && (GA.perm.canAssignOthers(me) || !c.responsable_id) ? '' : 'disabled'}>${respOpts}</select></div></div>
        ${prop('Prochaine action', 'prochaine_action', c, ed, 'textarea')}
        ${prop('Date de relance', 'date_relance', c, ed, 'date')}
      </div>
      <h4>Établissement</h4><div class="props">
        ${prop('Type', 'type_etablissement', c, ed, 'select', opts(GA.B2B_TYPES, c.type_etablissement))}
        ${prop('Adresse', 'adresse', c, ed)}${prop('Commune', 'commune', c, ed)}
      </div>
      <h4>Contact</h4><div class="props">
        ${prop('Nom', 'contact_nom', c, ed)}${prop('Fonction', 'contact_fonction', c, ed)}${prop('Téléphone', 'telephone', c, ed, 'tel')}${prop('Email', 'email', c, ed, 'email')}
      </div>
      <h4>Offre marque blanche</h4><div class="props">
        ${prop('Produits', 'produits', c, ed, 'textarea')}
        ${prop('Pizzas par semaine', 'volume_semaine', c, ed, 'number')}
        ${prop('Prix unitaire HT (€)', 'prix_unitaire_ht', c, ed, 'number')}
        <div class="prop"><label>CA mensuel estimé</label><div class="pv" id="b2b-ca">${ca != null ? `<b>${euros(ca)}</b> <span class="muted small">estimation : pizzas/sem. × prix × 52 ÷ 12</span>` : '<span class="muted">Renseignez le volume et le prix</span>'}</div></div>
        ${prop('Conditions', 'conditions', c, ed, 'textarea')}
        ${prop('Logistique', 'logistique', c, ed, 'select', opts(GA.B2B_LOGISTIQUE, c.logistique, '—'))}
        ${prop('Fréquence de livraison', 'frequence_livraison', c, ed)}
        ${prop('Date de dégustation', 'date_degustation', c, ed, 'date')}
        ${prop('Première commande', 'date_premiere_commande', c, ed, 'date')}
      </div>
      <h4>Notes</h4>
      <textarea class="notes" data-f="notes" rows="3" ${ed ? '' : 'disabled'} placeholder="Notes libres…">${esc(c.notes)}</textarea>
      <h4>Historique des échanges <span class="muted small">${ex.length}</span></h4>
      ${ed ? `<form class="composer" id="b2b-ex">
        <div class="ex-types">${GA.TYPES_ECHANGE.map(t => `<button type="button" class="chip ${t.key === exType ? 'on' : ''}" data-type="${t.key}"><span aria-hidden="true">${t.icon}</span> ${t.label}</button>`).join('')}
          <input type="date" id="b2b-ex-date" value="${GA.svc.today()}" aria-label="Date de l’échange"></div>
        <textarea id="b2b-ex-text" rows="2" placeholder="Compte rendu… (Ctrl + Entrée pour ajouter)"></textarea>
        <div class="ex-actions"><button class="btn primary" type="submit">Ajouter</button></div></form>` : ''}
      <ol class="timeline">${ex.length ? ex.map(e => {
        const t = GA.TYPES_ECHANGE.find(x => x.key === e.type) || { label: e.type, icon: '•' }, a = userById(e.auteur_id);
        return `<li><span class="tl-ic t-${esc(e.type)}" aria-hidden="true">${t.icon}</span><div class="tl-b">
          <div class="tl-h"><b>${esc(t.label)}</b> · ${fmtDate(e.date)} · <span class="muted">${esc(a ? a.nom : '?')}</span>
          ${GA.perm.isAdmin(me) || e.auteur_id === me.id ? `<button class="link small" data-delex="${esc(e.id)}">Supprimer</button>` : ''}</div>
          <div class="tl-c">${esc(e.commentaire)}</div></div></li>`;
      }).join('') : '<li class="muted">Aucun échange enregistré.</li>'}</ol>
    </div>`;
    bindPanel(c, ex);
    $$('#b2b-panel textarea:not(#b2b-ex-text)').forEach(t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; });
  }

  function bindPanel(c, ex) {
    const root = panel();
    $('[data-x]', root).addEventListener('click', fermer);
    $$('[data-nav]', root).forEach(b => b.addEventListener('click', () => { const n = visible[visible.indexOf(c.id) + +b.dataset.nav]; if (n) GA.app.openB2b(n); }));
    const del = $('[data-del]', root); if (del) del.addEventListener('click', async () => {
      if (!await confirmBox('Supprimer le restaurateur', `Supprimer « ${c.nom} » et son historique ? Cette action est définitive.`, 'Supprimer', true)) return;
      if (await run(() => GA.b2b.supprimer(c.id).then(() => true), 'Restaurateur supprimé')) { fermer(); await GA.app.reload(); }
    });
    const step = $('#b2b-step', root);
    if (step) step.addEventListener('change', () => { const v = step.value; step.value = c.statut; etapeDialog(c, v); });
    $$('[data-f]', root).forEach(inp => {
      const f = inp.dataset.f;
      const save = async () => {
        const cur = c[f] == null ? '' : String(c[f]);
        if (inp.value === cur) return;
        const r = await run(() => GA.b2b.modifier(c.id, { [f]: f === 'responsable_id' && !inp.value ? null : inp.value }));
        if (r) { Object.assign(c, r); await GA.app.reload({ keepPanel: true }); if (['volume_semaine', 'prix_unitaire_ht', 'responsable_id'].includes(f)) renderPanel(); }
        else inp.value = cur;
      };
      if (inp.tagName === 'SELECT' || inp.type === 'date') inp.addEventListener('change', save);
      else { inp.addEventListener('blur', save); if (inp.tagName === 'INPUT' || inp.classList.contains('title-input')) inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } }); }
    });
    $$('.chip[data-type]', root).forEach(ch => ch.addEventListener('click', () => { exType = ch.dataset.type; $$('.chip[data-type]', root).forEach(x => x.classList.toggle('on', x === ch)); $('#b2b-ex-text').focus(); }));
    const form = $('#b2b-ex', root);
    if (form) {
      const submit = async () => {
        const r = await run(() => GA.b2b.ajouterEchange(c.id, { type: exType, date: $('#b2b-ex-date').value, commentaire: $('#b2b-ex-text').value }), 'Échange ajouté');
        if (r) { await GA.app.reload({ keepPanel: true }); await renderPanel(); const t = $('#b2b-ex-text'); if (t) t.focus(); }
      };
      form.addEventListener('submit', e => { e.preventDefault(); submit(); });
      $('#b2b-ex-text').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } });
    }
    $$('[data-delex]', root).forEach(b => b.addEventListener('click', async () => {
      if (!await confirmBox('Supprimer l’échange', 'Supprimer cette entrée de l’historique ?', 'Supprimer', true)) return;
      if (await run(() => GA.b2b.supprimerEchange(c, ex.find(e => e.id === b.dataset.delex)).then(() => true), 'Échange supprimé')) renderPanel();
    }));
  }

  async function ouvrir(id) { GA.app.openB2b(id); }
  async function open(id) {
    if (!visible.length) visible = filtered().map(c => c.id);
    currentId = id; panel().hidden = false; document.body.classList.add('panel-open');
    await renderPanel(); markActive();
  }
  function fermer() {
    if (!currentId && panel().hidden) return;
    currentId = null; panel().hidden = true; panel().innerHTML = '';
    document.body.classList.remove('panel-open'); markActive();
    if (location.hash.startsWith('#b2b-')) history.replaceState(null, '', '#b2b');
  }
  function markActive() { $$('#b2b-body [data-id]').forEach(r => r.classList.toggle('active', r.dataset.id === currentId)); }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && currentId && !$('.modal-wrap') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) fermer();
  });

  return {
    init() {
      $$('#b2b-mode button').forEach(b => b.addEventListener('click', () => { st.mode = b.dataset.mode; try { localStorage.setItem('ga.b2b.mode', st.mode); } catch (e) {} render(); }));
      $('#b2b-new').addEventListener('click', () => { if (GA.store.b2bAbsent) GA.ui.toast(GA.B2B_ABSENT, 'err'); else nouveau(); });
    },
    render, open, fermer,
    current: () => currentId,
    refreshPanel() { if (currentId) renderPanel(); },
  };
})();
