import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launchProblems } from '../../scripts/check-launch.js';

const ready = {
  publisher: { name: 'Camille Test', email: 'c@exemple.fr' },
  lead: { endpoint: 'https://script.google.com/macros/s/x/exec', token: 'tok' },
};

test('configuration complète : aucun problème', () => {
  assert.deepEqual(launchProblems(ready), []);
});

test('nom, e-mail, endpoint ou jeton manquants sont signalés', () => {
  const problems = launchProblems({ publisher: { name: '', email: '' }, lead: { endpoint: '', token: '' } });
  assert.equal(problems.length, 4);
  assert.ok(problems.some((p) => p.includes('publisher.name')));
  assert.ok(problems.some((p) => p.includes('publisher.email')));
  assert.ok(problems.some((p) => p.includes('lead.endpoint')));
  assert.ok(problems.some((p) => p.includes('lead.token')));
});
