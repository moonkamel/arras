import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWizard, STORAGE_KEY } from '../../site/js/wizard.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    data,
  };
}

test('démarre à l\'étape 1', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  assert.equal(w.state.step, 1);
});

test('next() bloqué tant que le type n\'est pas choisi', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  assert.equal(w.next(), false);
  assert.equal(w.state.step, 1);
  w.set('type', 'maison');
  assert.equal(w.next(), true);
  assert.equal(w.state.step, 2);
});

test('étape 2 : « autre » exige le nom de la commune', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  w.set('type', 'maison'); w.next();
  w.set('sansRue', true);
  w.set('commune', 'autre');
  assert.equal(w.canAdvance(2), false);
  w.set('communeLibre', 'Duisans');
  assert.equal(w.canAdvance(2), true);
});

test('étape 3 : surface null bloque', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  w.set('type', 'appartement'); w.set('annexe', 'oui'); w.set('exterieur', false);
  w.set('surface', null); w.set('pieces', 3);
  assert.equal(w.canAdvance(3), false);
  w.set('surface', 95);
  assert.equal(w.canAdvance(3), true);
});

test('étape 3 maison : mitoyenneté et terrain obligatoires', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  w.set('type', 'maison'); w.set('surface', 95); w.set('pieces', 4);
  assert.equal(w.canAdvance(3), false);
  w.set('mitoyennete', 'un_cote');
  assert.equal(w.canAdvance(3), false);
  w.set('terrain', '150_400');
  assert.equal(w.canAdvance(3), true);
});

test('étape 3 appartement : extérieur et annexe obligatoires', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  w.set('type', 'appartement'); w.set('surface', 55); w.set('pieces', 3);
  assert.equal(w.canAdvance(3), false);
  w.set('exterieur', false);
  assert.equal(w.canAdvance(3), false);
  w.set('annexe', 'non');
  assert.equal(w.canAdvance(3), true);
});

test('étape 4 : le DPE est facultatif', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  w.set('etat', 'a_renover');
  assert.equal(w.canAdvance(4), true);
});

test('étapes 4 et 5 exigent état et projet', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  assert.equal(w.canAdvance(4), false);
  w.set('etat', 'bon_etat');
  assert.equal(w.canAdvance(4), true);
  assert.equal(w.canAdvance(5), false);
  w.set('projet', 'vendre_3_mois');
  assert.equal(w.canAdvance(5), true);
});

test('back() depuis l\'étape 1 reste à 1', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  w.back();
  assert.equal(w.state.step, 1);
});

test('l\'état est restauré depuis le stockage', () => {
  const storage = memoryStorage();
  const w1 = createWizard({ storage, totalSteps: 6 });
  w1.set('type', 'appartement'); w1.next();
  const w2 = createWizard({ storage, totalSteps: 6 });
  assert.equal(w2.state.step, 2);
  assert.equal(w2.state.answers.type, 'appartement');
});

test('un stockage corrompu repart de zéro', () => {
  const w = createWizard({ storage: memoryStorage({ [STORAGE_KEY]: '{oops' }), totalSteps: 6 });
  assert.equal(w.state.step, 1);
});

test('reset() vide le stockage', () => {
  const storage = memoryStorage();
  const w = createWizard({ storage, totalSteps: 6 });
  w.set('type', 'maison'); w.next();
  w.reset();
  assert.equal(w.state.step, 1);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('étape 2 : une rue choisie dans la liste (avec commune et coordonnées)', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  w.set('type', 'maison'); w.next();
  w.set('rue', 'Rue Saint-Aubert'); w.set('commune', 'arras');
  assert.equal(w.canAdvance(2), false, 'rue sans coordonnées : pas choisie dans la liste');
  w.set('lat', 50.29); w.set('lon', 2.77);
  assert.equal(w.canAdvance(2), true);
});

test('étape 2 : sans rue, la commune suffit', () => {
  const w = createWizard({ storage: memoryStorage(), totalSteps: 6 });
  w.set('type', 'maison'); w.next();
  w.set('sansRue', true);
  assert.equal(w.canAdvance(2), false);
  w.set('commune', 'arras');
  assert.equal(w.canAdvance(2), true);
});
