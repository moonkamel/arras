// Bandeau de consentement et Pixel Meta (chargé uniquement après « Accepter »).

export const CONSENT_KEY = 'consent.v1';
const MAX_AGE_MS = 182 * 24 * 3600 * 1000; // ~6 mois

export function getConsent(storage) {
  try {
    const saved = JSON.parse(storage.getItem(CONSENT_KEY));
    if (!saved || !['granted', 'denied'].includes(saved.value)) return null;
    if (Date.now() - saved.at > MAX_AGE_MS) return null;
    return saved.value;
  } catch {
    return null;
  }
}

export function setConsent(storage, value) {
  try { storage.setItem(CONSENT_KEY, JSON.stringify({ value, at: Date.now() })); } catch { /* ignore */ }
}

function loadPixel(pixelId, doc) {
  if (!pixelId || window.fbq) return;
  /* eslint-disable */
  // Extrait officiel du Pixel Meta.
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
  n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
  doc,'script','https://connect.facebook.net/en_US/fbevents.js');
  /* eslint-enable */
  // Pas de « correspondance avancée automatique » : aucune donnée saisie
  // dans le formulaire (e-mail, téléphone) n'est envoyée à Meta.
  window.fbq('set', 'autoConfig', false, pixelId);
  window.fbq('init', pixelId);
  window.fbq('track', 'PageView');
}

export function trackLead(category) {
  if (typeof globalThis.window?.fbq === 'function') {
    window.fbq('track', 'Lead', { content_category: category });
  }
}

export function initConsent({ pixelId, storage, doc = document }) {
  const banner = doc.querySelector('[data-cookie-banner]');
  if (!pixelId) {
    // Aucun traceur configuré : pas de bandeau, pas de lien « Gérer les cookies ».
    doc.querySelectorAll('[data-cookie-settings]').forEach((btn) => { btn.hidden = true; });
    return;
  }
  const apply = (value) => { if (value === 'granted') loadPixel(pixelId, doc); };

  const current = getConsent(storage);
  if (current) apply(current);
  else if (banner) banner.hidden = false;

  doc.querySelectorAll('[data-consent]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = btn.dataset.consent;
      setConsent(storage, value);
      banner.hidden = true;
      apply(value);
    });
  });
  doc.querySelectorAll('[data-cookie-settings]').forEach((btn) => {
    btn.addEventListener('click', () => { banner.hidden = false; });
  });
}
