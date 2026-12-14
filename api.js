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
