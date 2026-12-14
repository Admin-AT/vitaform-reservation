/**
 * Vitaform : réservation des séances
 * Ce script transforme le Google Sheets en "base de données" gratuite.
 *
 * RÉGLAGES : modifie seulement les lignes ci-dessous.
 */
const CODE_ADMIN = 'CHANGE-MOI';            // code du coach pour ouvrir la page admin : remplace CHANGE-MOI par ton code
const PLACES_PAR_DEFAUT = 25;               // places proposées par défaut quand on crée une séance
const ANNULATION_AUTORISEE = true;          // les participants peuvent-ils annuler eux-mêmes ?
const ANNULATION_HEURES_AVANT = 2;          // jusqu'à combien d'heures avant la séance
const OUVERTURE_DIMANCHE_HEURE = 8;         // les réservations d'une semaine ouvrent le dimanche d'avant à 8h (mettre -1 pour réserver quand on veut)
const FUSEAU = 'Europe/Paris';
const ID_TABLEUR = '';                      // laisser vide si le script est ouvert depuis le tableur (Extensions › Apps Script)

/* ---------- Ne rien modifier en dessous (sauf si tu sais ce que tu fais) ---------- */

const ONGLET_SEANCES = 'Seances';
const ONGLET_RESA = 'Reservations';
const COLS_SEANCES = ['id', 'date', 'heure', 'duree_min', 'titre', 'lieu', 'places', 'cree_le', 'annulee', 'coach'];
const COLS_RESA = ['id', 'seance_id', 'nom', 'telephone', 'code_annulation', 'cree_le'];

function doGet(e) {
  return repondre_(traiter_((e && e.parameter) || {}));
}

function doPost(e) {
  let donnees = {};
  try { donnees = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) {}
  return repondre_(traiter_(donnees));
}

function repondre_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function traiter_(d) {
  try {
    switch (d.action) {
      case 'seances': return seancesEnCache_(d.codes);
      case 'reserver': return ecriture_(() => reserver_(d));
      case 'reserverPlusieurs': return ecriture_(() => reserverPlusieurs_(d));
      case 'annuler': return ecriture_(() => annulerParParticipant_(d));
      case 'mesReservations': return { ok: true, reservations: mesReservations_(d.codes || []) };
      // Actions du coach
      case 'admin': verifierAdmin_(d); return { ok: true, seances: seancesAdmin_(d.passees), config: configPublique_() };
      case 'creerSeance': verifierAdmin_(d); return ecriture_(() => creerSeance_(d));
      case 'modifierSeance': verifierAdmin_(d); return ecriture_(() => modifierSeance_(d));
      case 'supprimerSeance': verifierAdmin_(d); return ecriture_(() => supprimerSeance_(d));
      case 'ajouterParticipant': verifierAdmin_(d); return ecriture_(() => reserver_(d, true));
      case 'annulerSeance': verifierAdmin_(d); return ecriture_(() => annulerSeance_(d));
      case 'definirCoach': verifierAdmin_(d); return ecriture_(() => definirCoach_(d));
      case 'retirerParticipant': verifierAdmin_(d); return ecriture_(() => retirerParticipant_(d));
      default: return { ok: false, erreur: 'Action inconnue.' };
    }
  } catch (err) {
    return { ok: false, erreur: err.message || String(err) };
  }
}

function avecVerrou_(fn) {
  const verrou = LockService.getScriptLock();
  verrou.waitLock(20000);
  try { return fn(); } finally { verrou.releaseLock(); }
}

// Toute modification vide le cache de la page publique
function ecriture_(fn) {
  const rep = avecVerrou_(fn);
  try { CacheService.getScriptCache().remove('publiques'); } catch (e) {}
  return rep;
}

