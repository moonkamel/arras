import { test } from 'node:test';
import assert from 'node:assert/strict';
import CONFIG from '../../site/config.js';

test('Arras est la première commune', () => {
  assert.equal(CONFIG.communes[0].id, 'arras');
});

test('chaque commune a un prix maison et appartement plausible', () => {
  for (const c of CONFIG.communes) {
    const p = CONFIG.prices[c.id];
    assert.ok(p, `prix manquant pour ${c.id}`);
    for (const t of ['maison', 'appartement']) {
      assert.ok(p[t] >= 800 && p[t] <= 6000, `${c.id}.${t} = ${p[t]}`);
    }
  }
});

test('un prix par défaut de zone existe', () => {
  assert.ok(CONFIG.prices._defaut.maison > 0);
  assert.ok(CONFIG.prices._defaut.appartement > 0);
});

test('marge de ±10 %', () => {
  assert.equal(CONFIG.margin, 0.1);
});

test('tranches de surface DVF : décroissantes, dernière tranche ouverte', () => {
  for (const type of ['maison', 'appartement']) {
    const bands = CONFIG.coefficients.surface[type];
    assert.equal(bands.at(-1).upTo, undefined, type);
    for (let i = 1; i < bands.length; i++) {
      if (i < bands.length - 1) assert.ok(bands[i].upTo > bands[i - 1].upTo, `${type} tranches triées`);
      assert.ok(bands[i].coef <= bands[i - 1].coef, `${type} coef décroissant`);
    }
  }
});

test('mitoyenneté : individuelle > un côté > deux côtés', () => {
  const m = CONFIG.coefficients.maison.mitoyennete;
  assert.ok(m.individuelle > m.un_cote && m.un_cote > m.deux_cotes);
});

test('terrain : coefficient croissant avec la surface de terrain', () => {
  const t = Object.values(CONFIG.coefficients.maison.terrain);
  assert.equal(t.length, 5);
  for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1]);
});

test('DPE : seules les étiquettes F et G décotent, jamais plus de 20 %', () => {
  for (const type of ['maison', 'appartement']) {
    const d = CONFIG.coefficients.dpe[type];
    assert.deepEqual(Object.keys(d).sort(), ['f', 'g']);
    assert.ok(d.g <= d.f && d.f < 1 && d.g >= 0.8, type);
  }
});

test('tous les coefficients restent entre 0,7 et 1,3', () => {
  const walk = (o) => Object.values(o).flatMap((v) => (typeof v === 'number' ? [v] : walk(v)));
  const { surface, ...rest } = CONFIG.coefficients;
  const values = [...walk(rest), ...Object.values(surface).flat().map((b) => b.coef)];
  for (const v of values) assert.ok(v >= 0.7 && v <= 1.3, String(v));
});
