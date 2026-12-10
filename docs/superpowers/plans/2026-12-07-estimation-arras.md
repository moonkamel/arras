# Estimation Arras — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static, mobile-first lead-capture page that turns Meta ad traffic into homeowner leads (Arras area) via a 6-step estimation form, shows an indicative price range after contact capture, and delivers each lead to a Google Sheet + alert e-mail.

**Architecture:** Plain HTML/CSS + browser ES modules in `site/`, no framework, no runtime dependency. Pure logic (estimate, validation) lives in small modules unit-tested with `node --test`. Leads are POSTed (`no-cors`, `text/plain` JSON) to a Google Apps Script web app that appends to a Sheet and e-mails recipients. Every operator-specific value lives in `site/config.js`.

**Tech Stack:** HTML5, CSS, vanilla JS (ES modules), Node ≥ 20 (`node --test`), Playwright library (pre-installed, `require('playwright')`), Python 3 (DVF script, stdlib only), Google Apps Script, Vercel static hosting.

**Spec:** `docs/superpowers/specs/2026-12-07-estimation-arras-design.md`

## Global Constraints

- The string `foncia` (case-insensitive) must not appear anywhere in `site/`, `apps-script/`, `scripts/`, `README.md`.
- No agent first/last name in any page. Publisher identity only in `mentions-legales.html` and `confidentialite.html`, rendered from `config.js`.
- Wording: "service local", never "indépendant" / "neutre". No invented stats, reviews or counters.
- Consent checkbox, unchecked by default, label exactly: « J'accepte d'être recontacté par un conseiller immobilier partenaire au sujet de mon estimation. »
- Data recipient wording default: « un conseiller immobilier partenaire exerçant dans le secteur d'Arras ».
- Pixel loaded only after explicit "Accepter"; nothing loaded if `pixelId` is empty.
- No third-party requests before consent (Inter is self-hosted, woff2 in `site/fonts/`).
- Page weight < 150 KB excluding fonts. Touch targets ≥ 44 px. Text contrast AA.
- Visual direction A: white bg, primary `#1E3A5F` (configurable), reassurance green `#1E5E3A` on `#E7F4EC`, text `#1A2433` / `#4A5668`, borders `#E6EAF0`, radii 12–16 px.
- Range: ±8 % margin, low rounded down / high rounded up to 1 000 €.
- Callback delay copy: « sous 24 h » (from config).
- All copy in French.

## Review Focus

1. Phone typed as `06 12 34 56 78`, `0612345678`, `+33 6 12 34 56 78`, `+33612345678`, `06.12.34.56.78` must all be accepted and normalised to `+33612345678`; landlines (`03…`) accepted too; `12345` rejected.
2. Surface typed with a comma (`95,5`), spaces, or out of range (`0`, `5000`) — comma accepted, out-of-range blocked with a message, never a NaN range.
3. User taps "Voir mon estimation" twice / slow network — exactly one lead sent, button disabled while sending.
4. Page refreshed or back button mid-form — answers and current step restored from sessionStorage; after a completed submission, a refresh shows the result, not a second send.
5. Ad-blocker blocks the Pixel or the Apps Script URL — form still completes and shows the result (with fallback contact message if sending failed).

---

## File map

```
site/index.html              landing + wizard + result (one page)
site/mentions-legales.html   legal notice template
site/confidentialite.html    privacy policy template
site/config.js               ALL operator values (export default CONFIG)
site/css/style.css           direction A styles
site/fonts/inter-*.woff2     self-hosted Inter 400/600/700 latin
site/js/estimate.js          computeEstimate()
site/js/validate.js          phone/email/surface helpers
site/js/wizard.js            step state, sessionStorage, rendering hooks
site/js/submit.js            buildLead(), sendLead()
site/js/consent.js           cookie banner + Pixel loader + trackLead()
site/js/legal.js             fills legal pages from CONFIG
site/js/main.js              wires everything on index.html
apps-script/Code.gs          doPost → Sheet + MailApp
apps-script/GUIDE.md         step-by-step deployment for the operator
scripts/dvf-prix.py          computes median €/m² from DVF CSVs
scripts/check-brand.sh       fails if forbidden strings are present
tests/unit/*.test.js         node --test
tests/e2e/flow.test.js       node --test + playwright
package.json                 "type":"module", scripts: test, test:e2e, check
vercel.json                  outputDirectory: site
README.md                    mise en ligne + checklist de lancement
```

---

