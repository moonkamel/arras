import CONFIG from '../config.js?v=12';
import { createWizard } from './wizard.js?v=12';
import { parseSurface, normalizePhone, isValidEmail, maskPhone } from './validate.js';
import { computeEstimate, findSales, readyMessage } from './estimate.js?v=12';
import { searchStreets, isSearchable } from './geo.js?v=12';
import { buildLead, sendLead } from './submit.js?v=12';
import { initConsent, trackLead } from './consent.js';
import { createStepCounter, trafficSource } from './stats.js?v=12';

const TOTAL_STEPS = 6;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const form = $('#estimation');
const wizard = createWizard({ storage: window.sessionStorage, totalSteps: TOTAL_STEPS });
const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

// Paramètres publicitaires (UTM, fbclid) conservés pour la session.
const PARAMS_KEY = 'estim.params';
function adParams() {
  const current = new URLSearchParams(window.location.search);
  try {
    if (['utm_source', 'utm_campaign', 'utm_content', 'fbclid'].some((k) => current.has(k))) {
      sessionStorage.setItem(PARAMS_KEY, current.toString());
      return current;
    }
    return new URLSearchParams(sessionStorage.getItem(PARAMS_KEY) ?? '');
  } catch {
    return current;
  }
}
const params = adParams();

// Compteur anonyme des étapes (site/stats.php) : sans cookie ni donnée personnelle.
const countStep = createStepCounter({
  storage: (() => { try { return window.localStorage; } catch { return window.sessionStorage; } })(),
  source: trafficSource(params),
  send: (body) => {
    if (!CONFIG.statsEndpoint) return;
    try { navigator.sendBeacon(CONFIG.statsEndpoint, body); } catch { /* sans importance */ }
  },
});

// Prix du voisinage (22 Ko), chargés en arrière-plan ; sans eux, prix de la commune.
const gridPromise = fetch(CONFIG.voisinage.url)
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null);
const timeout = (ms) => new Promise((r) => { setTimeout(() => r(null), ms); });
const gridOrNull = () => Promise.race([gridPromise, timeout(2000)]);

// Ventes récentes (~40 Ko compressés) : chargées une fois la rue choisie.
let salesPromise = null;
const loadSales = () => {
  salesPromise ??= fetch(CONFIG.comparables.url)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  return salesPromise;
};
const salesOrNull = () => Promise.race([loadSales(), timeout(2500)]);

const CRENEAUX = { matin: 'le matin', midi: 'entre midi et 14 h', soir: 'en fin de journée' };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const communeByInsee = (code) => CONFIG.communes.find((c) => c.insee === code);

// --- Configuration ----------------------------------------------------------
function applyConfig() {
  const values = { 'brand.name': CONFIG.brand.name, callbackDelay: CONFIG.callbackDelay };
  $$('[data-config]').forEach((el) => { el.textContent = values[el.dataset.config] ?? el.textContent; });
  if (CONFIG.brand.primaryColor) document.documentElement.style.setProperty('--primary', CONFIG.brand.primaryColor);

  const select = $('[data-commune]');
  for (const c of CONFIG.communes) select.add(new Option(c.label, c.id));
  select.add(new Option('Autre commune', 'autre'));
}

// --- Lecture des valeurs ----------------------------------------------------
function parseValue(field, raw) {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (field === 'pieces') return Number(raw);
  return raw;
}

// --- Rendu -------------------------------------------------------------------
function render() {
  const { step, answers } = wizard.state;
  const isResult = step === 'result';

  form.hidden = isResult;
  $('[data-result]').hidden = !isResult;
  if (isResult) { renderResult(wizard.state.result); return; }

  $$('fieldset[data-step]').forEach((fs) => { fs.hidden = Number(fs.dataset.step) !== step; });
  if (step > 1) countStep(`s${step}`);
  if (step === TOTAL_STEPS) showReady();
  $('[data-step-current]').textContent = step;
  const pct = Math.round((step / TOTAL_STEPS) * 100);
  $('[data-step-percent]').textContent = `${pct} %`;
  $('[data-progress-fill]').style.width = `${pct}%`;

  $('[data-back]').hidden = step === 1;
  $('[data-next]').textContent = step === TOTAL_STEPS ? 'Voir mon estimation' : 'Continuer';
  $('[data-actions]').hidden = step === 1; // tuiles à avancement automatique
  $('[data-next]').hidden = step === 5;

  $$('button[data-field]').forEach((btn) => {
    const value = parseValue(btn.dataset.field, btn.dataset.value);
    btn.setAttribute('aria-pressed', String(answers[btn.dataset.field] === value));
  });
  $$('[data-only]').forEach((el) => { el.hidden = el.dataset.only !== answers.type; });
  $('[data-rue-zone]').hidden = Boolean(answers.sansRue);
  $('[data-commune-zone]').hidden = !answers.sansRue;
  if (document.activeElement !== form.rue) form.rue.value = answers.rueText ?? '';
  const prefilled = CONFIG.communes.find((c) => c.id === answers.commune);
  form.rue.placeholder = `ex. ${CONFIG.ville.rueExemple}, ${prefilled && !answers.rue ? prefilled.label : CONFIG.ville.label}`;
  $('[data-commune]').value = answers.commune ?? '';
  $('[data-commune-libre]').hidden = answers.commune !== 'autre';
  form.communeLibre.value = answers.communeLibre ?? '';
  if (document.activeElement !== form.surface) form.surface.value = answers.surfaceText ?? '';
}

