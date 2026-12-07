import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchStreets, ENDPOINTS } from '../../site/js/geo.js';

const feature = (name, city, citycode, lon = 2.78, lat = 50.29) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat] },
  properties: { label: `${name} 62000 ${city}`, name, city, citycode, postcode: '62000', type: 'street' },
});
const json = (body, ok = true) => ({ ok, status: ok ? 200 : 503, json: async () => body });

test('moins de 3 lettres : aucune requête', async () => {
  let calls = 0;
  const res = await searchStreets('ru', { fetch: async () => { calls++; return json({ features: [] }); } });
  assert.deepEqual(res, []);
  assert.equal(calls, 0);
});

test('rues du Pas-de-Calais seulement, avec coordonnées et commune', async () => {
  const urls = [];
  const fetch = async (url) => {
    urls.push(String(url));
    return json({ features: [
      feature('Rue Saint-Aubert', 'Arras', '62041', 2.77, 50.291),
      feature('Rue Saint-Aubert', 'Lille', '59350'),
      feature('Rue Saint-Aubert', 'Arras', '62041', 2.77, 50.291), // doublon
    ] });
  };
  const res = await searchStreets('rue saint aubert', { fetch });
  assert.deepEqual(res, [{
    label: 'Rue Saint-Aubert 62000 Arras', name: 'Rue Saint-Aubert', city: 'Arras',
    citycode: '62041', postcode: '62000', lat: 50.291, lon: 2.77,
  }]);
  assert.equal(urls.length, 1);
  assert.ok(urls[0].startsWith(ENDPOINTS[0]));
  const u = new URL(urls[0]);
  assert.equal(u.searchParams.get('q'), 'rue saint aubert');
  assert.equal(u.searchParams.get('type'), 'street');
});

test('service principal en panne : le second prend le relais', async () => {
  const urls = [];
  const fetch = async (url) => {
    urls.push(String(url));
    if (urls.length === 1) return json({}, false);
    return json({ features: [feature('Rue Gambetta', 'Arras', '62041')] });
  };
  const res = await searchStreets('rue gambetta', { fetch });
  assert.equal(res.length, 1);
  assert.ok(urls[1].startsWith(ENDPOINTS[1]));
});

test('les deux services injoignables : liste vide, pas d\'exception', async () => {
  const res = await searchStreets('rue gambetta', { fetch: async () => { throw new Error('réseau'); } });
  assert.deepEqual(res, []);
});

test('réponse malformée ignorée', async () => {
  const res = await searchStreets('rue gambetta', { fetch: async () => json({ features: [{ properties: {} }, null] }) });
  assert.deepEqual(res, []);
});