### Task 1: DVF prices + config

**Files:**
- Create: `scripts/dvf-prix.py`, `site/config.js`, `package.json`, `tests/unit/config.test.js`

**Interfaces:**
- Produces: `site/config.js` → `export default CONFIG` with shape:
  ```js
  {
    brand: { name: 'Estimation Arras', tagline: string, primaryColor: '#1E3A5F' },
    zone: { label: 'Arras et alentours' },
    callbackDelay: '24 h',
    communes: [{ id: 'arras', label: 'Arras', insee: '62041' }, ...],   // Arras first
    prices: {                     // €/m² medians
      _defaut: { maison: n, appartement: n },
      arras: { maison: n, appartement: n }, ...
    },
    priceSource: { label: 'DVF (data.gouv.fr)', period: 'YYYY-MM–YYYY-MM', counts: { arras: { maison: n, appartement: n }, ... } },
    coefficients: {
      etat: { a_renover: 0.85, bon_etat: 1.0, refait_neuf: 1.1 },
      exterieur: 0.05, parking: 0.03,
      petiteSurface: { maxM2: 30, coef: 1.05 }, grandeSurface: { minM2: 150, coef: 0.95 }
    },
    margin: 0.08,
    bounds: { min: 20000, max: 1500000 },
    lead: { endpoint: '', token: '' },
    pixelId: '',
    fallbackPhone: '',
    publisher: { name: '', email: '', structure: '', siren: '', address: '',
                 host: { name: 'Vercel Inc.', address: '440 N Barranca Ave #4133, Covina, CA 91723, États-Unis' },
                 recipientLabel: 'un conseiller immobilier partenaire exerçant dans le secteur d\'Arras',
                 retention: '3 ans après le dernier contact' }
  }
  ```

- [ ] **Step 1:** Download DVF geolocated CSVs for the 4 latest years for INSEE codes 62041 Arras, 62004 Achicourt, 62012 Agny, 62037 Anzin-Saint-Aubin, 62099 Beaurains, 62263 Dainville, 62744 Sainte-Catherine, 62753 Saint-Laurent-Blangy, 62764 Saint-Nicolas, 62817 Tilloy-lès-Mofflaines, 62869 Wailly from `https://files.data.gouv.fr/geo-dvf/latest/csv/{year}/communes/62/{code}.csv` into a scratch dir (not committed). Verify each file's `nom_commune` matches the expected name.
- [ ] **Step 2:** Write `scripts/dvf-prix.py <csv_dir>` (stdlib only). Algorithm (the spec pins it):
  - keep rows with `nature_mutation == "Vente"`, `type_local in {Maison, Appartement}`;
  - group by `id_mutation`; keep mutations having exactly one Maison or one Appartement row (dependencies allowed) and no other dwelling; `surface_reelle_bati >= 15`; `valeur_fonciere > 0`;
  - price/m² = valeur_fonciere / surface_reelle_bati; restrict to the last 36 months available;
  - per commune × type: drop values outside 5th–95th percentile, take median; if fewer than 15 sales, use the zone median for that type;
  - `_defaut` = median of all kept sales per type;
  - print a JSON block `{prices, counts, period}` rounded to 10 €.
- [ ] **Step 3:** Run it; paste the output into `site/config.js` with the comment `// Source DVF — à valider par l'exploitant avant mise en ligne`. Commune ids are slugs (`saint-laurent-blangy`).
- [ ] **Step 4:** Create `package.json` `{ "type": "module", "scripts": { "test": "node --test tests/unit", "test:e2e": "node --test tests/e2e", "check": "sh scripts/check-brand.sh" } }`.
- [ ] **Step 5: Write `tests/unit/config.test.js`:** every commune id has a `prices` entry with both types in [800, 6000]; `communes[0].id === 'arras'`; `_defaut` present; `margin === 0.08`.
- [ ] **Step 6:** `npm test` → PASS.
- [ ] **Step 7:** Commit `feat: DVF price script and site config`.

### Task 2: Estimate calculation

**Files:** Create `site/js/estimate.js`, `tests/unit/estimate.test.js`

**Interfaces:**
- Consumes: CONFIG shape (Task 1).
- Produces: `computeEstimate(answers, config) -> { low: number, high: number } | null` where `answers = { type: 'maison'|'appartement', commune: string /* id or 'autre' */, surface: number, etat: 'a_renover'|'bon_etat'|'refait_neuf', exterieur: boolean, parking: boolean }`.

