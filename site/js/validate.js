// Validation et normalisation des saisies du formulaire.

/** Numéro français (fixe ou mobile) → "+33XXXXXXXXX", sinon null. */
export function normalizePhone(input) {
  if (typeof input !== 'string') return null;
  let digits = input.replace(/[\s.\-()]/g, '');
  if (digits.startsWith('+33')) digits = '0' + digits.slice(3);
  else if (digits.startsWith('0033')) digits = '0' + digits.slice(4);
  if (!/^0[1-9]\d{8}$/.test(digits)) return null;
  return '+33' + digits.slice(1);
}

/** "+33612345678" → "06 •• •• •• 78" */
export function maskPhone(e164) {
  const national = '0' + e164.slice(3);
  return `${national.slice(0, 2)} •• •• •• ${national.slice(-2)}`;
}

export function isValidEmail(input) {
  if (typeof input !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.trim());
}

/** "95,5" → 95.5 ; null si non numérique ou hors 10–1000 m². */
export function parseSurface(input) {
  if (typeof input !== 'string') return null;
  const text = input.replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return value >= 10 && value <= 1000 ? value : null;
}
