// Appels au script Google (texte brut pour éviter les blocages du navigateur)
async function api(donnees) {
  if (!window.VITAFORM_API || window.VITAFORM_API.indexOf('http') !== 0) {
    throw new Error("Le site n'est pas encore relié au Google Sheets (fichier config.js).");
  }
  const rep = await fetch(window.VITAFORM_API, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(donnees)
  });
  const json = await rep.json();
  if (!json.ok) throw new Error(json.erreur || 'Erreur inconnue.');
  return json;
}

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function dateLongue(iso) {
  const [a, m, j] = iso.split('-').map(Number);
  const d = new Date(a, m - 1, j);
  return JOURS[d.getDay()] + ' ' + j + ' ' + MOIS[m - 1];
}

function heureFr(h) { return h.replace(':', 'h'); }

function esc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toast(msg, erreur) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.className = 'toast visible' + (erreur ? ' erreur' : '');
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.className = 'toast'; }, 4000);
}

/* ---------- Comportement d'appli mobile ---------- */

// Bloque le zoom par pincement (Safari ignore la balise viewport)
['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
// Le double-toucher est bloqué par « touch-action » dans style.css

// Petite vibration (Android ; ignorée ailleurs)
function vibrer(ms) { try { navigator.vibrate && navigator.vibrate(ms || 10); } catch (e) {} }

// Ouvrir / fermer une fenêtre qui monte du bas
function ouvrirFeuille(voile) {
  voile.classList.add('ouvert');
  document.body.classList.add('bloque');
}
function fermerFeuille(voile) {
  voile.classList.remove('ouvert');
  const f = voile.querySelector('.fenetre');
  if (f) f.style.transform = '';
  if (!document.querySelector('.voile.ouvert')) document.body.classList.remove('bloque');
}

// Fermer une fenêtre en la faisant glisser vers le bas
function glisserPourFermer(voile, surFermeture) {
  const f = voile.querySelector('.fenetre');
  let y0 = null, dy = 0, t0 = 0;
  f.addEventListener('touchstart', e => {
    // On ne glisse que depuis le haut de la fenêtre (pas pendant qu'on fait défiler son contenu)
    if (f.scrollTop > 0 || e.target.closest('input, select, textarea')) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0; t0 = Date.now();
    f.style.transition = 'none';
  }, { passive: true });
  f.addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    f.style.transform = 'translateY(' + dy + 'px)';
  }, { passive: true });
  f.addEventListener('touchend', () => {
    if (y0 === null) return;
    f.style.transition = '';
    const rapide = dy > 40 && Date.now() - t0 < 250;
    if (dy > f.offsetHeight * 0.3 || rapide) { (surFermeture || fermerFeuille)(voile); }
    else f.style.transform = '';
    y0 = null;
  });
  voile.addEventListener('click', e => { if (e.target === voile) (surFermeture || fermerFeuille)(voile); });
}

// Fenêtre maison pour confirmer ou saisir (remplace les fenêtres grises du navigateur)
// demander({ titre, texte, champ: { label, valeur, type }, ok, annuler, danger }) → valeur saisie, true, false (bouton « annuler » personnalisé) ou null si fermé
function demander(o) {
  return new Promise(resolve => {
    const voile = document.createElement('div');
    voile.className = 'voile';
    voile.innerHTML =
      '<form class="fenetre">' +
        '<div class="poignee"></div>' +
        '<h3>' + esc(o.titre || '') + '</h3>' +
        (o.texte ? '<p class="note">' + esc(o.texte) + '</p>' : '') +
        (o.champ ? '<label>' + esc(o.champ.label || '') + '</label><input ' +
          'type="' + (o.champ.type || 'text') + '" value="' + esc(o.champ.valeur == null ? '' : o.champ.valeur) + '"' +
          (o.champ.type === 'number' ? ' inputmode="numeric" min="1"' : '') + (o.champ.facultatif ? '' : ' required') + '>' : '') +
        '<div class="actions"><button type="button" class="secondaire">' + esc(o.annuler || 'Retour') + '</button>' +
        '<button type="submit"' + (o.danger ? ' class="rouge"' : '') + '>' + esc(o.ok || 'Valider') + '</button></div>' +
      '</form>';
    document.body.appendChild(voile);
    let fini = false;
    const finir = v => {
      if (fini) return; fini = true;
      fermerFeuille(voile);
      setTimeout(() => voile.remove(), 350);
      resolve(v);
    };
    glisserPourFermer(voile, () => finir(null));
    // Avec un libellé « annuler » personnalisé, ce bouton est une vraie réponse (false) ; sinon il annule (null)
    voile.querySelector('button.secondaire').onclick = () => finir(o.annuler ? false : null);
    voile.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const champ = voile.querySelector('input');
      vibrer(10);
      finir(champ ? champ.value.trim() : true);
    };
    requestAnimationFrame(() => requestAnimationFrame(() => {
      ouvrirFeuille(voile);
      const champ = voile.querySelector('input');
      if (champ) setTimeout(() => { champ.focus(); champ.select(); }, 320);
    }));
  });
}

// Tirer la page vers le bas pour actualiser
function tirerPourActualiser(action) {
  const ind = document.createElement('div');
  ind.className = 'actualiser';
  ind.innerHTML = '<span>↓</span>';
  document.body.appendChild(ind);
  let y0 = null, dy = 0, enCours = false;
  addEventListener('touchstart', e => {
    if (enCours || window.scrollY > 0 || document.querySelector('.voile.ouvert')) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    const d = Math.min(dy * 0.5, 80);
    ind.style.transform = 'translate(-50%, ' + (d - 50) + 'px) rotate(' + (dy * 2) + 'deg)';
    ind.style.opacity = Math.min(1, dy / 80);
    ind.classList.toggle('pret', dy > 120);
  }, { passive: true });
  addEventListener('touchend', async () => {
    if (y0 === null) return;
    y0 = null;
    if (dy > 120) {
      enCours = true;
      vibrer(10);
      ind.classList.add('tourne');
      ind.style.transform = 'translate(-50%, 20px)';
      try { await action(); } catch (e) {}
      enCours = false;
      ind.classList.remove('tourne');
    }
    ind.classList.remove('pret');
    ind.style.transform = '';
    ind.style.opacity = '';
  });
}

// Glisser à gauche / à droite sur un élément
function glisserHorizontal(el, versGauche, versDroite) {
  let x0 = null, y0 = 0;
  el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { vibrer(8); (dx < 0 ? versGauche : versDroite)(); }
  });
}