- [ ] **Step 1: Failing tests** (use a fixture config, not the real one):
  - maison, commune `x` at 2000 €/m², 100 m², bon_etat, no extras → `{ low: 184000, high: 216000 }`.
  - same + exterieur → centre 210 000 → `{ low: 193000, high: 227000 }`.
  - unknown commune id / `'autre'` → uses `_defaut`.
  - 25 m² applies 1.05, 200 m² applies 0.95.
  - `parking: true` with `type: 'maison'` is ignored (parking only counts for appartement).
  - surface `0`, `NaN`, negative → `null`; centre above `bounds.max` → `null`.
- [ ] **Step 2:** `npm test` → FAIL (module missing).
- [ ] **Step 3:** Implement per spec formula; rounding `Math.floor(c*(1-m)/1000)*1000`, `Math.ceil(c*(1+m)/1000)*1000`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: price range estimation`.

### Task 3: Validation helpers

**Files:** Create `site/js/validate.js`, `tests/unit/validate.test.js`

**Interfaces:**
- Produces: `normalizePhone(str) -> string|null` (E.164 `+33XXXXXXXXX` or null), `maskPhone(e164) -> '06 •• •• •• 78'`, `isValidEmail(str) -> boolean`, `parseSurface(str) -> number|null` (accepts `95,5`, `95.5`, ` 95 `; returns null outside 10–1000).

- [ ] **Step 1: Failing tests:** Review Focus #1 inputs → `'+33612345678'`; `'03 21 00 00 00'` → `'+33321000000'`; `'12345'`, `'0012345678'`, `''` → null. `maskPhone('+33612345678') === '06 •• •• •• 78'`. Emails `a@b.fr` true, `a@b`, `a b@c.fr` false. `parseSurface('95,5') === 95.5`, `'0'`/`'5000'`/`'abc'` → null.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: form validation helpers`.

### Task 4: Page, styles and wizard

**Files:** Create `site/index.html`, `site/css/style.css`, `site/fonts/` (Inter 400/600/700 latin woff2 from the `@fontsource/inter` npm package, licence file included), `site/js/wizard.js`, `site/js/main.js`, `tests/unit/wizard.test.js`

**Interfaces:**
- Consumes: CONFIG, `parseSurface`.
- Produces: `createWizard({ storage, totalSteps: 6 }) -> { state, goTo(n), next(), back(), set(key, value), canAdvance(step) -> boolean, reset() }`; state persisted under sessionStorage key `estim.v1` as `{ step, answers, submittedAt|null, result|null }`.
- Answer values: `type` maison|appartement; `commune` id or `autre` (+ `communeLibre` text); `surface` number; `pieces` 1–6 (6 = « 6 et + »); `etat` a_renover|bon_etat|refait_neuf; `exterieur`, `parking` booleans; `projet` vendre_3_mois|vendre_annee|curiosite.
- DOM contract: each step is `<section data-step="1..6">`; result is `<section data-step="result">`; main.js toggles `hidden`.