function renderResult(result) {
  const { estimate, phone, sent, place, radiusM, recent = [], creneau } = result;
  $('[data-result-range]').hidden = !estimate;
  $('[data-result-custom]').hidden = Boolean(estimate);
  if (estimate) {
    $('[data-low]').textContent = euro.format(estimate.low);
    $('[data-high]').textContent = euro.format(estimate.high);
    const basis = $('[data-basis]');
    basis.textContent = estimate.nearby
      ? `Basé sur ${estimate.nearby} ventes à moins de ${radiusM ?? 500} m de votre rue (base publique DVF, 3 dernières années).`
      : (place ? `Basé sur les ventes ${place} (base publique DVF, 3 dernières années).` : '');
    if (estimate.comparables) {
      const km = (CONFIG.comparables.appartement.rayonM / 1000).toLocaleString('fr-FR');
      basis.textContent += ` Affiné avec ${estimate.comparables} appartements de surface proche vendus à moins de ${km} km.`;
    }
    basis.hidden = !basis.textContent;
  }
  renderRecent(recent);
  $('[data-masked-phone]').textContent = maskPhone(phone);
  $('[data-creneau-text]').textContent = CRENEAUX[creneau] ? `, de préférence ${CRENEAUX[creneau]},` : '';
  const fallback = $('[data-fallback]');
  fallback.hidden = sent;
  if (!sent) {
    fallback.textContent = '';
    const contact = CONFIG.fallbackPhone || CONFIG.publisher.email;
    if (contact) {
      fallback.append('Si vous n\'êtes pas rappelé, contactez-nous au ');
      const link = document.createElement('a');
      link.href = CONFIG.fallbackPhone ? `tel:${CONFIG.fallbackPhone.replace(/\s/g, '')}` : `mailto:${contact}`;
      link.textContent = contact;
      fallback.append(link, '.');
    } else {
      fallback.hidden = true;
    }
  }
}

// Ventes proches : rue (sans numéro), mois, surface, pièces, prix.
function renderRecent(recent) {
  const list = $('[data-recent-list]');
  list.textContent = '';
  for (const v of recent) {
    const li = document.createElement('li');
    const head = document.createElement('span');
    head.className = 'recent-price';
    head.textContent = euro.format(v.prix);
    const detail = document.createElement('span');
    const mois = `${MOIS[(v.mois % 100) - 1]} ${Math.floor(v.mois / 100)}`;
    detail.textContent = `${v.surface} m², ${v.pieces} pièce${v.pieces > 1 ? 's' : ''} · ${v.rue || 'rue non précisée'} · ${mois}`;
    li.append(head, detail);
    list.append(li);
  }
  $('[data-recent]').hidden = recent.length === 0;
}

// Étape 6 : l'estimation est calculée avant la demande de coordonnées, pour
// l'annoncer avec le vrai nombre de ventes utilisées (sans afficher de prix).
let readyToken = 0;
async function showReady() {
  const box = $('[data-ready]');
  const token = ++readyToken;
  const { answers } = wizard.state;
  const [grid, sales] = answers.sansRue ? [null, null] : await Promise.all([gridOrNull(), salesOrNull()]);
  if (token !== readyToken || wizard.state.step !== TOTAL_STEPS) return;
  const known = CONFIG.communes.find((c) => c.id === answers.commune);
  const text = readyMessage(computeEstimate(answers, CONFIG, grid, sales), {
    radiusM: grid?.radiusM,
    place: known ? `à ${known.label}` : undefined,
  });
  $('[data-ready-basis]').textContent = text ?? '';
  box.hidden = !text;
}