// La liste publique est gardée 60 s en mémoire chez Google : la page répond sans relire le tableur
function seancesEnCache_(codes) {
  const cache = CacheService.getScriptCache();
  let seances = null;
  const garde = cache.get('publiques');
  if (garde) { try { seances = JSON.parse(garde); } catch (e) {} }
  if (!seances) {
    seances = seancesPubliques_();
    try { cache.put('publiques', JSON.stringify(seances), 60); } catch (e) {}
  }
  const rep = { ok: true, seances: seances, config: configPublique_() };
  // Les réservations du téléphone arrivent dans la même réponse (un seul aller-retour)
  if (Array.isArray(codes) && codes.length) rep.reservations = mesReservations_(codes);
  return rep;
}

function verifierAdmin_(d) {
  if (CODE_ADMIN === 'CHANGE-MOI') throw new Error('Choisis d\'abord ton code admin dans le script Google (ligne CODE_ADMIN).');
  if (String(d.code || '') !== CODE_ADMIN) throw new Error('Code admin incorrect.');
}

function configPublique_() {
  return {
    placesParDefaut: PLACES_PAR_DEFAUT,
    annulationAutorisee: ANNULATION_AUTORISEE,
    annulationHeuresAvant: ANNULATION_HEURES_AVANT
  };
}

/* ---------- Accès au tableur ---------- */

let CLASSEUR_ = null;
const FEUILLES_ = {};

function onglet_(nom, colonnes) {
  if (FEUILLES_[nom]) return FEUILLES_[nom];
  if (!CLASSEUR_) CLASSEUR_ = ID_TABLEUR ? SpreadsheetApp.openById(ID_TABLEUR) : SpreadsheetApp.getActiveSpreadsheet();
  const classeur = CLASSEUR_;
  let feuille = classeur.getSheetByName(nom);
  if (!feuille) {
    feuille = classeur.insertSheet(nom);
    feuille.getRange(1, 1, 1, colonnes.length).setValues([colonnes]).setFontWeight('bold');
    feuille.setFrozenRows(1);
    // Tout en texte brut pour que Google Sheets ne transforme pas les dates et heures
    feuille.getRange(1, 1, feuille.getMaxRows(), colonnes.length).setNumberFormat('@');
  }
  // Ajoute les colonnes nouvelles à un tableur déjà en place
  const entete = feuille.getRange(1, 1, 1, colonnes.length).getValues()[0];
  if (entete[colonnes.length - 1] !== colonnes[colonnes.length - 1]) {
    feuille.getRange(1, 1, 1, colonnes.length).setValues([colonnes]).setFontWeight('bold');
    feuille.getRange(1, 1, feuille.getMaxRows(), colonnes.length).setNumberFormat('@');
  }
  FEUILLES_[nom] = feuille;
  return feuille;
}

function lire_(nom, colonnes) {
  const feuille = onglet_(nom, colonnes);
  const valeurs = feuille.getDataRange().getValues();
  const lignes = [];
  for (let i = 1; i < valeurs.length; i++) {
    if (!valeurs[i][0]) continue;
    const obj = { _ligne: i + 1 };
    colonnes.forEach((c, j) => { obj[c] = texte_(valeurs[i][j], c); });
    lignes.push(obj);
  }
  return lignes;
}

function texte_(v, colonne) {
  if (v instanceof Date) {
    if (colonne === 'heure') return Utilities.formatDate(v, FUSEAU, 'HH:mm');
    if (colonne === 'date') return Utilities.formatDate(v, FUSEAU, 'yyyy-MM-dd');
    return Utilities.formatDate(v, FUSEAU, 'yyyy-MM-dd HH:mm');
  }
  return v == null ? '' : String(v);
}

function ajouter_(nom, colonnes, objets) {
  const liste = Array.isArray(objets) ? objets : [objets];
  if (!liste.length) return;
  const feuille = onglet_(nom, colonnes);
  const ligne = feuille.getLastRow() + 1;
  feuille.getRange(ligne, 1, liste.length, colonnes.length).setNumberFormat('@')
    .setValues(liste.map(obj => colonnes.map(c => obj[c] === undefined ? '' : String(obj[c]))));
}

function maintenant_() {
  return Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM-dd HH:mm');
}

function nouvelId_() {
  return Utilities.getUuid().slice(0, 8);
}