- [ ] **Step 1: Failing tests (`wizard.test.js`, fake storage object):** `next()` blocked when `canAdvance` false (step 1 without type; step 3 with surface null); state restored from storage on creation; `back()` from 1 stays 1; `reset()` clears storage.
- [ ] **Step 2:** FAIL. **Step 3:** implement `wizard.js`. **Step 4:** PASS.
- [ ] **Step 5:** Build `index.html` + `style.css` matching mockup A (https://claude.ai/artifact/MziyJWHuqaYzeX2eJwMm6G, artboard A): header (brand from config, "Service local"), badge « Gratuit · 2 minutes · Sans engagement », h1 « Combien vaut votre bien à Arras ? », form card with progress « Étape n sur 6 » + bar, 3 reassurance rows (« Résultat immédiat… », « Rappel sous 24 h par un conseiller qui connaît le secteur », « Vos données restent privées, jamais revendues »), footer links (Mentions légales, Confidentialité, Gérer les cookies). Steps content per spec §5.1; step 1 tiles auto-advance; step 4 shows parking only for appartement; Retour on 2–6. Desktop ≥ 960 px: two-column hero, form max 480 px. `prefers-reduced-motion` respected. `<meta name="viewport">`, OG tags (title/description from config), favicon SVG.
- [ ] **Step 6:** `main.js` wires config text (brand, callbackDelay), communes list (Arras first + « Autre commune » with free-text input), wizard, inline error messages.
- [ ] **Step 7:** Serve `npx serve site` (or `python3 -m http.server -d site`), open at 390×844 with Playwright, screenshot, compare against mockup A; fix visible gaps.
- [ ] **Step 8:** Commit `feat: landing page and 6-step wizard`.

### Task 5: Lead submission and result

**Files:** Create `site/js/submit.js`, `tests/unit/submit.test.js`; Modify `site/js/main.js`, `site/index.html` (step 6 + result section)

**Interfaces:**
- Consumes: `computeEstimate`, `normalizePhone`, `maskPhone`, `isValidEmail`, wizard state.
- Produces: `buildLead(answers, contact, estimate, meta) -> object` with exact keys `date, prenom, telephone, email, type, commune, surface, pieces, etat, exterieur, parking, projet, estimation_basse, estimation_haute, utm_source, utm_campaign, utm_content, fbclid, token, hp, elapsed_ms`; `sendLead(lead, { endpoint, fetchImpl = fetch }) -> Promise<boolean>` (POST `mode:'no-cors'`, `Content-Type: text/plain;charset=utf-8`, body JSON; one retry after 1.5 s; resolves false after second failure; empty endpoint → resolves false without calling fetch, `console.warn`).

- [ ] **Step 1: Failing tests:** `buildLead` copies UTM params from a given URLSearchParams, `estimation_basse/haute` empty strings when estimate null, `telephone` is E.164. `sendLead` with a fetch stub that rejects once then resolves → true and 2 calls; rejects twice → false; empty endpoint → false, 0 calls.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5:** Step 6 UI: prénom, téléphone (`inputmode="tel"`), e-mail, consent checkbox (exact label), hidden honeypot `<input name="website" tabindex="-1" autocomplete="off">` off-screen, button « Voir mon estimation » disabled while sending (Review Focus #3). `elapsed_ms` = time since first step shown. UTM/fbclid captured from `location.search` at load and kept in sessionStorage.
- [ ] **Step 6:** Result section: « Votre bien est estimé entre X € et Y € » (fr-FR formatting), disclaimer text from spec §5.1, « Un conseiller vous rappelle sous {callbackDelay} au {maskPhone} », link « Une erreur dans votre numéro ? Recommencez. » (calls `reset()`). Null estimate → personalised-estimate message from spec §5.2. If `sendLead` false → add « Si vous n'êtes pas rappelé, contactez-nous au {fallbackPhone} » (or e-mail `publisher.email` if no phone). Store `submittedAt` + result so refresh shows result without re-sending (Review Focus #4).
- [ ] **Step 7:** Commit `feat: lead submission and result screen`.

### Task 6: Consent banner and Meta Pixel

**Files:** Create `site/js/consent.js`, `tests/unit/consent.test.js`; Modify `site/index.html`, `site/js/main.js`

**Interfaces:**
- Produces: `getConsent(storage) -> 'granted'|'denied'|null` (localStorage key `consent.v1` = `{ value, at }`, expires after 182 days), `setConsent(storage, value)`, `initConsent({ pixelId, storage, doc })` (shows banner if null, loads Pixel + `PageView` if granted), `trackLead(category)` (calls `fbq('track','Lead',{content_category})` only if `window.fbq` exists).

- [ ] **Step 1: Failing tests:** expired consent → null; `setConsent` then `getConsent` → value; `trackLead` with no `fbq` doesn't throw.
- [ ] **Step 2:** FAIL. **Step 3:** implement; banner text: « Nous utilisons un cookie de mesure publicitaire (Meta) uniquement si vous l'acceptez. » + buttons « Accepter » / « Refuser » same size and style weight; footer « Gérer les cookies » reopens it. Pixel snippet injected only on grant and only if `pixelId`. **Step 4:** PASS.
- [ ] **Step 5:** `main.js` calls `trackLead(answers.type)` after `sendLead` resolves true.
- [ ] **Step 6:** Commit `feat: consent banner and Meta Pixel`.

### Task 7: Legal pages

**Files:** Create `site/mentions-legales.html`, `site/confidentialite.html`, `site/js/legal.js`

**Interfaces:**
- Consumes: `CONFIG.publisher`, `CONFIG.brand`.
- Produces: elements with `data-field="publisher.name"` etc. filled by `legal.js`; empty optional fields (`structure`, `siren`, `address`) hide their whole line (`data-optional`).

- [ ] **Step 1:** Mentions légales: éditeur (nom, structure/SIREN/adresse if set, e-mail), directeur de la publication (= nom), hébergeur, propriété intellectuelle, contact.
- [ ] **Step 2:** Confidentialité: responsable du traitement (publisher), données collectées (list of lead fields), finalité (être recontacté au sujet de l'estimation), base légale (consentement), destinataire (`recipientLabel`), durée (`retention`), hébergement des données (Google Sheets / Google LLC, cookies Meta si accepté), droits RGPD + e-mail + droit de réclamation CNIL (cnil.fr), cookies section.
- [ ] **Step 3:** Open both pages with Playwright; assert no element still has empty `data-field` text when config filled with test values; screenshot.
- [ ] **Step 4:** Commit `feat: legal notice and privacy pages`.

### Task 8: Google Apps Script receiver

**Files:** Create `apps-script/Code.gs`, `apps-script/GUIDE.md`

**Interfaces:**
- Consumes: lead JSON from Task 5 (exact keys).
- Produces: `doPost(e)`; script properties `TOKEN`, `RECIPIENTS` (comma-separated), sheet named `Leads` with header row = lead keys minus `token, hp, elapsed_ms`, plus `statut` last.

- [ ] **Step 1:** Implement `doPost`: parse `e.postData.contents`; silently return `ok` without writing if `hp` non-empty, `elapsed_ms < 4000`, or token mismatch; `LockService` around `appendRow`; create sheet + header if missing; `MailApp.sendEmail` to RECIPIENTS, subject `Nouveau lead — {commune} — {projet}`, prefix `🔥 ` only when projet is `vendre_3_mois`; body lists fields + tel: link.
- [ ] **Step 2:** Add pure helper `formatLeadRow(lead) -> any[]` and `shouldReject(lead, token) -> boolean` at top of `Code.gs` with no Apps Script globals; test them from `tests/unit/apps-script.test.js` by reading the file and evaluating those two functions in a `vm` context. Cases: honeypot, 3999 ms, wrong token → reject; valid → row order matches header.
- [ ] **Step 3:** `GUIDE.md` (French, non-technical): create Sheet → Extensions › Apps Script → paste → set properties → Deploy as web app (execute as me, access "Anyone") → copy URL into `config.js` `lead.endpoint` → test.
- [ ] **Step 4:** `npm test` → PASS. Commit `feat: Apps Script lead receiver`.

### Task 9: End-to-end, brand check, deployment docs

**Files:** Create `tests/e2e/flow.test.js`, `scripts/check-brand.sh`, `vercel.json`, `README.md`

- [ ] **Step 1: `check-brand.sh`:** `grep -riIl 'foncia' site apps-script scripts README.md` (excluding itself) → exit 1 if any match. Run `npm run check` → PASS.
- [ ] **Step 2: E2E (`node --test` + `require('playwright')` via `createRequire`)**: static server on a random port serving `site/` with a test `config.js` override (endpoint `https://example.test/lead`, pixelId `123`); iPhone 13 emulation; route-intercept the endpoint and count requests. Tests:
  - full path maison / Arras / 95 m² / bon état / jardin / 3 mois / contact → result shows "€", exactly 1 lead request with `type:'maison'` (double-click on submit → still 1).
  - no request to `connect.facebook.net` before consent; after « Accepter » + submit, a request to `connect.facebook.net` occurs.
  - reload on step 4 → still step 4 with answers; reload on result → result shown, no new lead request.
  - endpoint aborted → result still shown + fallback contact message.
- [ ] **Step 3:** `npm run test:e2e` → PASS.
- [ ] **Step 4:** `vercel.json`: `{ "outputDirectory": "site", "headers": [cache 1 year for /fonts/* and /css/*, security headers X-Content-Type-Options, Referrer-Policy strict-origin-when-cross-origin] }`.
- [ ] **Step 5:** `README.md` (French): what the site does, how to edit `config.js`, Apps Script (link GUIDE.md), Vercel deploy, Meta Pixel ID, update prices (`python3 scripts/dvf-prix.py`), **checklist de lancement**: prix validés, mentions légales remplies, test d'un lead réel reçu par e-mail et dans le Sheet, Pixel testé (Meta Events Manager), page testée sur un vrai téléphone, rappel : pas de rémunération liée aux leads sans carte professionnelle.
- [ ] **Step 6:** Check total weight of `site/` excluding fonts < 150 KB (`du -cb` on non-font files).
- [ ] **Step 7:** Commit `chore: e2e tests, brand check, deployment docs`; push.
