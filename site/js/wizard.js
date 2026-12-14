// État du formulaire en étapes, persisté dans sessionStorage.

export const STORAGE_KEY = 'estim.v3'; // v3 : rue (v2 : mitoyenneté, terrain, annexe, DPE)

const fresh = () => ({ step: 1, answers: {}, startedAt: null, submittedAt: null, result: null });

const RULES = {
  1: (a) => Boolean(a.type),
  // Rue choisie dans la liste (coordonnées connues), ou « je ne trouve pas ma rue » + commune.
  2: (a) => (a.sansRue
    ? Boolean(a.commune) && (a.commune !== 'autre' || Boolean(a.communeLibre?.trim()))
    : Boolean(a.rue) && Number.isFinite(a.lat) && Number.isFinite(a.lon) && Boolean(a.commune)),
  3: (a) => typeof a.surface === 'number' && Boolean(a.pieces) && (a.type === 'maison'
    ? Boolean(a.mitoyennete) && Boolean(a.terrain)
    : typeof a.exterieur === 'boolean' && Boolean(a.annexe)),
  4: (a) => Boolean(a.etat),
  5: (a) => Boolean(a.projet),
  6: () => true,
};

export function createWizard({ storage, totalSteps = 6 }) {
  let state = fresh();
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY));
    if (saved && typeof saved.step !== 'undefined' && saved.answers) state = { ...fresh(), ...saved };
  } catch {
    /* stockage absent ou corrompu : on repart de zéro */
  }

  const save = () => {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* navigation privée */ }
  };

  const wizard = {
    get state() { return state; },
    canAdvance: (step) => (RULES[step] ? RULES[step](state.answers) : false),
    set(key, value) {
      state.answers[key] = value;
      if (!state.startedAt) state.startedAt = Date.now();
      save();
    },
    goTo(n) {
      state.step = n;
      save();
    },
    next() {
      if (typeof state.step !== 'number' || state.step >= totalSteps) return false;
      if (!wizard.canAdvance(state.step)) return false;
      wizard.goTo(state.step + 1);
      return true;
    },
    back() {
      if (typeof state.step === 'number' && state.step > 1) wizard.goTo(state.step - 1);
    },
    complete(result) {
      state.step = 'result';
      state.submittedAt = Date.now();
      state.result = result;
      save();
    },
    reset() {
      state = fresh();
      try { storage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    },
  };
  return wizard;
}