// Toutes les heures sont comparées en texte "yyyy-MM-dd HH:mm", heure de Paris (rapide et sans piège de fuseau)
const HEURES_ = {};
function dansHeures_(heures) {
  if (!(heures in HEURES_)) HEURES_[heures] = Utilities.formatDate(new Date(Date.now() + heures * 3600000), FUSEAU, 'yyyy-MM-dd HH:mm');
  return HEURES_[heures];
}

function debutSeance_(s) {
  return s.date + ' ' + s.heure;
}

function jourDecale_(dateIso, jours) {
  const p = dateIso.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + jours));
  return d.toISOString().slice(0, 10);
}

// Dimanche précédant la semaine de la séance, à OUVERTURE_DIMANCHE_HEURE
function ouverture_(s) {
  if (OUVERTURE_DIMANCHE_HEURE < 0) return '0000-00-00 00:00';
  const p = s.date.split('-').map(Number);
  const jourSemaine = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() || 7; // 1 = lundi … 7 = dimanche
  return jourDecale_(s.date, -jourSemaine) + ' ' + ('0' + OUVERTURE_DIMANCHE_HEURE).slice(-2) + ':00';
}

function nettoyer_(s, max) {
  return String(s || '').replace(/^[=+\-@]+/, '').trim().slice(0, max || 80);
}

/* ---------- Séances ---------- */

function seancesAvecInscrits_(inclurePassees) {
  const seances = lire_(ONGLET_SEANCES, COLS_SEANCES);
  const resas = lire_(ONGLET_RESA, COLS_RESA);
  const limite = dansHeures_(-3);
  return seances
    .filter(s => inclurePassees || debutSeance_(s) >= limite)
    .map(s => {
      const inscrits = resas.filter(r => r.seance_id === s.id);
      return { s, inscrits };
    })
    .sort((a, b) => (a.s.date + a.s.heure).localeCompare(b.s.date + b.s.heure));
}

function seancesPubliques_() {
  const maintenant = dansHeures_(0);
  const dansUneSemaine = dansHeures_(7 * 24);
  return seancesAvecInscrits_(false)
    .filter(x => debutSeance_(x.s) > maintenant)
    // On montre la semaine ouverte, plus celle qui ouvre dans les 7 prochains jours
    .filter(x => ouverture_(x.s) <= dansUneSemaine)
    .map(x => {
      const ouv = ouverture_(x.s);
      return {
        id: x.s.id, date: x.s.date, heure: x.s.heure, duree: Number(x.s.duree_min) || 0,
        titre: x.s.titre, lieu: x.s.lieu, places: Number(x.s.places) || 0,
        restantes: Math.max(0, (Number(x.s.places) || 0) - x.inscrits.length),
        ouverte: ouv <= maintenant,
        ouverture: ouv,
        annulee: x.s.annulee || '',
        coach: x.s.coach || ''
      };
    });
}

function seancesAdmin_(passees) {
  return seancesAvecInscrits_(!!passees).map(x => ({
    id: x.s.id, date: x.s.date, heure: x.s.heure, duree: Number(x.s.duree_min) || 0,
    titre: x.s.titre, lieu: x.s.lieu, places: Number(x.s.places) || 0, annulee: x.s.annulee || '', coach: x.s.coach || '',
    inscrits: x.inscrits.map(r => ({ id: r.id, nom: r.nom, telephone: r.telephone, cree_le: r.cree_le }))
  }));
}

function creerSeance_(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) throw new Error('Date invalide.');
  if (!/^\d{2}:\d{2}$/.test(d.heure || '')) throw new Error('Heure invalide.');
  const repetitions = Math.min(Math.max(parseInt(d.semaines, 10) || 1, 1), 52);
  const lignes = [];
  for (let i = 0; i < repetitions; i++) {
    lignes.push({
      id: nouvelId_(),
      date: jourDecale_(d.date, i * 7),
      heure: d.heure,
      duree_min: parseInt(d.duree, 10) || 60,
      titre: nettoyer_(d.titre, 60) || 'Vitaform',
      lieu: nettoyer_(d.lieu, 80),
      places: Math.max(1, parseInt(d.places, 10) || PLACES_PAR_DEFAUT),
      cree_le: maintenant_(),
      coach: nettoyer_(d.coach, 40)
    });
  }
  ajouter_(ONGLET_SEANCES, COLS_SEANCES, lignes);
  return { ok: true, creees: repetitions };
}