// --- Envoi -------------------------------------------------------------------
let sending = false;
async function handleSubmit() {
  if (sending) return;
  const contact = {
    prenom: form.prenom.value,
    telephone: form.telephone.value,
    email: form.email.value,
    website: form.website.value,
  };
  const phone = normalizePhone(contact.telephone);
  let message = ''; let field = null;
  if (!contact.prenom.trim()) { message = 'Indiquez votre prénom.'; field = form.prenom; }
  else if (!phone) { message = 'Indiquez un numéro de téléphone valide (ex. 06 12 34 56 78).'; field = form.telephone; }
  else if (contact.email.trim() && !isValidEmail(contact.email)) { message = 'Vérifiez votre adresse e-mail, ou laissez le champ vide.'; field = form.email; }
  else if (!form.consent.checked) { message = 'Cochez la case pour être recontacté.'; field = form.consent; }
  if (message) { showError(TOTAL_STEPS, message, field); return; }

  sending = true;
  const button = $('[data-next]');
  button.disabled = true;
  button.textContent = 'Envoi en cours…';

  const { answers, startedAt } = wizard.state;
  const [grid, sales] = answers.sansRue ? [null, null] : await Promise.all([gridOrNull(), salesOrNull()]);
  const estimate = computeEstimate(answers, CONFIG, grid, sales);
  const { affichage } = CONFIG.comparables;
  const recent = estimate
    ? findSales(answers, answers.type, answers.surface, sales, affichage)
      .sort((a, b) => b.mois - a.mois).slice(0, affichage.nombre)
      .map(({ rue, mois, surface, pieces, prix }) => ({ rue, mois, surface, pieces, prix }))
    : [];
  const known = CONFIG.communes.find((c) => c.id === answers.commune);
  const place = known ? `à ${known.label}` : `à ${CONFIG.zone.label}`;
  const lead = buildLead(answers, contact, estimate, {
    params,
    token: CONFIG.lead.token,
    elapsedMs: startedAt ? Date.now() - startedAt : 0,
    communeLabel: CONFIG.communes.find((c) => c.id === answers.commune)?.label,
  });
  const sent = await sendLead(lead, { endpoint: CONFIG.lead.endpoint });
  document.dispatchEvent(new CustomEvent('lead:sent', { detail: { sent, type: answers.type } }));
  if (sent) countStep('envoi');

  wizard.complete({ estimate, phone, sent, place, radiusM: grid?.radiusM, recent, creneau: answers.creneau });
  button.disabled = false;
  sending = false;
  render();
  $('.card').scrollIntoView({ block: 'start', behavior: 'smooth' });
  // Amène le focus clavier (et le lecteur d'écran) sur le résultat.
  const target = [$('[data-result-focus]'), $('[data-result-custom]')].find((el) => el && el.offsetParent);
  target?.focus({ preventScroll: true });
}

function showError(step, message, field) {
  hideErrors();
  const el = $(`fieldset[data-step="${step}"] [data-error]`);
  if (message) el.textContent = message;
  el.hidden = false;
  if (field) {
    field.setAttribute('aria-invalid', 'true');
    if (el.id) field.setAttribute('aria-describedby', el.id);
    field.focus();
  }
}

function hideErrors() {
  $$('[data-error]').forEach((el) => { el.hidden = true; });
  $$('[aria-invalid]').forEach((el) => {
    el.removeAttribute('aria-invalid');
    el.removeAttribute('aria-describedby');
  });
}

function goNext() {
  const { step } = wizard.state;
  if (wizard.next()) {
    hideErrors();
    render();
    const legend = $(`fieldset[data-step="${wizard.state.step}"] legend`);
    legend?.setAttribute('tabindex', '-1');
    legend?.focus({ preventScroll: true });
    $('.card').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } else if (step === 2) {
    showError(2, wizard.state.answers.sansRue ? 'Indiquez la commune.' : 'Choisissez votre rue dans la liste proposée.');
  } else {
    showError(step);
  }
}

