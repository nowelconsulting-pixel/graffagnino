/* Ajouts de l'application à la carte verrouillée — chargé DANS le cadre de la carte par js/ui/map-view.js.
   carte/carte.html n'est pas modifiée : ce script utilise la carte Leaflet qu'elle a créée (« map »)
   et dialogue avec l'application (window.parent.GA, même site).
   - barre de recherche d'adresse (géocodeur IGN) ;
   - « + Emplacement » : clic sur la carte → marqueur → création d'une fiche positionnée ;
   - calque « Fiches CRM » : toutes les fiches positionnées, couleur de l'étape, clic → ouvrir la fiche ;
   - calque « Réseau et concurrents » : laboratoires, distributeurs (rayon du malus de proximité), concurrents déclarés ;
   - calque « Étude de sourcing » : lieux d'une étude affichée depuis Opportunités. */
(function () {
  if (window.__gaAjouts) return;
  window.__gaAjouts = true;
  const GA = window.parent && window.parent.GA;
  if (!GA || typeof map === 'undefined') return;
  const GEO = 'https://data.geopf.fr/geocodage';
  // La taille du cadre change quand l'application masque le panneau des zones (téléphone) : Leaflet doit le savoir.
  setTimeout(() => map.invalidateSize(), 0);
  // Téléphone : une fiche ouverte sur la carte se place sous la barre d'outils et au-dessus des boutons du bas.
  if (window.innerWidth <= 760) Object.assign(L.Popup.prototype.options, { autoPanPaddingTopLeft: L.point(10, 120), autoPanPaddingBottomRight: L.point(10, 70) });
  const esc = GA.ui.esc;

  /* ---- Styles ---- */
  const css = document.createElement('style');
  css.textContent = `
  .ga-bar{position:absolute;z-index:1001;top:10px;left:50%;transform:translateX(-50%);display:flex;gap:6px;width:min(820px,calc(100% - 120px));font:13px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  .ga-search{position:relative;flex:1}
  .ga-search input{width:100%;box-sizing:border-box;height:36px;border:1px solid #c9ced6;border-radius:8px;padding:0 12px;font-size:14px;box-shadow:0 2px 8px #0002;background:#fff}
  .ga-sugg{position:absolute;top:40px;left:0;right:0;background:#fff;border:1px solid #c9ced6;border-radius:8px;box-shadow:0 6px 18px #0003;overflow:hidden}
  .ga-sugg button{display:block;width:100%;text-align:left;border:0;background:#fff;padding:8px 12px;cursor:pointer;font:inherit}
  .ga-sugg button:hover,.ga-sugg button.on{background:#f1f3f5}
  .ga-add{height:36px;border:0;border-radius:8px;padding:0 14px;background:#263F1F;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 8px #0003;white-space:nowrap}
  .ga-add.on{background:#f08c00}
  .ga-hint{position:absolute;z-index:1001;top:54px;left:50%;transform:translateX(-50%);background:#1d2430;color:#fff;border-radius:6px;padding:5px 10px;font:12.5px system-ui,sans-serif}
  .leaflet-container.ga-adding{cursor:crosshair}
  .ga-pop{font:13px system-ui,sans-serif;min-width:220px}
  .ga-pop b{font-size:14px}
  .ga-pop input{width:100%;box-sizing:border-box;border:1px solid #c9ced6;border-radius:6px;padding:6px 8px;margin:6px 0;font-size:14px}
  .ga-pop .muted{color:#5d6675;font-size:12px}
  .ga-pop button{border:0;border-radius:6px;padding:6px 10px;background:#263F1F;color:#fff;cursor:pointer;font:600 12.5px system-ui,sans-serif;margin-top:4px}
  .ga-pop button.sec{background:#fff;color:#1d2430;border:1px solid #c9ced6}
  .ga-pin{width:16px;height:16px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:2px solid #fff;box-shadow:0 1px 4px #0006}
  @media (max-width:760px){.ga-bar{width:calc(100% - 70px);left:auto;right:10px;transform:none}}`;
  document.head.appendChild(css);

  /* ---- Barre : recherche + ajout ---- */
  const bar = document.createElement('div');
  bar.className = 'ga-bar';
  bar.innerHTML = `<div class="ga-search"><input type="search" placeholder="Rechercher une adresse, une ville, un lieu…" aria-label="Rechercher un lieu"><div class="ga-sugg" hidden></div></div>
    <button class="ga-add" type="button" title="Cliquez ensuite sur la carte pour placer un emplacement">+ Emplacement</button>`;
  document.getElementById('map').appendChild(bar);
  L.DomEvent.disableClickPropagation(bar); L.DomEvent.disableScrollPropagation(bar);
  const input = bar.querySelector('input'), sugg = bar.querySelector('.ga-sugg'), addBtn = bar.querySelector('.ga-add');
  let found = null, items = [], sel = -1, timer = null;

  async function search(q) {
    try {
      const r = await fetch(GEO + '/search?limit=6&q=' + encodeURIComponent(q));
      const d = await r.json();
      return (d.features || []).map(f => ({ label: f.properties.label, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], type: f.properties.type }));
    } catch (e) { return []; }
  }
  function showSugg() {
    sugg.hidden = !items.length;
    sugg.innerHTML = items.map((it, i) => `<button type="button" class="${i === sel ? 'on' : ''}" data-i="${i}">${esc(it.label)}</button>`).join('');
    sugg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => choose(items[+b.dataset.i])));
  }
  function choose(it) {
    if (!it) return;
    sugg.hidden = true; input.value = it.label;
    map.flyTo([it.lat, it.lon], it.type === 'municipality' ? 14 : 18, { duration: 0.8 });
    if (found) map.removeLayer(found);
    found = L.marker([it.lat, it.lon]).addTo(map);
    found.bindPopup(newForm(it.lat, it.lon, it.type === 'municipality' ? '' : it.label)).openPopup();
    bindForm(found, it.lat, it.lon);
  }
  input.addEventListener('input', () => {
    clearTimeout(timer); const q = input.value.trim();
    if (q.length < 3) { items = []; showSugg(); return; }
    timer = setTimeout(async () => { items = await search(q); sel = -1; showSugg(); }, 250);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); showSugg(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); showSugg(); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(items[sel >= 0 ? sel : 0]); }
    else if (e.key === 'Escape') { sugg.hidden = true; }
  });

  /* ---- Ajout d'un emplacement ---- */
  let adding = false, hint = null;
  function setAdding(on) {
    adding = on; addBtn.classList.toggle('on', on); addBtn.textContent = on ? 'Annuler' : '+ Emplacement';
    map.getContainer().classList.toggle('ga-adding', on);
    if (on && !hint) { hint = document.createElement('div'); hint.className = 'ga-hint'; hint.textContent = 'Cliquez sur la carte à l’endroit de l’emplacement'; document.getElementById('map').appendChild(hint); }
    if (!on && hint) { hint.remove(); hint = null; }
  }
  addBtn.addEventListener('click', () => setAdding(!adding));

  function nearestZone(lat, lon) {
    let best = null;
    GA.ZONES.forEach(z => { const d = GA.entreprises.distanceM(lat, lon, z.lat, z.lon); if (!best || d < best.d) best = { z, d }; });
    return best;
  }
  function newForm(lat, lon, label) {
    const nz = nearestZone(lat, lon);
    const zoneTxt = nz && nz.d <= 1500 ? `Zone la plus proche : <b>${esc(nz.z.id)}</b> ${esc(nz.z.nom)} (${nz.d} m)` : 'Hors des 57 zones de l’étude';
    return `<form class="ga-pop" data-new><b>Nouvel emplacement</b>
      <div class="muted" data-addr>${label ? esc(label) : 'Recherche de l’adresse…'}</div>
      <input name="nom" placeholder="Nom de l’emplacement (ex. : parking face à…)" required>
      <div class="muted">${zoneTxt}</div>
      <button type="submit">Créer la fiche</button> <button type="button" class="sec" data-cancel>Annuler</button></form>`;
  }
  async function reverse(lat, lon) {
    try {
      const r = await fetch(`${GEO}/reverse?lat=${lat}&lon=${lon}&limit=1`);
      const f = ((await r.json()).features || [])[0];
      if (f && GA.entreprises.distanceM(lat, lon, f.geometry.coordinates[1], f.geometry.coordinates[0]) < 150)
        return { adresse: f.properties.name || '', commune: f.properties.city || '', label: f.properties.label };
      // Loin de toute adresse (champ, bord de route) : on garde au moins la commune.
      const geom = JSON.stringify({ type: 'Point', coordinates: [lon, lat] });
      const r2 = await fetch('https://apicarto.ign.fr/api/limites-administratives/commune?geom=' + encodeURIComponent(geom));
      const c = ((await r2.json()).features || [])[0];
      return c ? { adresse: '', commune: c.properties.nom_com, label: 'Sans adresse · ' + c.properties.nom_com } : null;
    } catch (e) { return null; }
  }
  function bindForm(marker, lat, lon) {
    let addr = null;
    const onOpen = async () => {
      const el = marker.getPopup().getElement(); if (!el) return;
      const form = el.querySelector('[data-new]'); if (!form || form.dataset.bound) return;
      form.dataset.bound = '1';
      form.querySelector('input').focus();
      form.querySelector('[data-cancel]').addEventListener('click', () => { map.removeLayer(marker); if (marker === found) found = null; });
      reverse(lat, lon).then(a => { addr = a; const t = form.querySelector('[data-addr]'); if (t) t.textContent = a ? a.label : 'Adresse non trouvée'; });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const nom = form.querySelector('input').value.trim();
        if (!nom) { form.querySelector('input').focus(); return; }
        const nz = nearestZone(lat, lon);
        const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Création…';
        const p = await GA.ui.run(() => GA.svc.createProspect({
          nom, lat, lon, zone_id: nz && nz.d <= 1500 ? nz.z.id : '',
          adresse: addr ? addr.adresse : '', commune: addr ? addr.commune : (nz && nz.d <= 1500 ? nz.z.com : ''),
        }), 'Fiche créée : ' + nom);
        if (p) {
          map.removeLayer(marker); if (marker === found) found = null; await GA.app.reload(); GA.app.openProspect(p.id);
          // Score calculé en arrière-plan (sans bloquer) ; visible ensuite dans la fiche et dans Opportunités.
          GA.scoreView.analyserFiche(p).then(async () => { await GA.app.reload({ keepPanel: true }); if (GA.panel.current() === p.id) GA.panel.open(p.id); }).catch(() => {});
        }
        else { btn.disabled = false; btn.textContent = 'Créer la fiche'; }
      });
    };
    marker.on('popupopen', onOpen);
    if (marker.isPopupOpen()) onOpen();
  }
  map.on('click', e => {
    if (!adding) return;
    setAdding(false);
    const { lat, lng } = e.latlng;
    const mk = L.marker([lat, lng], { draggable: false }).addTo(map);
    mk.bindPopup(newForm(lat, lng, ''), { closeOnClick: false }).openPopup();
    bindForm(mk, lat, lng);
  });

  /* ---- Calque des fiches CRM positionnées ---- */
  const layer = L.layerGroup().addTo(map);
  function pinIcon(color) {
    return L.divIcon({ className: '', html: `<div class="ga-pin" style="background:${color}"></div>`, iconSize: [16, 16], iconAnchor: [8, 18], popupAnchor: [0, -16] });
  }
  function refresh() {
    layer.clearLayers();
    (GA.store.prospects || []).filter(p => p.lat != null && p.lon != null).forEach(p => {
      const s = GA.ui.statut(p.statut);
      const mk = L.marker([p.lat, p.lon], { icon: pinIcon(s.color), title: p.nom, opacity: p.statut === 'abandonne' ? 0.45 : 1 }).addTo(layer);
      const f = GA.pipe ? GA.pipe.potentiel(p) : null;
      mk.bindPopup(`<div class="ga-pop"><b>${esc(p.nom)}</b><div class="muted">${esc(s.label)}${p.zone_id ? ' · zone ' + esc(p.zone_id) : ''}${p.commune ? ' · ' + esc(p.commune) : ''}</div>
        ${f ? `<div style="margin-top:4px">Score <b>${f.total}</b>/100 · priorité ${f.priorite}</div>` : ''}
        ${p.prochaine_action ? `<div style="margin-top:4px">${esc(p.prochaine_action)}</div>` : ''}<button type="button" data-open>Ouvrir la fiche</button>
        ${GA.perm.canDeleteProspect(GA.auth.current(), p) ? ' <button type="button" class="sec" data-del style="color:#c92a2a">Supprimer</button>' : ''}</div>`);
      mk.on('popupopen', () => {
        const el = mk.getPopup().getElement();
        const b = el.querySelector('[data-open]'); if (b) b.onclick = () => GA.app.openProspect(p.id);
        const d = el.querySelector('[data-del]'); if (d) d.onclick = async () => {
          if (!await GA.ui.confirmBox('Supprimer la fiche', `Supprimer « ${p.nom} » et son historique ? Cette action est définitive.`, 'Supprimer', true)) return;
          if (await GA.ui.run(() => GA.svc.deleteProspect(p.id).then(() => true), 'Fiche supprimée')) { map.closePopup(); await GA.app.reload(); }
        };
      });
    });
  }
  /* ---- Réseau (laboratoires, distributeurs installés) et concurrents déclarés ---- */
  const reseau = L.layerGroup().addTo(map);
  const sq = (bg, txt) => L.divIcon({ className: '', html: `<div class="ga-site" style="background:${bg}">${txt}</div>`, iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -10] });
  function refreshReseau() {
    reseau.clearLayers();
    const R = GA.moteur && GA.moteur.reglagesSync ? GA.moteur.reglagesSync() : { proximite: [] };
    const rayon = Math.max(0, ...(R.proximite || []).map(x => x.km)) * 1000;
    (GA.store.sites || []).filter(s => s.lat != null && s.lon != null && s.statut !== 'retire').forEach(s => {
      const labo = s.type === 'laboratoire', hyp = s.statut === 'hypothetique';
      L.marker([s.lat, s.lon], { icon: sq(labo ? '#263F1F' : hyp ? '#9aa1ab' : '#c2255c', labo ? 'L' : 'D'), title: s.nom, zIndexOffset: 500 }).addTo(reseau)
        .bindPopup(`<div class="ga-pop"><b>${esc(s.nom)}</b><div class="muted">${labo ? 'Laboratoire · livraison jusqu’à ' + (s.distance_max_km || 10) + ' km' : 'Distributeur ' + esc(String(s.statut).replace('_', ' '))}${s.commune ? ' · ' + esc(s.commune) : ''}</div>${s.infos ? `<div style="margin-top:4px">${esc(s.infos)}</div>` : ''}</div>`);
      if (!labo && !hyp && rayon) L.circle([s.lat, s.lon], { radius: rayon, color: '#c2255c', weight: 1, dashArray: '4 4', fill: false, interactive: false }).addTo(reseau);
    });
    (GA.store.concurrents || []).filter(c => c.lat != null && c.lon != null).forEach(c => {
      L.marker([c.lat, c.lon], { icon: sq('#495057', '×'), title: c.nom }).addTo(reseau)
        .bindPopup(`<div class="ga-pop"><b>${esc(c.nom)}</b><div class="muted">Concurrent${c.type ? ' · ' + esc(c.type) : ''}${c.commune ? ' · ' + esc(c.commune) : ''}</div>${c.notes ? `<div style="margin-top:4px">${esc(c.notes)}</div>` : ''}</div>`);
    });
  }

  /* ---- Lieux d'une étude de sourcing (affichés depuis Opportunités) ---- */
  const etude = L.layerGroup().addTo(map);
  function showLieux(list, opts) {
    etude.clearLayers();
    (list || []).forEach(x => {
      const c = x.decision === 'ecarte' ? '#adb5bd' : x.decision === 'retenu' ? '#2b8a3e' : (x.color || '#1f6fd1');
      L.circleMarker([x.lat, x.lon], { radius: 7, color: '#fff', weight: 2, fillColor: c, fillOpacity: .95 }).addTo(etude)
        .bindTooltip(`${esc(x.nom)}${x.note != null ? ' · ' + x.note + '/100' : ''}`)
        .on('click', () => { if (opts && opts.onClick) opts.onClick(x.id); });
    });
    if (opts && opts.centre) L.circle([opts.centre.lat, opts.centre.lon], { radius: opts.centre.rayon, color: '#1f6fd1', weight: 1, fill: false, dashArray: '6 6', interactive: false }).addTo(etude);
    if (list && list.length && (!opts || opts.fit !== false)) map.fitBounds(L.latLngBounds(list.map(x => [x.lat, x.lon])).pad(0.15));
  }

  /* ---- Points d'intérêt autour des 57 zones, filtrables par catégorie (bouton 🎯) : ce qui rend une zone attractive
     et les concurrents pizza. Simple affichage OpenStreetMap (aucune étude ne tourne ici) ; casiers, distributeurs,
     stations et supermarchés portent la note « installable vite » du moteur d'exploration. ---- */
  const CATS = [['supermarche', '🛒', 'Supermarchés'], ['station', '⛽', 'Stations-service'], ['gare', '🚉', 'Gares'], ['commercial', '🏬', 'Centres commerciaux'],
    ['loisirs', '🎬', 'Loisirs, sport, cinéma'], ['casier', '📦', 'Casiers à colis'],
    // Distributeurs déjà installés, par produit (mêmes familles que la carte GlobalVendingSpot, données OpenStreetMap).
    ['d_pain', '🥖', 'Pain', 'p', /bread|baguette|bakery|pastr/], ['d_lait', '🥛', 'Lait', 'p', /milk|dairy/], ['d_oeufs', '🥚', 'Œufs', 'p', /egg/],
    ['d_legumes', '🥕', 'Fruits et légumes', 'p', /fruit|vegetable|potato|produce/], ['d_viande', '🥩', 'Viande', 'p', /meat|sausage/], ['d_fromage', '🧀', 'Fromage', 'p', /cheese/],
    ['d_ferme', '🌾', 'Autres produits fermiers', 'p', /farm|honey|local|organic|\bbio\b|flower/], ['d_glaces', '🍦', 'Glaces', 'p', /ice_cream/],
    ['d_alim', '🍽', 'Alimentation', 'p', /food|meal|grocer|seafood|oyster|fish/], ['d_cafe', '☕', 'Café et boissons chaudes', 'p', /coffee|hot_drink|\btea\b/],
    ['d_boissons', '🥤', 'Boissons (et snacks)', 'p', /drink|beverage|water|juice|soda|beer|wine/], ['d_snacks', '🍫', 'Snacks et confiseries', 'p', /snack|sweet|confection|chocolate|candy/],
    ['d_hygiene', '🧴', 'Hygiène', 'p', /condom|hygien|sanitary|toiletr/], ['d_journaux', '📰', 'Journaux', 'p', /newspaper|magazine/], ['d_autres', '🛍', 'Autres produits', 'p', /./],
    ['pizzeria', '🍕', 'Pizzerias', 'c'], ['distrib_pizza', '🤖', 'Distributeurs de pizza', 'c']];
  const groupes = Object.fromEntries(CATS.map(([k]) => [k, L.layerGroup()]));
  const nb = {};
  let filtres = {}; try { filtres = JSON.parse(localStorage.getItem('ga.carte.filtres') || '{}'); } catch (e) { /* préférences indisponibles */ }
  CATS.forEach(([k]) => { if (filtres[k] !== false) groupes[k].addTo(map); });
  let ecartees = {}, voirEcartees = filtres.ecartees !== false;   // zones écartées (voir plus bas)
  const pic = (e, titre) => L.divIcon({ className: '', html: `<div class="ga-fac" title="${esc(titre)}">${e}</div>`, iconSize: [24, 24], iconAnchor: [12, 12], popupAnchor: [0, -10] });
  const LAB = Object.fromEntries(CATS.map(([k, , l]) => [k, l])), ICO = Object.fromEntries(CATS.map(([k, i]) => [k, i]));
  function ficheIci(mk, lat, lon, nom) {
    mk.on('popupopen', () => {
      const b = mk.getPopup().getElement().querySelector('[data-fiche]'); if (!b) return;
      b.onclick = () => {
        mk.closePopup();
        const n = L.marker([lat, lon]).addTo(map);
        n.bindPopup(newForm(lat, lon, ''), { closeOnClick: false }).openPopup();
        const inp = n.getPopup().getElement().querySelector('input[name=nom]'); if (inp) inp.value = nom;
        bindForm(n, lat, lon);
      };
    });
  }
  const PRODUITS = CATS.filter(c => c[3] === 'p');
  function produit(v) { const l = String(v || '').split(';').map(x => x.trim()).filter(x => x && GA.exploration.distribUtile(x)); for (const c of PRODUITS) if (l.some(x => c[4].test(x))) return c[0]; return null; }
  function classer(t) {
    if (t.amenity === 'vending_machine' && !gvs && !/pizza/.test(t.vending || '') && !/parcel|locker/.test(t.vending || '')) return produit(t.vending);
    if (/^(station|halt)$/.test(t.railway || '') && t.station !== 'subway' && !garesSncf) return 'gare';
    if (t.shop === 'mall' || t.landuse === 'retail') return 'commercial';
    if (/^(cinema|theatre)$/.test(t.amenity || '') || /^(sports_centre|bowling_alley|fitness_centre|stadium)$/.test(t.leisure || '')) return 'loisirs';
    return null;
  }
  /* Distributeurs de toute la France (fichier GlobalVendingSpot, d'après OpenStreetMap, copié par tools/make_distributeurs.py) :
     plus complet que notre recherche autour des zones (machines classées aussi d'après leur nom). Points dessinés sur un
     canevas pour rester fluide avec ~8 000 machines ; les distributeurs de pizza gardent leur icône 🤖. */
  const GVS = { pizza: 'distrib_pizza', bread: 'd_pain', milk: 'd_lait', eggs: 'd_oeufs', produce: 'd_legumes', meat: 'd_viande', cheese: 'd_fromage',
    other_farm: 'd_ferme', ice_cream: 'd_glaces', food: 'd_alim', hot_drinks: 'd_cafe', drinks: 'd_boissons', drinks_snacks: 'd_boissons',
    snacks: 'd_snacks', hygiene: 'd_hygiene', newspapers: 'd_journaux' };
  const COUL = { d_pain: '#b7791f', d_lait: '#4dabf7', d_oeufs: '#f2c94c', d_legumes: '#2f9e44', d_viande: '#c92a2a', d_fromage: '#e8a317', d_ferme: '#5c940d',
    d_glaces: '#f783ac', d_alim: '#e8590c', d_cafe: '#6f4e37', d_boissons: '#1971c2', d_snacks: '#9c36b5', d_hygiene: '#0ca678', d_journaux: '#495057', d_autres: '#868e96' };
  let gvs = null, garesSncf = null;
  const rendu = L.canvas({ padding: 0.5 });
  function dessinerDistributeurs() {
    PRODUITS.forEach(([k]) => { groupes[k].clearLayers(); nb[k] = 0; }); groupes.distrib_pizza.clearLayers(); nb.distrib_pizza = 0;
    gvs.d.forEach(([lat, lon, kind, commune, ref]) => {
      const k = GVS[kind] || 'd_autres', nom = 'Distributeur · ' + LAB[k], nz = nearestZone(lat, lon);
      const html = `<div class="ga-pop"><b>${esc(nom)}</b><div class="muted">${k === 'distrib_pizza' ? 'Concurrent' : 'Distributeur déjà installé : emplacement qui accepte une machine'} · ${esc(commune)}${zoneTxt(nz)}</div>
        <div style="margin-top:6px">${ref ? `<a href="https://www.openstreetmap.org/${esc(ref)}" target="_blank" rel="noopener">Voir sur OpenStreetMap</a> · ` : ''}<button type="button" data-fiche>Créer une fiche ici</button></div></div>`;
      const mk = k === 'distrib_pizza' ? L.marker([lat, lon], { icon: pic(ICO[k], nom), keyboard: false })
        : L.circleMarker([lat, lon], { renderer: rendu, radius: 6, color: '#fff', weight: 1.5, fillColor: COUL[k], fillOpacity: 0.95 }).bindTooltip(ICO[k] + ' ' + LAB[k] + ' · ' + commune);
      mk.addTo(groupes[k]).bindPopup(html); nb[k]++;
      ficheIci(mk, lat, lon, nom + ' · ' + commune);
    });
  }
  // Gares : liste SNCF complète (data/gares.json, avec fréquentation), plutôt que les seules gares proches des zones.
  async function chargerGares() {
    try { const r = await fetch(new URL('data/gares.json', window.parent.location.href)); if (r.ok) garesSncf = (await r.json()).gares; } catch (e) { /* fichier absent : gares OpenStreetMap */ }
    if (!garesSncf || !garesSncf.length) { garesSncf = null; return; }
    groupes.gare.clearLayers(); nb.gare = 0;
    garesSncf.forEach(([nom, lat, lon, voy]) => {
      const txt = 'Gare ' + nom + ' · ' + (voy ? (voy / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' M voyageurs/an' : 'fréquentation non publiée'), nz = nearestZone(lat, lon);
      const mk = L.circleMarker([lat, lon], { renderer: rendu, radius: voy > 1e6 ? 7 : 5, color: '#111', weight: 1.5, fillColor: '#fff', fillOpacity: 1 }).bindTooltip('🚉 ' + txt)
        .bindPopup(`<div class="ga-pop"><b>${esc('Gare ' + nom)}</b><div class="muted">${esc(txt.replace('Gare ' + nom + ' · ', ''))}${zoneTxt(nz)}</div>
        <div style="margin-top:6px"><button type="button" data-fiche>Créer une fiche ici</button></div></div>`).addTo(groupes.gare);
      nb.gare++; ficheIci(mk, lat, lon, 'Gare ' + nom);
    });
    majFiltres();
  }
  const zoneTxt = nz => nz && nz.d <= 3000 ? ` · zone ${esc(nz.z.id)} ${esc(nz.z.nom)} (${nz.d} m)` : '';
  async function chargerDistributeurs() {
    try { const r = await fetch(new URL('data/distributeurs.json', window.parent.location.href)); if (r.ok) gvs = await r.json(); } catch (e) { /* fichier absent : on garde les distributeurs trouvés par OpenStreetMap */ }
    if (!gvs || !(gvs.d || []).length) { gvs = null; return; }
    map.attributionControl.addAttribution('Distributeurs : GlobalVendingSpot, © contributeurs OpenStreetMap (ODbL)');
    dessinerDistributeurs(); majFiltres();
  }
  async function chargerFaciles() {
    const X = GA.exploration; if (!X || !GA.moteur || !(GA.ZONES || []).length) return;
    const CLE = 'ga.emplacementsFaciles.v3', JOURS = 7;
    let els = null;
    try { const c = JSON.parse(localStorage.getItem(CLE) || 'null'); if (c && Date.now() - c.t < JOURS * 864e5) els = c.els; } catch (e) { /* stockage indisponible */ }
    if (!els) {
      const la = GA.ZONES.map(z => z.lat), lo = GA.ZONES.map(z => z.lon), m = 0.015;
      const bb = `(${Math.min(...la) - m},${Math.min(...lo) - m},${Math.max(...la) + m},${Math.max(...lo) + m})`;
      const q = `[out:json][timeout:120];(nwr["amenity"~"^(parcel_locker|vending_machine|fuel|cinema|theatre)$"]${bb};nwr["shop"~"^(supermarket|hypermarket|mall)$"]${bb};nwr["cuisine"~"pizza"]${bb};` +
        `nwr["railway"~"^(station|halt)$"]${bb};way["landuse"="retail"]["name"]${bb};nwr["leisure"~"^(sports_centre|bowling_alley|fitness_centre|stadium)$"]["name"]${bb};);out tags center;`;
      try { els = (await GA.moteur.overpass(q)) || []; } catch (e) { return; }
      if (!els.length) return;   // réponse vide = serveur saturé : on réessaiera à la prochaine ouverture, sans rien mettre en cache
      try { localStorage.setItem(CLE, JSON.stringify({ t: Date.now(), els })); } catch (e) { /* trop gros ou bloqué : rechargé à la prochaine ouverture */ }
    }
    const proche = (la, lo) => nearestZone(la, lo);   // tout le secteur interrogé, plus seulement 1,5 km autour des zones
    const { pistes, ctx } = X.construire({}, els, { gares: [], parkings: [] });
    const aGvs = k => (gvs && (k[1] === '_' || k === 'distrib_pizza')) || (garesSncf && k === 'gare');   // déjà dessinés depuis le fichier France entière
    CATS.forEach(([k]) => { if (!aGvs(k)) { groupes[k].clearLayers(); nb[k] = 0; } });
    const ajouter = (k, lat, lon, titre, html) => { const mk = L.marker([lat, lon], { icon: pic(ICO[k], titre), keyboard: false }).addTo(groupes[k]).bindPopup(html); nb[k]++; return mk; };
    // Concurrents : tout le secteur des zones (pas seulement 1,5 km autour), pour les voir tous d'un coup d'œil.
    ctx.pizzas.filter(z => !(gvs && z.distributeur)).forEach(z => ajouter(z.distributeur ? 'distrib_pizza' : 'pizzeria', z.lat, z.lon, 'Concurrent : ' + z.nom,
      `<div class="ga-pop"><b>${esc(z.nom)}</b><div class="muted">Concurrent · ${z.distributeur ? 'distributeur automatique de pizza' : 'pizzeria'}</div></div>`));
    pistes.filter(p => /^(casier|station|supermarche)$/.test(p.nature)).forEach(p => {
      const nz = proche(p.lat, p.lon); if (!nz) return;
      X.enrichirLocal(p, ctx, null, null, null); const dm = X.dimensions(p, null);
      const conc = ctx.pizzas.filter(z => GA.entreprises.distanceM(p.lat, p.lon, z.lat, z.lon) <= 500).length;
      const mk = ajouter(p.nature, p.lat, p.lon, p.nom, `<div class="ga-pop"><b>${esc(p.nom)}</b><div class="muted">${esc(X.NATURES[p.nature].lab)}${zoneTxt(nz)}</div>
        <div style="margin-top:4px"><b>Installable vite : ${dm.rapide.note}/100</b> <span class="muted">(${esc(dm.rapide.texte)})</span></div>
        ${conc ? `<div style="margin-top:4px;color:#8a1f12">🍕 ${conc} concurrent(s) pizza à moins de 500 m</div>` : ''}
        <div style="margin-top:6px"><button type="button" data-fiche>Créer une fiche ici</button></div></div>`);
      mk.setZIndexOffset(dm.rapide.note * 10);
      ficheIci(mk, p.lat, p.lon, p.nom);
    });
    const vus = new Set();
    els.forEach(e => {
      const t = e.tags || {}, k = classer(t); if (!k) return;
      const lat = e.lat != null ? e.lat : e.center && e.center.lat, lon = e.lon != null ? e.lon : e.center && e.center.lon; if (lat == null) return;
      const nz = proche(lat, lon); if (!nz) return;
      const nom = k[1] === '_' ? 'Distributeur · ' + LAB[k] + (t.operator || t.brand ? ' · ' + (t.operator || t.brand) : '') : t.name || t.brand || LAB[k], cle = k + nom + Math.round(lat * 2000) + Math.round(lon * 2000); if (vus.has(cle)) return; vus.add(cle);   // gare cartographiée en point et en surface
      ficheIci(ajouter(k, lat, lon, nom, `<div class="ga-pop"><b>${esc(nom)}</b><div class="muted">${k[1] === '_' ? 'Distributeur déjà installé : emplacement qui accepte une machine · vend ' + esc(String(t.vending).replace(/[_;]/g, ' ')) : esc(LAB[k])}${zoneTxt(nz)}</div>
        <div style="margin-top:6px"><button type="button" data-fiche>Créer une fiche ici</button></div></div>`), lat, lon, nom);
    });
    majFiltres();
  }
  // Bouton 🎯 sous le zoom : une case par catégorie, choix gardé dans le navigateur.
  const Filtres = L.Control.extend({ options: { position: 'topleft' }, onAdd() {
    const d = L.DomUtil.create('div', 'leaflet-bar ga-filtres');
    d.innerHTML = '<a href="#" role="button" class="ga-f-btn" title="Filtrer les points d’intérêt et les concurrents" aria-label="Filtrer les points d’intérêt et les concurrents" aria-expanded="false">🎯</a><div class="ga-f-panel" hidden></div>';
    L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
    d.querySelector('.ga-f-btn').addEventListener('click', ev => { ev.preventDefault(); const p = d.querySelector('.ga-f-panel'); if (p.hidden) majFiltres(); p.hidden = !p.hidden; ev.currentTarget.setAttribute('aria-expanded', String(!p.hidden)); });
    return d;
  } });
  const ctlFiltres = new Filtres().addTo(map);
  // Couches déjà proposées par les boutons 🗂 (zones, emplacements, gares de l'étude, pizzerias SIRENE, fiches CRM…) : même interrupteur.
  const couches = () => [...document.querySelectorAll('.leaflet-control-layers-overlays label')].map(l => { const i = l.querySelector('input'); i.nom = l.textContent.trim(); return i; });
  function majFiltres() {
    const p = ctlFiltres.getContainer().querySelector('.ga-f-panel');
    const charge = Object.keys(nb).length > 0;
    p.innerHTML = `<b>Points d’intérêt</b>${CATS.map(([k, i, l, g]) => (charge && g === 'p' && !nb[k] ? '' : `${k === 'd_pain' ? '<b style="margin-top:6px">Distributeurs déjà installés' + (gvs ? ' <span class="muted">(toute la France)</span>' : '') + '</b>' : k === 'pizzeria' ? '<b style="margin-top:6px">Concurrence</b>' : ''}<label><input type="checkbox" data-k="${k}" ${map.hasLayer(groupes[k]) ? 'checked' : ''}> ${COUL[k] ? `<span style="color:${COUL[k]}">●</span> ` : ''}${i} ${esc(l)} <span class="muted">${nb[k] != null ? nb[k] : '…'}</span></label>`)).join('')}
      <div class="ga-f-act"><button type="button" data-tout="1">Tout</button> <button type="button" data-tout="0">Rien</button></div>
      <b style="margin-top:8px">Couches de la carte</b><label><input type="checkbox" data-ec ${voirEcartees ? 'checked' : ''}> Zones écartées <span class="muted">${Object.keys(ecartees).length}</span></label>${couches().map((c, i) => `<label><input type="checkbox" data-c="${i}" ${c.checked ? 'checked' : ''}> ${esc(c.nom)}</label>`).join('')}`;
    const ecb = p.querySelector('[data-ec]'); if (ecb) ecb.addEventListener('change', () => { voirEcartees = filtres.ecartees = ecb.checked; appliquer(); if (voirEcartees && typeof window.refresh === 'function') window.refresh(); else marquerEcartees(); });
    p.querySelectorAll('[data-c]').forEach(c => c.addEventListener('change', () => { const o = couches()[c.dataset.c]; if (o && o.checked !== c.checked) o.click(); }));
    const appliquer = () => { try { localStorage.setItem('ga.carte.filtres', JSON.stringify(filtres)); } catch (e) { /* préférence non gardée */ } };
    p.querySelectorAll('[data-k]').forEach(c => c.addEventListener('change', () => { const g = groupes[c.dataset.k]; if (c.checked) g.addTo(map); else map.removeLayer(g); filtres[c.dataset.k] = c.checked; appliquer(); }));
    p.querySelectorAll('[data-tout]').forEach(b => b.addEventListener('click', () => { const on = b.dataset.tout === '1'; CATS.forEach(([k]) => { if (on) groupes[k].addTo(map); else map.removeLayer(groupes[k]); filtres[k] = on; }); appliquer(); majFiltres(); }));
  }
  majFiltres();
  chargerGares().then(chargerDistributeurs).then(chargerFaciles);

  /* ---- Objectif affiché dans le panneau de gauche (Administration › Secteurs et objectifs). L'étude des 57 zones
     de la carte verrouillée appartient à l'objectif « 2e distributeur » ; les autres objectifs montrent leurs fiches. ---- */
  (function objectifs() {
    const side = document.getElementById('side'), head = side && side.querySelector('header'); if (!head) return;
    const O = (GA.store.objectifs || []).filter(o => o.statut !== 'archive');
    const ETUDE = O.find(o => /(^|\D)2\s*(e|è|nd)|second|deuxi/i.test(o.nom));
    const opts = (ETUDE ? [] : [['', '2e distributeur — étude des 57 zones']]).concat(O.map(o => [o.id, o.nom + (o === ETUDE ? ' — étude des 57 zones' : '') + (o.statut !== 'actif' ? ' (' + o.statut + ')' : '')]));
    const box = document.createElement('label'); box.className = 'ga-obj-sel';
    box.innerHTML = `<span>Objectif</span><select aria-label="Objectif affiché">${opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`;
    head.insertBefore(box, head.firstChild);
    const panel = document.createElement('div'); panel.id = 'ga-obj'; panel.hidden = true; head.after(panel);
    const sel = box.querySelector('select');
    const SAT = Object.fromEntries((GA.STATUTS || []).map(s => [s.key, s]));
    function montrer(v) {
      const o = O.find(x => x.id === v), etude = !o || o === ETUDE;
      [...side.children].forEach(c => { if (c !== head && c !== panel) c.style.display = etude ? '' : 'none'; });
      [...head.children].forEach(c => { if (c !== box) c.style.display = etude ? '' : 'none'; });
      panel.hidden = etude; if (etude) return;
      const sect = (GA.store.secteurs || []).find(s => s.id === o.secteur_id);
      const fiches = (GA.store.prospects || []).filter(p => p.objectif_id === o.id).sort((a, b) => ((SAT[a.statut] || {}).ordre || 99) - ((SAT[b.statut] || {}).ordre || 99));
      const signes = fiches.filter(p => p.statut === 'signe' || p.statut === 'installe').length;
      panel.innerHTML = `<div class="ga-obj-kpi"><div><b>${signes} / ${o.cible}</b><span>signé(s) ou installé(s)</span></div><div><b>${fiches.length}</b><span>fiche(s) rattachée(s)</span></div></div>
        <div class="ga-obj-meta">${sect ? 'Secteur : <b>' + esc(sect.nom) + '</b> · ' : 'Tous secteurs · '}${o.date_cible ? 'échéance ' + esc(new Date(o.date_cible).toLocaleDateString('fr-FR')) : 'sans échéance'}${o.notes ? '<div>' + esc(o.notes) + '</div>' : ''}</div>
        ${fiches.length ? `<div class="ga-obj-list">${fiches.map(p => { const s = SAT[p.statut] || { label: p.statut, color: '#868e96' };
          return `<button type="button" data-p="${esc(p.id)}"><b>${esc(p.nom)}</b><span class="muted">${esc(p.commune || '')}</span><i style="--c:${s.color}">${esc(s.court || s.label)}</i></button>`; }).join('')}</div>`
          : '<p class="muted">Aucune fiche rattachée à cet objectif pour l’instant : rattachez-en depuis la fiche CRM (champ « Objectif »).</p>'}`;
      panel.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => {
        const p = fiches.find(x => x.id === b.dataset.p); if (!p) return;
        if (p.lat != null && p.lon != null) map.flyTo([p.lat, p.lon], 16, { duration: 0.6 });
        GA.app.openProspect(p.id);
      }));
    }
    let v = ''; try { v = localStorage.getItem('ga.carte.objectif') || ''; } catch (e) { /* préférence indisponible */ }
    if (!opts.some(o => o[0] === v)) v = opts[0][0];
    sel.value = v; montrer(v);
    sel.addEventListener('change', () => { try { localStorage.setItem('ga.carte.objectif', sel.value); } catch (e) { /* préférence non gardée */ } montrer(sel.value); });
  })();

  if (L.control && L.control.layers) L.control.layers(null, { 'Fiches CRM': layer, 'Réseau et concurrents': reseau, 'Étude d’implantation': etude }, { position: 'bottomleft', collapsed: true }).addTo(map);
  const css2 = document.createElement('style');
  css2.textContent = '.ga-obj-sel{display:flex;align-items:center;gap:8px;margin:0 0 8px;font:600 12px system-ui,sans-serif;color:#495057}.ga-obj-sel select{flex:1;min-width:0;height:32px;border:1px solid #ced4da;border-radius:8px;padding:0 8px;font:600 13px system-ui,sans-serif;background:#fff}#ga-obj{padding:0 16px 16px;font:13px system-ui,sans-serif}#ga-obj .muted{color:#868e96}.ga-obj-kpi{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:4px 0 10px}.ga-obj-kpi div{border:1px solid #e9ecef;border-radius:10px;padding:8px;text-align:center}.ga-obj-kpi b{display:block;font-size:20px}.ga-obj-kpi span{font-size:11.5px;color:#868e96}.ga-obj-meta{margin-bottom:10px;color:#495057}.ga-obj-list{display:flex;flex-direction:column}.ga-obj-list button{display:grid;grid-template-columns:1fr auto;gap:0 8px;text-align:left;border:0;border-bottom:1px solid #f1f3f5;background:none;padding:8px 2px;cursor:pointer;font:inherit}.ga-obj-list button:hover{background:#f8f9fa}.ga-obj-list i{grid-column:2;grid-row:1/span 2;align-self:center;font-style:normal;font-size:11.5px;font-weight:700;color:var(--c);border:1px solid var(--c);border-radius:999px;padding:1px 8px}.ga-filtres .ga-f-btn{font-size:16px;line-height:30px!important}.ga-f-panel{position:absolute;left:40px;top:0;width:260px;max-height:calc(100vh - 140px);overflow:auto;background:#fff;border-radius:10px;box-shadow:0 4px 18px #0004;padding:10px 12px;font:13px system-ui,sans-serif;display:flex;flex-direction:column;gap:5px}.ga-f-panel[hidden]{display:none}.ga-f-panel label{display:flex;gap:6px;align-items:center;cursor:pointer}.ga-f-panel .muted{margin-left:auto;color:#868e96;font-size:12px}.ga-f-act{display:flex;gap:6px;margin-top:4px}.ga-f-act button{border:1px solid #ced4da;background:#fff;border-radius:6px;padding:2px 10px;cursor:pointer}.ga-fac{width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 1px 4px #0006;font:14px/24px system-ui,sans-serif;text-align:center}.ga-site{width:22px;height:22px;border-radius:6px;border:2px solid #fff;box-shadow:0 1px 4px #0006;color:#fff;font:700 12px/18px system-ui,sans-serif;text-align:center}';
  document.head.appendChild(css2);

  /* ---- Explorer un secteur : rectangle dessiné sur la carte → étude exécutée sur le serveur ---- */
  (function secteur() {
    const st2 = document.createElement('style');
    st2.textContent = `.ga-sect{position:absolute;z-index:1001;left:10px;bottom:24px;width:min(340px,calc(100% - 20px));box-sizing:border-box;background:#fff;border-radius:14px;box-shadow:0 10px 30px #0004;padding:14px;font:13px system-ui,sans-serif;color:#1d2a1c;display:flex;flex-direction:column;gap:8px}
    .ga-sect b{font-size:15px}.ga-sect .l{display:flex;justify-content:space-between;gap:8px}.ga-sect .w{color:#8a5a00}.ga-sect .err{color:#b3261e}
    .ga-sect input{height:38px;border:1px solid #d8d2c6;border-radius:9px;padding:0 10px;font:inherit}
    .ga-sect .r{display:flex;gap:6px;flex-wrap:wrap}.ga-sect button{min-height:40px;border-radius:10px;border:1px solid #d8d2c6;background:#fff;padding:0 12px;font:600 13px system-ui,sans-serif;cursor:pointer}
    .ga-sect button.p{background:#2c5e24;border-color:#2c5e24;color:#fff;flex:1 1 100%}.ga-sect .r button:not(.p){flex:1}.ga-sect button:disabled{opacity:.5;cursor:not-allowed}
    .ga-coin{width:16px!important;height:16px!important;margin:-8px 0 0 -8px!important;border-radius:50%;background:#fff;border:3px solid #2c5e24;box-shadow:0 1px 4px #0006;cursor:grab}
    .leaflet-container.ga-dessin{cursor:crosshair}.ga-add.sect{background:#7a4b00}.ga-add.sect.on{background:#f08c00}
    @media (max-width:760px){.ga-bar{flex-wrap:wrap;row-gap:6px}.ga-bar .ga-search{flex:1 1 120px;min-width:0}.ga-add{flex:0 0 auto;height:34px;padding:0 10px;font-size:12px}.ga-add.sect .t{display:none}.ga-sect{bottom:70px}}`;
    document.head.appendChild(st2);
    const btn = document.createElement('button');
    btn.className = 'ga-add sect'; btn.type = 'button'; btn.innerHTML = '▭<span class="t"> Explorer un secteur</span>'; btn.setAttribute('aria-label', 'Explorer un secteur');
    btn.title = 'Dessinez un rectangle sur la carte, puis lancez son exploration';
    bar.appendChild(btn);
    let actif = false, rect = null, coins = [], depart = null, panel = null;
    const cont = map.getContainer();
    const bornes = () => { const b = rect.getBounds(); return { s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() }; };
    function nettoyer() {
      if (rect) map.removeLayer(rect); coins.forEach(c => map.removeLayer(c)); rect = null; coins = [];
      if (panel) panel.remove(); panel = null;
    }
    function quitter() { actif = false; btn.classList.remove('on'); cont.classList.remove('ga-dessin'); map.dragging.enable(); depart = null; }
    btn.onclick = () => {
      if (actif) { quitter(); nettoyer(); return; }
      nettoyer(); actif = true; btn.classList.add('on'); cont.classList.add('ga-dessin'); map.dragging.disable();
      GA.ui.toast('Faites glisser sur la carte pour dessiner le secteur à explorer.');
    };
    cont.addEventListener('pointerdown', ev => {
      if (!actif || ev.button > 0 || ev.target.closest('.ga-bar,.ga-sect,.leaflet-control')) return;
      depart = map.mouseEventToLatLng(ev); ev.preventDefault();
      if (rect) map.removeLayer(rect);
      rect = L.rectangle([depart, depart], { color: '#f08c00', weight: 2.5, fillColor: '#f08c00', fillOpacity: 0.12, interactive: false }).addTo(map);
    });
    cont.addEventListener('pointermove', ev => { if (actif && depart && rect) rect.setBounds([depart, map.mouseEventToLatLng(ev)]); });
    cont.addEventListener('pointerup', () => {
      if (!actif || !depart || !rect) return;
      depart = null; quitter();
      const b = bornes();
      if (Math.abs(b.n - b.s) < 1e-5 || Math.abs(b.e - b.w) < 1e-5) { nettoyer(); return; }
      poignees(); afficher();
    });
    // Ajuster la sélection : quatre coins déplaçables.
    function poignees() {
      coins.forEach(c => map.removeLayer(c)); coins = [];
      const b = bornes(), pts = [[b.s, b.w], [b.s, b.e], [b.n, b.e], [b.n, b.w]];
      pts.forEach((pt, i) => {
        const m = L.marker(pt, { draggable: true, icon: L.divIcon({ className: 'ga-coin', iconSize: [16, 16] }), keyboard: true, title: 'Déplacer ce coin' }).addTo(map);
        m.on('drag', () => { const o = pts[(i + 2) % 4], p2 = m.getLatLng(); rect.setBounds([o, [p2.lat, p2.lng]]); afficher(); });
        m.on('dragend', () => poignees());
        coins.push(m);
      });
    }
    function afficher() {
      const b = bornes(), a = GA.exploration.aireBbox(b), km2 = a.m2 / 1e6;
      const R = GA.moteur, labos = (GA.store.sites || []).filter(s => s.type === 'laboratoire' && s.lat != null);
      const lab = labos[0], c = { lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2 };
      const dl = lab ? GA.sourcing.dist(c.lat, c.lon, lab.lat, lab.lon) / 1000 : null, max = lab ? lab.distance_max_km || 10 : 10;
      const trop = a.m2 > GA.exploration.SECTEUR_MAX_M2, petit = a.m2 < 20000;
      const surf = km2 >= 1 ? km2.toFixed(2).replace('.', ',') + ' km²' : Math.round(a.m2 / 1e4) + ' ha';
      let neuf = false;
      if (!panel) {
        panel = document.createElement('div'); panel.className = 'ga-sect'; neuf = true;
        document.getElementById('map').appendChild(panel); L.DomEvent.disableClickPropagation(panel); L.DomEvent.disableScrollPropagation(panel);
      }
      const touche = panel.dataset.touche === '1';
      const nomDefaut = panel.querySelector('input') ? panel.querySelector('input').value : 'Secteur du ' + new Date().toLocaleDateString('fr-FR');
      panel.innerHTML = `<b>Secteur sélectionné</b>
        <div class="l"><span>Superficie</span><strong>${surf}</strong></div>
        <div class="l"><span>Dimensions</span><span>${Math.round(a.w)} m × ${Math.round(a.h)} m</span></div>
        ${dl != null ? `<div class="l ${dl > max ? 'w' : ''}"><span>Centre à vol d’oiseau du laboratoire</span><span>${dl.toFixed(1).replace('.', ',')} km${dl > max ? ' (au-delà de ' + max + ' km par la route : livraison à vérifier)' : ''}</span></div>` : ''}
        ${trop ? `<div class="err">Trop grand : la limite est ${GA.exploration.SECTEUR_MAX_M2 / 1e6} km². Réduisez la sélection en déplaçant un coin.</div>` : petit ? '<div class="err">Trop petit : au moins 2 hectares.</div>' : '<div>Ajustez les coins si besoin, puis lancez l’exploration. Elle continue sur le serveur, même si vous fermez l’application.</div>'}
        <label style="display:flex;flex-direction:column;gap:4px">Nom de l’étude<input value="${esc(nomDefaut)}"></label>
        <div class="r"><button class="p" data-go ${trop || petit ? 'disabled' : ''}>Explorer cette zone</button><button data-redo>Redessiner</button><button data-x>Annuler</button></div>`;
      const inp = panel.querySelector('input');
      inp.addEventListener('input', () => { panel.dataset.touche = '1'; });
      // Nom par défaut : la commune au centre du secteur (tant que l'utilisateur n'a rien saisi).
      if (!touche && (neuf || panel.dataset.centre !== c.lat.toFixed(3) + ',' + c.lon.toFixed(3))) {
        panel.dataset.centre = c.lat.toFixed(3) + ',' + c.lon.toFixed(3);
        GA.moteur.getJson(`https://geo.api.gouv.fr/communes?lat=${c.lat}&lon=${c.lon}&fields=nom`, 2).then(r => {
          if (r && r[0] && panel && panel.dataset.touche !== '1') { const i = panel.querySelector('input'); if (i) i.value = `Secteur ${r[0].nom} · ${new Date().toLocaleDateString('fr-FR')}`; }
        }).catch(() => {});
      }
      panel.querySelector('[data-x]').onclick = nettoyer;
      panel.querySelector('[data-redo]').onclick = () => { nettoyer(); btn.click(); };
      panel.querySelector('[data-go]').onclick = async ev => {
        const go = ev.currentTarget; go.disabled = true; go.textContent = 'Création de l’étude…';
        const nom = panel.querySelector('input').value.trim() || nomDefaut;
        const e = await GA.ui.run(() => GA.exploration.lancerSecteur({ bbox: bornes(), nom }), 'Étude créée dans Trouver : l’exploration démarre sur le serveur');
        if (!e) { go.disabled = false; go.textContent = 'Explorer cette zone'; return; }
        nettoyer();
        GA.explorationView.ouvrirEtude(e.id);
      };
    }
  })();

  /* ---- « Explorer cette zone » dans la fiche d'une zone de la carte ---- */
  if (typeof markers !== 'undefined') map.on('popupopen', e => {
    const id = Object.keys(markers).find(k => markers[k] === e.popup._source);
    if (!id || !GA.explorationView) return;
    const el = e.popup.getElement() && e.popup.getElement().querySelector('.pop');
    if (!el || el.querySelector('.ga-explo')) return;
    const b = document.createElement('button'); b.className = 'ga-explo'; b.type = 'button'; b.textContent = 'Explorer cette zone';
    b.title = 'Repérer les micro-emplacements physiques de la zone';
    b.onclick = () => GA.explorationView.ouvrir(id);
    el.appendChild(b);
    // Écarter la zone : rien d'intéressant après inspection. Grisée sur la carte et dans la liste, masquable par 🎯.
    const ec = document.createElement('button'); ec.className = 'ga-explo ga-ec-btn'; ec.type = 'button';
    const admin = GA.perm.isAdmin(GA.auth.current());
    ec.textContent = ecartees[id] ? 'Réintégrer la zone' : 'Écarter cette zone';
    if (!admin) { ec.disabled = true; ec.title = 'Réservé aux administrateurs'; }
    if (ecartees[id]) { const n = document.createElement('div'); n.className = 'ga-ec-note'; n.textContent = 'Zone écartée le ' + new Date(ecartees[id].le).toLocaleDateString('fr-FR') + (ecartees[id].par ? ' par ' + ecartees[id].par : ''); el.appendChild(n); }
    ec.onclick = async () => {
      ec.disabled = true;
      const v = Object.assign({}, ecartees);
      if (v[id]) delete v[id]; else v[id] = { le: new Date().toISOString(), par: (GA.auth.current() || {}).nom || '' };
      try { await GA.repo.setParametre('zones_ecartees', v); } catch (err) { GA.ui.toast('Enregistrement impossible : ' + err.message, 'err'); ec.disabled = false; return; }
      ecartees = v; map.closePopup(); marquerEcartees(); GA.ui.toast(v[id] ? 'Zone ' + id + ' écartée' : 'Zone ' + id + ' réintégrée');
    };
    el.appendChild(ec); e.popup._updateLayout(); e.popup._updatePosition();
  });

  /* ---- Zones écartées (table parametres, clé zones_ecartees) : la carte verrouillée redessine zones et liste à chaque
     filtre, on repasse donc derrière elle à chaque changement de la liste. ---- */
  function marquerEcartees() {
    if (typeof markers === 'undefined') return;
    Object.keys(markers).forEach(id => {
      const m = markers[id], off = !!ecartees[id];
      if (off) { m.setStyle({ fillColor: '#ced4da', color: '#868e96', weight: 1.5, fillOpacity: 0.7 }); if (!voirEcartees) zoneLayer.removeLayer(m); if (rings[id] && !voirEcartees) zoneLayer.removeLayer(rings[id]); }
    });
    document.querySelectorAll('#side .row[data-id]').forEach(r => { const off = !!ecartees[r.dataset.id]; r.classList.toggle('ga-ecartee', off); r.hidden = off && !voirEcartees; });
  }
  ['list', 'best'].forEach(k => { const n = document.getElementById(k); if (n) new MutationObserver(() => marquerEcartees()).observe(n, { childList: true }); });
  GA.repo.getParametre('zones_ecartees').then(v => { ecartees = v || {}; marquerEcartees(); majFiltres(); }).catch(() => { /* paramètre absent : aucune zone écartée */ });
  const css3 = document.createElement('style');
  css3.textContent = '#side .row.ga-ecartee{opacity:.45}#side .row.ga-ecartee .nm{text-decoration:line-through}#side .row.ga-ecartee .id::after{content:" ✕";color:#868e96}.ga-ec-btn{background:#fff!important;color:#495057!important;border:1px solid #ced4da!important}.ga-ec-note{margin-top:6px;color:#868e96;font-size:12px}';
  document.head.appendChild(css3);

  window.__gaFiches = { refresh() { refresh(); refreshReseau(); }, showLieux, focus(p) { if (p.lat != null) { map.flyTo([p.lat, p.lon], 17, { duration: 0.6 }); } } };
  refresh(); refreshReseau();
})();