function trouverSeance_(id) {
  const s = lire_(ONGLET_SEANCES, COLS_SEANCES).find(x => x.id === String(id));
  if (!s) throw new Error('Séance introuvable.');
  return s;
}

function modifierSeance_(d) {
  const s = trouverSeance_(d.id);
  const feuille = onglet_(ONGLET_SEANCES, COLS_SEANCES);
  const maj = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : s.date,
    heure: /^\d{2}:\d{2}$/.test(d.heure || '') ? d.heure : s.heure,
    duree_min: parseInt(d.duree, 10) || s.duree_min,
    titre: d.titre !== undefined ? (nettoyer_(d.titre, 60) || 'Vitaform') : s.titre,
    lieu: d.lieu !== undefined ? nettoyer_(d.lieu, 80) : s.lieu,
    places: Math.max(1, parseInt(d.places, 10) || Number(s.places))
  };
  COLS_SEANCES.forEach((c, j) => {
    if (maj[c] !== undefined) feuille.getRange(s._ligne, j + 1).setNumberFormat('@').setValue(String(maj[c]));
  });
  return { ok: true };
}

// Annuler une séance (férié, vacances) sans rien effacer : les inscrits restent notés. Motif vide = rétablir.
function annulerSeance_(d) {
  const s = trouverSeance_(d.id);
  const motif = d.retablir ? '' : (nettoyer_(d.motif, 80) || 'Séance annulée');
  onglet_(ONGLET_SEANCES, COLS_SEANCES).getRange(s._ligne, COLS_SEANCES.indexOf('annulee') + 1)
    .setNumberFormat('@').setValue(motif);
  return { ok: true };
}

// Coach de la séance. serie = true : aussi toutes les séances suivantes du même jour et de la même heure
function definirCoach_(d) {
  const s = trouverSeance_(d.id);
  const coach = nettoyer_(d.coach, 40);
  const jour = new Date(s.date + 'T12:00:00Z').getUTCDay();
  const cibles = d.serie
    ? lire_(ONGLET_SEANCES, COLS_SEANCES).filter(x => x.heure === s.heure && x.date >= s.date && new Date(x.date + 'T12:00:00Z').getUTCDay() === jour)
    : [s];
  const feuille = onglet_(ONGLET_SEANCES, COLS_SEANCES);
  const col = COLS_SEANCES.indexOf('coach') + 1;
  cibles.forEach(x => feuille.getRange(x._ligne, col).setNumberFormat('@').setValue(coach));
  return { ok: true, modifiees: cibles.length };
}

function supprimerSeance_(d) {
  const s = trouverSeance_(d.id);
  const feuilleR = onglet_(ONGLET_RESA, COLS_RESA);
  lire_(ONGLET_RESA, COLS_RESA).filter(r => r.seance_id === s.id)
    .map(r => r._ligne).sort((a, b) => b - a).forEach(l => feuilleR.deleteRow(l));
  onglet_(ONGLET_SEANCES, COLS_SEANCES).deleteRow(s._ligne);
  return { ok: true };
}

/* ---------- Réservations ---------- */

function normaliserNom_(n) {
  return String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}

