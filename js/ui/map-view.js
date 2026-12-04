/* Onglet Carte : la carte verrouillée est chargée telle quelle dans un cadre.
   Le dialogue avec elle passe uniquement par des messages (voir la fin de carte/carte.html). */
window.GA = window.GA || {};

GA.mapView = (function () {
  let frame = null, ready = false, pendingFocus = null;

  function post(msg) { if (frame && frame.contentWindow) frame.contentWindow.postMessage(msg, '*'); }
  function sendCounts() {
    const counts = {};
    (GA.store.prospects || []).forEach(p => { if (p.zone_id) counts[p.zone_id] = (counts[p.zone_id] || 0) + 1; });
    post({ type: 'ga:crmCounts', counts });
    try { const f = frame && frame.contentWindow && frame.contentWindow.__gaFiches; if (f) f.refresh(); } catch (e) {}
  }

  window.addEventListener('message', ev => {
    const m = ev.data || {};
    if (!frame || ev.source !== frame.contentWindow) return;
    if (m.type === 'ga:mapReady') {
      ready = true; sendCounts();
      if (pendingFocus) { post({ type: 'ga:focus', id: pendingFocus }); pendingFocus = null; }
    } else if (m.type === 'ga:openZone') {
      GA.crmView.setZoneFilter(m.id); GA.app.go('crm');
    } else if (m.type === 'ga:newForZone') {
      GA.app.go('crm'); GA.crmView.newProspect(m.id);
    }
  });

  // Ajustements d'affichage appliqués depuis l'application, sans modifier le fichier verrouillé
  // carte/carte.html (même origine : la page du cadre est accessible). Masque le titre de la carte.
  function adjust() {
    try {
      const doc = frame.contentDocument;
      if (!doc || !doc.head || !doc.getElementById('side') || doc.URL === 'about:blank') return false;
      if (doc.getElementById('ga-ajustements')) return true;
      const st = doc.createElement('style');
      st.id = 'ga-ajustements';
      st.textContent = '#side header > h1{display:none}' +
        // Boutons de calques : l'image de Leaflet manque dans le dossier de la carte, on dessine l'icône.
        '.leaflet-control-layers-toggle{background-image:none!important;display:flex!important;align-items:center;justify-content:center;font-size:20px}.leaflet-control-layers-toggle::after{content:"🗂"}' +
        // Ordinateur : le même bouton replie le volet de gauche pour laisser toute la place à la carte.
        '#ga-zones{position:fixed;z-index:1600;left:50%;transform:translateX(-50%);bottom:14px;height:34px;padding:0 14px;border:0;border-radius:999px;background:#263F1F;color:#fff;font:600 13px system-ui,sans-serif;box-shadow:0 2px 10px #0004;cursor:pointer}' +
        'body.ga-replie #side{display:none}' +
        // Téléphone : carte plein écran ; le panneau des 57 zones s'ouvre en volet par le bouton « Zones ».
        '@media (max-width:760px){#side{display:none}#status{display:none}.leaflet-top.leaflet-right{top:auto;bottom:96px}.leaflet-control-scale{display:none}' +
        'body.ga-side #side{display:block;position:fixed;left:0;right:0;bottom:0;width:100%!important;height:62%!important;z-index:1500;overflow:auto;border-radius:18px 18px 0 0;box-shadow:0 -6px 24px #0005}' +
        '#ga-zones{display:block;position:fixed;z-index:1600;left:50%;transform:translateX(-50%);bottom:14px;height:38px;padding:0 16px;border:0;border-radius:999px;background:#263F1F;color:#fff;font:600 13px system-ui,sans-serif;box-shadow:0 2px 10px #0004}' +
        'body.ga-side #ga-zones{bottom:calc(62% + 8px)}' +
        '.leaflet-popup-content{width:calc(100vw - 64px)!important;max-width:400px;max-height:45vh;overflow:auto;overflow-wrap:anywhere}}';
      doc.head.appendChild(st);
      const zb = doc.createElement('button');
      const mobile = () => frame.contentWindow.matchMedia('(max-width:760px)').matches;
      const libelle = () => { zb.textContent = mobile() ? (doc.body.classList.contains('ga-side') ? '✕ Fermer la liste' : '☰ Les 57 zones') : (doc.body.classList.contains('ga-replie') ? '☰ Afficher le volet' : '« Masquer le volet'); };
      zb.id = 'ga-zones'; zb.type = 'button';
      zb.addEventListener('click', () => {
        doc.body.classList.toggle(mobile() ? 'ga-side' : 'ga-replie'); libelle();
        const m = frame.contentWindow.map; if (m) setTimeout(() => m.invalidateSize(), 0);   // la carte prend la place libérée
      });
      frame.contentWindow.addEventListener('resize', libelle); libelle();
      doc.body.appendChild(zb);
      // Une zone touchée dans la liste : le volet se referme pour laisser voir la zone sur la carte.
      doc.getElementById('side').addEventListener('click', e => { if (e.target.closest('.row') && doc.body.classList.contains('ga-side')) zb.click(); });
      // Recherche, ajout d'emplacements et fiches CRM sur la carte (js/ui/carte-ajouts.js).
      // Chargés dans l'ordre : carte-crm.js s'appuie sur la barre et les calques créés par carte-ajouts.js.
      ['js/ui/carte-ajouts.js', 'js/ui/carte-crm.js'].forEach(src => {
        const sc = doc.createElement('script'); sc.async = false;
        sc.src = new URL(src, window.location.href).href;
        doc.body.appendChild(sc);
      });
      return true;
    } catch (e) { return true; /* cadre inaccessible : la carte s'affiche telle quelle */ }
  }

  return {
    mount() {
      if (frame) return;
      frame = document.getElementById('mapframe');
      // Appliqué dès que la page de la carte est construite, sans attendre le chargement des fonds de plan.
      const poll = setInterval(() => { if (adjust()) clearInterval(poll); }, 50);
      setTimeout(() => clearInterval(poll), 20000);
      frame.addEventListener('load', adjust);
      // Version « fichier unique » : la carte est intégrée en base64 dans la page.
      const inline = document.getElementById('carte-inline');
      if (inline) {
        const bin = atob(inline.textContent.trim());
        const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
        frame.srcdoc = new TextDecoder('utf-8').decode(bytes);
      } else {
        frame.src = frame.dataset.src;
      }
    },
    shown() { post({ type: 'ga:invalidate' }); sendCounts(); },
    focusZone(id) {
      GA.app.go('carte');
      try { const c = frame.contentWindow.__gaCrm; if (c && c.mode() === 'crm') c.basculer('complete', { garderVue: true }); } catch (e) {}
      if (ready) post({ type: 'ga:focus', id }); else pendingFocus = id;
    },
    sendCounts,
    // Ouvre la carte en mode « Opportunités CRM », éventuellement avec des filtres.
    crm(filtres) {
      GA.app.go('carte');
      const essai = n => { try { const c = frame.contentWindow.__gaCrm; if (c) { if (filtres) c.filtrer(filtres); else c.basculer('crm'); return; } } catch (e) {} if (n > 0) setTimeout(() => essai(n - 1), 200); };
      setTimeout(() => essai(50), 100);
    },
    // Affiche les lieux d'une étude de sourcing sur la carte (calque « Étude de sourcing »).
    showLieux(list, opts) {
      GA.app.go('carte');
      const tryShow = (n) => {
        try { const f = frame.contentWindow.__gaFiches, c = frame.contentWindow.__gaCrm; if (f && f.showLieux) { if (c && c.mode() === 'crm') c.basculer('complete', { garderVue: true }); f.showLieux(list, opts); return; } } catch (e) {}
        if (n > 0) setTimeout(() => tryShow(n - 1), 200);
      };
      setTimeout(() => tryShow(50), 100);
    },
    // Centre la carte sur une fiche positionnée.
    focusProspect(p) {
      GA.app.go('carte');
      const tryFocus = (n) => {
        try { const f = frame.contentWindow.__gaFiches; if (f) { f.focus(p); return; } } catch (e) {}
        if (n > 0) setTimeout(() => tryFocus(n - 1), 200);
      };
      setTimeout(() => tryFocus(40), 100);
    },
  };
})();
