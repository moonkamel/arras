import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, maskPhone, isValidEmail, parseSurface } from '../../site/js/validate.js';

test('normalise les formats de mobile courants en +33', () => {
  for (const input of ['06 12 34 56 78', '0612345678', '+33 6 12 34 56 78', '+33612345678', '06.12.34.56.78', '06-12-34-56-78', '0033612345678']) {
    assert.equal(normalizePhone(input), '+33612345678', input);
  }
});

test('accepte un fixe', () => {
  assert.equal(normalizePhone('03 21 00 00 00'), '+33321000000');
});

test('rejette les numéros invalides', () => {
  for (const input of ['12345', '0012345678', '', '06 12 34 56', '00 12 34 56 78', undefined]) {
    assert.equal(normalizePhone(input), null, String(input));
  }
});

test('masque le numéro', () => {
  assert.equal(maskPhone('+33612345678'), '06 •• •• •• 78');
});

test('valide les e-mails', () => {
  assert.equal(isValidEmail('a@b.fr'), true);
  assert.equal(isValidEmail(' jean.dupont@exemple.com '), true);
  assert.equal(isValidEmail('a@b'), false);
  assert.equal(isValidEmail('a b@c.fr'), false);
  assert.equal(isValidEmail(''), false);
});

test('lit la surface avec virgule, point ou espaces', () => {
  assert.equal(parseSurface('95,5'), 95.5);
  assert.equal(parseSurface('95.5'), 95.5);
  assert.equal(parseSurface(' 95 '), 95);
  assert.equal(parseSurface('1 000'), 1000);
});

test('rejette une surface hors 10–1000 ou non numérique', () => {
  for (const input of ['0', '5000', 'abc', '', '9', '1000,5']) {
    assert.equal(parseSurface(input), null, input);
  }
});