function reserver_(d, parCoach) {
  const s = trouverSeance_(d.seanceId);
  const nom = nettoyer_(d.nom, 60);
  if (nom.length < 2) throw new Error('Indique ton prénom et ton nom.');
  if (s.annulee) throw new Error('Cette séance est annulée (' + s.annulee + ').');
  if (!parCoach && debutSeance_(s) <= dansHeures_(0)) throw new Error('Cette séance a déjà commencé.');
  if (!parCoach && ouverture_(s) > dansHeures_(0)) {
    throw new Error('Les réservations pour cette séance ouvrent le dimanche à ' + OUVERTURE_DIMANCHE_HEURE + 'h.');
  }
  const inscrits = lire_(ONGLET_RESA, COLS_RESA).filter(r => r.seance_id === s.id);
  if (inscrits.some(r => normaliserNom_(r.nom) === normaliserNom_(nom))) {
    throw new Error(nom + ' est déjà inscrit(e) à cette séance.');
  }
  if (!parCoach && inscrits.length >= Number(s.places)) throw new Error('Désolé, la séance est complète.');
  const resa = {
    id: nouvelId_(), seance_id: s.id, nom: nom,
    telephone: nettoyer_(d.telephone, 20),
    code_annulation: Utilities.getUuid().replace(/-/g, '').slice(0, 16),
    cree_le: maintenant_()
  };
  ajouter_(ONGLET_RESA, COLS_RESA, resa);
  return { ok: true, code: resa.code_annulation, reservation: { id: resa.id, nom: nom } };
}

// Plusieurs séances d'un coup : chaque séance a sa réponse, une séance complète n'empêche pas les autres
function reserverPlusieurs_(d) {
  const ids = (Array.isArray(d.seanceIds) ? d.seanceIds : []).map(String).slice(0, 10);
  if (!ids.length) throw new Error('Choisis au moins une séance.');
  const resultats = ids.map(id => {
    try {
      const r = reserver_({ seanceId: id, nom: d.nom, telephone: d.telephone });
      return { seanceId: id, ok: true, code: r.code };
    } catch (err) {
      return { seanceId: id, ok: false, erreur: err.message || String(err) };
    }
  });
  return { ok: true, resultats: resultats };
}

function mesReservations_(codes) {
  const liste = (Array.isArray(codes) ? codes : []).map(String).slice(0, 50);
  if (!liste.length) return [];
  const seances = lire_(ONGLET_SEANCES, COLS_SEANCES);
  return lire_(ONGLET_RESA, COLS_RESA)
    .filter(r => liste.indexOf(r.code_annulation) !== -1)
    .map(r => {
      const s = seances.find(x => x.id === r.seance_id);
      if (!s) return null;
      const debut = debutSeance_(s);
      const annulable = ANNULATION_AUTORISEE && debut > dansHeures_(ANNULATION_HEURES_AVANT);
      return { code: r.code_annulation, nom: r.nom, date: s.date, heure: s.heure, titre: s.titre, lieu: s.lieu, annulable, passee: debut < dansHeures_(0), annulee: s.annulee || '', coach: s.coach || '' };
    })
    .filter(Boolean)
    .sort((a, b) => (a.date + a.heure).localeCompare(b.date + b.heure));
}

function annulerParParticipant_(d) {
  if (!ANNULATION_AUTORISEE) throw new Error("L'annulation en ligne n'est pas possible. Préviens le coach.");
  const r = lire_(ONGLET_RESA, COLS_RESA).find(x => x.code_annulation === String(d.code || ''));
  if (!r) throw new Error('Réservation introuvable (déjà annulée ?).');
  const s = trouverSeance_(r.seance_id);
  if (debutSeance_(s) <= dansHeures_(ANNULATION_HEURES_AVANT)) {
    throw new Error('Trop tard pour annuler en ligne (moins de ' + ANNULATION_HEURES_AVANT + ' h avant). Préviens le coach.');
  }
  onglet_(ONGLET_RESA, COLS_RESA).deleteRow(r._ligne);
  return { ok: true };
}

function retirerParticipant_(d) {
  const r = lire_(ONGLET_RESA, COLS_RESA).find(x => x.id === String(d.reservationId || ''));
  if (!r) throw new Error('Réservation introuvable.');
  onglet_(ONGLET_RESA, COLS_RESA).deleteRow(r._ligne);
  return { ok: true };
}

/** À lancer une fois depuis l'éditeur pour créer les onglets et donner les autorisations. */
function installer() {
  onglet_(ONGLET_SEANCES, COLS_SEANCES);
  onglet_(ONGLET_RESA, COLS_RESA);
  Logger.log('Onglets Seances et Reservations prêts.');
}
