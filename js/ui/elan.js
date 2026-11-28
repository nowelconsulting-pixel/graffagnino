/* Élan commercial : action du moment, progression, victoires, célébrations, reprise de la tâche interrompue.
   Principes : récompenser les actions utiles et les résultats (pas le temps passé), ne jamais culpabiliser,
   toujours proposer une action possible, ne pas transformer une mauvaise nouvelle en bonne. */
window.GA = window.GA || {};

GA.elan = (function () {
  const { $, $$, esc, run, modal, fmtDate } = GA.ui;
  const UTILES = ['appel', 'email', 'rdv', 'visite', 'proposition'];
  const LS_REPRISE = 'ga.reprise.v1';
  let cache = { ex: [], ev: [], t: 0 };

  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const jourDe = s => String(s || '').slice(0, 10);
  const lundi = () => { const d = new Date(); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return d; };
  const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const prenom = u => (u && u.nom ? u.nom.split(' ')[0] : '');

  async function charger(force) {
    if (!force && Date.now() - cache.t < 20000) return cache;
    const [ex, ev] = await Promise.all([GA.svc.listExchanges().catch(() => []), GA.svc.listEvenements().catch(() => [])]);
    cache = { ex, ev, t: Date.now() };
    return cache;
  }
  const invalider = () => { cache.t = 0; };

  // Actions utiles d'un utilisateur : échanges commerciaux, étapes franchies, interlocuteurs ajoutés.
  function actions(uid, d) {
    const out = [];
    for (const e of d.ex) if (e.auteur_id === uid && UTILES.includes(e.type)) out.push({ date: jourDe(e.date), kind: e.type, pid: e.prospect_id });
    for (const e of d.ev) {
      if (e.auteur_id !== uid) continue;
      if (e.type === 'statut' && e.apres && e.avant && e.apres.statut !== 'abandonne' && GA.pipe.ordre(e.apres.statut) > GA.pipe.ordre(e.avant.statut)) out.push({ date: jourDe(e.created_at), kind: 'etape', to: e.apres.statut, pid: e.prospect_id });
      if (e.type === 'contact_ajout') out.push({ date: jourDe(e.created_at), kind: 'contact', pid: e.prospect_id });
    }
    return out;
  }

  function stats(uid, d) {
    const a = actions(uid, d), l = lundi(), today = GA.svc.today();
    const jours = [...Array(7)].map((_, i) => { const k = iso(plus(l, i)); return { k, n: a.filter(x => x.date === k).length, lab: ['L', 'M', 'M', 'J', 'V', 'S', 'D'][i], today: k === today }; });
    const debutSem = iso(l), depuis30 = iso(plus(new Date(), -30));
    const sem = a.filter(x => x.date >= debutSem);
    const m30 = a.filter(x => x.date >= depuis30);
    const actifs30 = new Set(m30.map(x => x.date)).size;
    return {
      semaine: sem.length, jours, joursActifsSemaine: jours.filter(j => j.n).length, actifs30,
      contacts30: m30.filter(x => x.kind === 'contact' || (x.kind === 'etape' && x.to === 'interlocuteur')).length,
      rdv30: m30.filter(x => x.kind === 'rdv' || x.kind === 'visite').length,
      propositions30: m30.filter(x => x.kind === 'proposition').length,
      objectif: Math.max(1, +(GA.pipe.seuils().objectif_hebdo || 5)),
    };
  }

  // Victoires récentes de l'équipe (21 jours) : uniquement des avancées réelles.
  function victoires(d) {
    const depuis = iso(plus(new Date(), -21)), out = [];
    const nom = id => (GA.store.prospects.find(p => p.id === id) || {}).nom;
    const qui = id => prenom(GA.store.users.find(u => u.id === id));
    for (const e of d.ev) {
      if (jourDe(e.created_at) < depuis || !nom(e.prospect_id)) continue;
      if (e.type === 'statut' && e.apres && e.avant && GA.pipe.ordre(e.apres.statut) > GA.pipe.ordre(e.avant.statut) && GA.pipe.ordre(e.apres.statut) >= 3 && e.apres.statut !== 'abandonne') {
        const s = e.apres.statut;
        out.push({ t: e.created_at, pid: e.prospect_id, ic: s === 'signe' || s === 'installe' ? '★' : '↗', g: s === 'signe' || s === 'installe',
          txt: { interlocuteur: 'Contact identifié', discussion: 'Échange engagé', negociation: 'Négociation ouverte', accord: 'Accord obtenu', signe: 'Emplacement signé', installe: 'Distributeur installé' }[s] || GA.pipe.etape(s).label, qui: qui(e.auteur_id) });
      }
      if (e.type === 'contact_modif' && e.apres && ['interesse', 'tres_interesse'].includes(e.apres.interet) && (!e.avant || e.avant.interet !== e.apres.interet))
        out.push({ t: e.created_at, pid: e.prospect_id, ic: '♥', txt: (e.apres.nom || e.apres.entreprise || 'L’interlocuteur') + ' est intéressé', qui: qui(e.auteur_id) });
      if (e.type === 'proposition') out.push({ t: e.created_at, pid: e.prospect_id, ic: '€', txt: 'Proposition envoyée', qui: qui(e.auteur_id) });
    }
    for (const x of d.ex) if ((x.type === 'rdv' || x.type === 'visite') && jourDe(x.date) >= depuis && nom(x.prospect_id))
      out.push({ t: x.date + 'T12:00:00', pid: x.prospect_id, ic: '◷', txt: x.type === 'rdv' ? 'Rendez-vous réalisé' : 'Visite sur place', qui: qui(x.auteur_id) });
    return out.sort((a, b) => String(b.t).localeCompare(String(a.t))).map(v => Object.assign(v, { nom: nom(v.pid) }));
  }

  /* ---------- Action du moment ---------- */
  // Candidats classés : ce qui rapproche le plus vite d'une signature passe en premier.
  function meilleuresActions() {
    const me = GA.auth.current(), today = GA.svc.today();
    const mine = GA.store.prospects.filter(p => GA.pipe.estOuvert(p) && (p.responsable_id === me.id || !p.responsable_id));
    const out = [];
    const add = (p, poids, titre, pourquoi, cta) => out.push({ p, poids: poids + GA.pipe.rangSignature(p) / 10000, titre, pourquoi, cta });
    for (const p of mine) {
      const o = GA.pipe.ordre(p.statut), pr = GA.pipe.principal(p), due = !p.bloque && p.date_relance && p.date_relance <= today;
      const action = String(p.prochaine_action || '').trim();
      if (p.statut === 'signe') { add(p, 95, 'Planifier l’installation', 'Le contrat est signé : l’installation fait entrer le site dans le réseau.', 'ouvrir'); continue; }
      if (GA.pipe.aReexaminer(p)) { add(p, 60 + o, 'Reprendre le dossier mis en pause', 'La date de reprise prévue est arrivée.', 'ouvrir'); continue; }
      if (p.bloque) continue;
      if (due && o >= 5) { add(p, 90 + o, action || 'Relancer pour conclure', (o === 6 ? 'Accord obtenu' : 'Négociation ouverte') + ' : chaque relance rapproche de la signature.', 'fait'); continue; }
      if (due) { add(p, 70 + o, action || 'Relancer ' + (pr ? pr.nom || pr.entreprise : 'le contact'), p.date_relance < today ? 'Relance prévue le ' + fmtDate(p.date_relance) + ' : c’est le bon moment.' : 'Relance prévue aujourd’hui.', 'fait'); continue; }
      if (!action) { add(p, 50 + o * 2, 'Définir la prochaine étape', 'Une prochaine action claire, et le dossier avance tout seul dans les relances.', 'ouvrir'); continue; }
      if (pr && o >= 3 && pr.interet === 'non_exprime') add(p, 40 + o, 'Recueillir l’avis de ' + (pr.nom || pr.entreprise), 'Savoir s’il est intéressé suffit pour en faire une belle opportunité.', 'ouvrir');
      else if (o <= 2 && !GA.pipe.contactsDe(p).length) add(p, 20 + (GA.pipe.potentielInfo(p).niveau === 'fort' ? 10 : 0), 'Trouver qui décide', 'Propriétaire, exploitant ou gestionnaire : un nom suffit pour démarrer.', 'ouvrir');
      else add(p, 30 + o, action, p.date_relance ? 'Prévu le ' + fmtDate(p.date_relance) + ' : vous pouvez prendre de l’avance.' : 'Prochaine étape du dossier.', 'fait');
    }
    return out.sort((a, b) => b.poids - a.poids);
  }

  /* ---------- « C'est fait » : compte rendu rapide + suite ---------- */
  const SUITE = {
    repere: 'Identifier le propriétaire ou l’exploitant', qualifie: 'Appeler le décideur pour présenter le concept', interlocuteur: 'Obtenir un premier échange',
    discussion: 'Fixer un rendez-vous sur place', negociation: 'Envoyer ou ajuster la proposition', accord: 'Préparer la convention', signe: 'Planifier l’installation',
  };
  function fait(p, opts) {
    opts = opts || {};
    let type = 'appel';
    const quick = [[1, 'Demain'], [3, '+3 j'], [7, '+1 sem.'], [14, '+2 sem.']];
    const s = GA.pipe.seuils();
    const suivante = GA.STATUTS.find(x => x.ordre === GA.pipe.ordre(p.statut) + 1 && x.ouvert);
    const m = modal(opts.titre || 'C’est fait 👍', `
      <p class="muted" style="margin-top:0"><b>${esc(p.nom)}</b>${p.prochaine_action ? ' · ' + esc(p.prochaine_action) : ''}</p>
      <form id="fa-form" novalidate>
        <div class="ex-types" id="fa-types">${GA.TYPES_ECHANGE.filter(t => t.key !== 'note').map(t => `<button type="button" class="chip ${t.key === type ? 'on' : ''}" data-type="${t.key}">${t.icon} ${t.label}</button>`).join('')}</div>
        <label class="fld"><span>En une phrase, ce qui s’est passé</span><textarea id="fa-text" rows="2" class="notes" placeholder="Ex. : le gérant est intéressé, il en parle à sa direction"></textarea></label>
        <label class="fld"><span>Et ensuite ?</span><input id="fa-next" value="${esc(SUITE[p.statut] || '')}"></label>
        <div class="two"><label class="fld"><span>Quand</span><input id="fa-date" type="date" value="${GA.pipe.plusJours(s.relance_jours)}"></label>
          <div class="quick" style="align-self:end;margin:0 0 12px">${quick.map(([n, l]) => `<button type="button" class="chip" data-add="${n}">${l}</button>`).join('')}</div></div>
        ${suivante && GA.perm.canEditProspect(GA.auth.current(), p) ? `<label class="chk"><input type="checkbox" id="fa-step"> Le dossier passe à « ${esc(suivante.label)} »</label>` : ''}
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div>
      </form>`);
    $$('#fa-types .chip', m.el).forEach(c => c.addEventListener('click', () => { type = c.dataset.type; $$('#fa-types .chip', m.el).forEach(x => x.classList.toggle('on', x === c)); }));
    $$('[data-add]', m.el).forEach(b => b.addEventListener('click', () => { $('#fa-date', m.el).value = GA.pipe.plusJours(+b.dataset.add); }));
    $('#fa-text', m.el).focus();
    $('#fa-form', m.el).addEventListener('submit', async e => {
      e.preventDefault();
      const texte = $('#fa-text', m.el).value.trim(), next = $('#fa-next', m.el).value.trim(), date = $('#fa-date', m.el).value;
      if (!texte) { GA.ui.toast('Une phrase suffit pour garder la trace.', 'err'); return; }
      if (!next) { GA.ui.toast('Indiquez la suite, même courte.', 'err'); return; }
      const step = $('#fa-step', m.el) && $('#fa-step', m.el).checked;
      const ok = await run(async () => {
        await GA.svc.addExchange(p.id, { type, date: GA.svc.today(), commentaire: texte });
        if (step) {
          const manq = GA.pipe.manques(p, suivante.key);
          if (manq.length) { await GA.svc.updateProspect(p.id, { prochaine_action: next, date_relance: date }); return { manq }; }
          await GA.svc.changerEtape(p, suivante.key, { prochaine_action: next, date_relance: date, commentaire: '' });
          return { etape: suivante.key };
        }
        await GA.svc.updateProspect(p.id, { prochaine_action: next, date_relance: date });
        return {};
      });
      if (!ok) return;
      m.close(); invalider();
      await GA.app.reload({ keepPanel: true });
      if (ok.etape) celebrer(ok.etape, p);
      else {
        const st = stats(GA.auth.current().id, await charger(true));
        GA.ui.toast(ok.manq ? 'Action enregistrée. Pour changer d’étape : ' + ok.manq.join(' ; ') : (st.semaine >= st.objectif ? `Action enregistrée · ${st.semaine} cette semaine, objectif atteint` : `Action enregistrée · ${st.semaine}/${st.objectif} cette semaine`), ok.manq ? '' : 'win');
      }
      if (opts.apres) opts.apres();
    });
  }

  /* ---------- Célébrations ---------- */
  const MESSAGES = {
    qualifie: 'Emplacement qualifié. Prochaine étape : trouver qui décide.',
    interlocuteur: 'Contact identifié. Le plus dur est souvent de commencer.',
    discussion: 'Échange engagé : c’est ici que tout se joue.',
    negociation: 'Négociation ouverte. La signature se rapproche.',
    accord: 'Accord obtenu ! Plus qu’une signature.',
  };
  function celebrer(cible, p) {
    invalider();
    if (cible === 'signe' || cible === 'installe') return fete(cible, p);
    GA.ui.toast(MESSAGES[cible] || 'Étape : ' + GA.pipe.etape(cible).label, MESSAGES[cible] ? 'win' : '');
  }
  function fete(cible, p) {
    const reduit = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const signes = GA.store.prospects.filter(x => x.statut === 'signe' || x.statut === 'installe').length;
    const el = document.createElement('div');
    el.className = 'celebr';
    const couleurs = ['#d79a1e', '#2f9e5b', '#263F1F', '#e8b64a', '#4a7a39'];
    el.innerHTML = `${reduit ? '' : `<div class="confetti">${[...Array(70)].map(() => `<i style="left:${Math.random() * 100}%;background:${couleurs[Math.floor(Math.random() * 5)]};animation-duration:${2 + Math.random() * 2.5}s;animation-delay:${Math.random() * .6}s"></i>`).join('')}</div>`}
      <div class="box"><div class="big">${cible === 'signe' ? '🎉' : '🍕'}</div>
        <h2>${cible === 'signe' ? 'Emplacement signé !' : 'Distributeur installé !'}</h2>
        <p><b>${esc(p.nom)}</b><br>${cible === 'signe' ? `${signes} signature${signes > 1 ? 's' : ''} au compteur. Prochaine étape : planifier l’installation.` : 'Le site rejoint le réseau GRAFFAGNINO.'}</p>
        <button class="btn primary lg">Continuer</button></div>`;
    document.body.appendChild(el);
    const close = () => el.remove();
    el.querySelector('button').addEventListener('click', close);
    el.addEventListener('click', e => { if (e.target === el) close(); });
    setTimeout(close, 12000);
  }

  /* ---------- Reprise ---------- */
  function suivre(id) { try { localStorage.setItem(LS_REPRISE, JSON.stringify({ id, t: Date.now() })); } catch (e) {} }
  function reprise() {
    try {
      const r = JSON.parse(localStorage.getItem(LS_REPRISE) || 'null');
      if (!r || Date.now() - r.t > 7 * 86400000) return null;
      const p = GA.store.prospects.find(x => x.id === r.id);
      return p && GA.pipe.estOuvert(p) ? { p, t: r.t } : null;
    } catch (e) { return null; }
  }

  return { charger, invalider, actions, stats, victoires, meilleuresActions, fait, celebrer, suivre, reprise, prenom };
})();
