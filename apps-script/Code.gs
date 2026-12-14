/**
 * Réception des leads du site d'estimation.
 * Déploiement : voir GUIDE.md.
 * Propriétés du script (Paramètres du projet › Propriétés du script) :
 *   TOKEN       même valeur que lead.token dans site/config.js
 *   RECIPIENTS  adresses e-mail à prévenir, séparées par des virgules
 */

var SHEET_NAME = 'Leads';
var MIN_ELAPSED_MS = 4000;

var HEADER = [
  'date', 'prenom', 'telephone', 'email', 'type', 'commune', 'rue', 'surface', 'pieces', 'etat',
  'mitoyennete', 'terrain', 'exterieur', 'annexe', 'dpe', 'projet', 'creneau', 'estimation_basse',
  'estimation_haute', 'utm_source', 'utm_campaign', 'utm_content', 'fbclid', 'statut',
];

var PROJETS = {
  vendre_3_mois: 'Vendre dans les 3 mois',
  vendre_annee: "Vendre dans l'année",
  curiosite: 'Simple curiosité',
};

// --- Fonctions pures (testées hors Apps Script) ------------------------------

function shouldReject(lead, token) {
  if (!lead || typeof lead !== 'object') return true;
  if (lead.hp) return true;
  if (typeof lead.elapsed_ms !== 'number' || lead.elapsed_ms < MIN_ELAPSED_MS) return true;
  if (token && lead.token !== token) return true;
  return false;
}

/** Empêche le tableur d'interpréter une saisie comme formule ou nombre. */
function asText(value) {
  if (typeof value !== 'string') return value;
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function formatLeadRow(lead) {
  return HEADER.map(function (key) {
    if (key === 'statut') return '';
    var value = lead[key];
    return value === undefined || value === null ? '' : asText(value);
  });
}

// --- Apps Script --------------------------------------------------------------

function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var lead;
  try {
    lead = JSON.parse(e.postData.contents);
  } catch (err) {
    return ContentService.createTextOutput('ok');
  }
  if (shouldReject(lead, props.getProperty('TOKEN') || '')) {
    return ContentService.createTextOutput('ok');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet();
    sheet.appendRow(formatLeadRow(lead));
  } finally {
    lock.releaseLock();
  }

  notify(lead, props.getProperty('RECIPIENTS') || '');
  return ContentService.createTextOutput('ok');
}

function getSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADER);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function euros(n) {
  return n === '' || n === undefined ? '—' : Number(n).toLocaleString('fr-FR') + ' €';
}

function notify(lead, recipients) {
  if (!recipients) return;
  var projet = PROJETS[lead.projet] || lead.projet;
  var urgent = lead.projet === 'vendre_3_mois';
  var subject = (urgent ? '🔥 ' : '') + 'Nouveau lead — ' + lead.commune + ' — ' + projet;
  var tel = String(lead.telephone || '');
  var lines = [
    'Prénom : ' + lead.prenom,
    'Téléphone : ' + tel,
    'E-mail : ' + lead.email,
    '',
    'Bien : ' + lead.type + ', ' + lead.surface + ' m², ' + lead.pieces + ' pièces',
    'Commune : ' + lead.commune,
    'État : ' + lead.etat + ' — DPE : ' + (lead.dpe || '—'),
    lead.type === 'maison'
      ? 'Maison : ' + (lead.mitoyennete || '—') + ' — terrain : ' + (lead.terrain || '—')
      : 'Balcon/terrasse : ' + (lead.exterieur || '—') + ' — cave/garage/parking : ' + (lead.annexe || '—'),
    'Projet : ' + projet,
    'Estimation affichée : ' + euros(lead.estimation_basse) + ' – ' + euros(lead.estimation_haute),
    '',
    'Source : ' + (lead.utm_source || '—') + ' / ' + (lead.utm_campaign || '—') + ' / ' + (lead.utm_content || '—'),
    '',
    'À rappeler sous 24 h.',
  ];
  var esc = function (s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };
  var html = lines.map(esc).join('<br>')
    .replace(esc('Téléphone : ' + tel), 'Téléphone : <a href="tel:' + esc(tel) + '">' + esc(tel) + '</a>');
  MailApp.sendEmail({ to: recipients, subject: subject, body: lines.join('\n'), htmlBody: html });
}
