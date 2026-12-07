// Remplit les pages légales à partir de config.js.
import CONFIG from '../config.js';

const values = {
  'brand.name': CONFIG.brand.name,
  'publisher.name': CONFIG.publisher.name,
  'publisher.email': CONFIG.publisher.email,
  'publisher.structure': CONFIG.publisher.structure,
  'publisher.siren': CONFIG.publisher.siren,
  'publisher.address': CONFIG.publisher.address,
  'publisher.host.name': CONFIG.publisher.host.name,
  'publisher.host.address': CONFIG.publisher.host.address,
  'publisher.recipientLabel': CONFIG.publisher.recipientLabel,
  'publisher.retention': CONFIG.publisher.retention,
  callbackDelay: CONFIG.callbackDelay,
};

document.querySelectorAll('[data-field]').forEach((el) => {
  const value = values[el.dataset.field];
  if (value) {
    el.textContent = value;
    if (el.tagName === 'A' && el.dataset.field === 'publisher.email') el.href = `mailto:${value}`;
  }
});

// Une ligne optionnelle dont le champ est vide est masquée.
document.querySelectorAll('[data-optional]').forEach((line) => {
  const field = line.querySelector('[data-field]');
  if (field && !values[field.dataset.field]) line.hidden = true;
});

if (CONFIG.brand.primaryColor) document.documentElement.style.setProperty('--primary', CONFIG.brand.primaryColor);
