import CONFIG from '../config.js';
import { createWizard } from './wizard.js';
import { parseSurface } from './validate.js';

const TOTAL_STEPS = 6;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const form = $('#estimation');
const wizard = createWizard({ storage: window.sessionStorage, totalSteps: TOTAL_STEPS });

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
  if (isResult) return;

  $$('fieldset[data-step]').forEach((fs) => { fs.hidden = Number(fs.dataset.step) !== step; });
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
  $('[data-parking]').hidden = answers.type !== 'appartement';
  $('[data-commune]').value = answers.commune ?? '';
  $('[data-commune-libre]').hidden = answers.commune !== 'autre';
  form.communeLibre.value = answers.communeLibre ?? '';
  if (document.activeElement !== form.surface) form.surface.value = answers.surfaceText ?? '';
}

function showError(step, message) {
  const el = $(`fieldset[data-step="${step}"] [data-error]`);
  if (message) el.textContent = message;
  el.hidden = false;
}

function hideErrors() {
  $$('[data-error]').forEach((el) => { el.hidden = true; });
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
    if (field === 'type' && btn.dataset.value === 'maison') wizard.set('parking', false);
    hideErrors();
    render();
    if (btn.hasAttribute('data-auto')) goNext();
  });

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
    render();
  });
}

applyConfig();
bindEvents(() => {});
render();

export { wizard, render, showError, $, $$, form };