// --- Événements --------------------------------------------------------------
function bindEvents(onSubmit) {
  form.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-field]');
    if (!btn) return;
    const field = btn.dataset.field;
    wizard.set(field, parseValue(field, btn.dataset.value));
    hideErrors();
    render();
    if (btn.hasAttribute('data-auto')) goNext();
  });

  bindStreetSearch();
  $$('[data-sans-rue]').forEach((btn) => btn.addEventListener('click', () => {
    const sans = btn.dataset.sansRue === 'true';
    wizard.set('sansRue', sans);
    hideErrors();
    render();
    (sans ? $('[data-commune]') : form.rue).focus();
  }));
  $('[data-commune]').addEventListener('change', (e) => { wizard.set('commune', e.target.value); hideErrors(); render(); });
  form.communeLibre.addEventListener('input', (e) => wizard.set('communeLibre', e.target.value));
  form.surface.addEventListener('input', (e) => {
    wizard.set('surfaceText', e.target.value);
    wizard.set('surface', parseSurface(e.target.value));
  });

  $('[data-back]').addEventListener('click', () => { wizard.back(); hideErrors(); render(); });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (wizard.state.step === TOTAL_STEPS) onSubmit();
    else goNext();
  });

  $('[data-restart]').addEventListener('click', (event) => {
    event.preventDefault();
    wizard.reset();
    form.reset();
    hideErrors();
    render();
  });
}

// --- Recherche de rue (liste de suggestions accessible au clavier) -----------
function bindStreetSearch() {
  const input = form.rue;
  const list = $('[data-rue-list]');
  const status = $('[data-rue-status]');
  const defaultStatus = status.textContent;
  let results = []; let active = -1; let timer; let controller;

  const close = () => {
    list.hidden = true; list.textContent = ''; results = []; active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const highlight = (i) => {
    active = i;
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
    if (i >= 0) input.setAttribute('aria-activedescendant', `rue-opt-${i}`);
  };
  const choose = (s) => {
    const known = communeByInsee(s.citycode);
    wizard.set('rue', s.name);
    wizard.set('rueText', `${s.name}, ${s.city}`);
    wizard.set('lat', s.lat);
    wizard.set('lon', s.lon);
    wizard.set('commune', known ? known.id : 'autre');
    wizard.set('communeLibre', known ? '' : s.city);
    loadSales();
    input.value = `${s.name}, ${s.city}`;
    close();
    status.textContent = defaultStatus;
    hideErrors();
    render();
  };
  const show = (items) => {
    results = items;
    list.textContent = '';
    items.forEach((s, i) => {
      const li = document.createElement('li');
      li.id = `rue-opt-${i}`;
      li.setAttribute('role', 'option');
      li.append(s.name);
      const small = document.createElement('small');
      small.textContent = `${s.postcode} ${s.city}`.trim();
      li.append(small);
      // pointerdown : avant la perte de focus du champ
      li.addEventListener('pointerdown', (e) => { e.preventDefault(); choose(s); });
      list.append(li);
    });
    list.hidden = items.length === 0;
    input.setAttribute('aria-expanded', String(items.length > 0));
    highlight(-1);
  };

  input.addEventListener('input', () => {
    wizard.set('rueText', input.value);
    if (wizard.state.answers.rue) { wizard.set('rue', ''); wizard.set('lat', null); wizard.set('lon', null); }
    clearTimeout(timer);
    controller?.abort();
    status.textContent = defaultStatus;
    if (!isSearchable(input.value)) {
      close();
      if (input.value.trim()) status.textContent = 'Continuez avec le nom de la rue (ex. « 24 rue Ronville ») : les suggestions apparaissent dès les premières lettres.';
      return;
    }
    timer = setTimeout(async () => {
      controller = new AbortController();
      const items = await searchStreets(input.value, { signal: controller.signal, near: CONFIG.ville.centre, departement: CONFIG.ville.departement });
      if (controller.signal.aborted) return;
      show(items);
      if (!items.length) status.textContent = 'Aucune rue trouvée. Vérifiez l\'orthographe, ou choisissez « Je ne trouve pas ma rue ».';
    }, 250);
  });
  input.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); highlight((active + 1) % results.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); highlight((active - 1 + results.length) % results.length); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(results[Math.max(active, 0)]); }
    else if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
}

// Lien depuis une page de prix (/?commune=achicourt) : commune pré-remplie.
function prefillCommune() {
  const id = new URLSearchParams(window.location.search).get('commune');
  if (id && !wizard.state.answers.commune && CONFIG.communes.some((c) => c.id === id)) {
    wizard.set('commune', id);
  }
}

applyConfig();
prefillCommune();
bindEvents(handleSubmit);
render();
countStep('visite');
initConsent({ pixelId: CONFIG.pixelId, storage: window.localStorage });
document.addEventListener('lead:sent', (e) => { if (e.detail.sent) trackLead(e.detail.type); });

