// Envoi d'e-mails par l'API Brevo (offre gratuite : 300 e-mails/jour).
// Par défaut rien ne part : chaque message est rangé dans la boîte d'envoi de
// l'état pour relecture. L'envoi réel exige AGENTS_ENVOI=reel et BREVO_API_KEY.

const BREVO = 'https://api.brevo.com/v3/smtp/email';
export const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

/**
 * @param {{etat: object, expediteur: {nom: string, email: string}, reel: boolean, cle?: string, fetch?: Function, maintenant?: () => Date}} o
 */
export function creerMessagerie({ etat, expediteur, reel, cle = process.env.BREVO_API_KEY, fetch = globalThis.fetch, maintenant = () => new Date() }) {
  if (reel && !cle) throw new Error('Envoi réel demandé mais BREVO_API_KEY absente');
  if (reel && !EMAIL.test(expediteur.email ?? '')) throw new Error('Envoi réel demandé mais expéditeur absent (AGENTS_EXPEDITEUR_EMAIL)');
  let envoyes = 0;
  return {
    reel,
    get envoyes() { return envoyes; },
    /**
     * @param {{a: string, nom?: string, sujet: string, texte: string, pieceJointe?: {nom: string, contenu: Buffer}, opposition?: boolean, interne?: boolean}} m
     * `interne` : message pour vous (rapport, alerte) — pas de contrôle d'opposition.
     */
    async envoyer(m) {
      const a = m.a.trim().toLowerCase();
      if (!EMAIL.test(a)) throw new Error(`Adresse invalide : ${m.a}`);
      if (!m.interne && etat.suppression.includes(a)) return { envoye: false, raison: 'opposition' };
      const date = maintenant().toISOString();
      if (!reel) {
        etat.boiteEnvoi.push({ date, a, sujet: m.sujet, texte: m.texte, pieceJointe: m.pieceJointe?.nom ?? null });
        envoyes += 1;
        return { envoye: true, simule: true };
      }
      const corps = {
        sender: { name: expediteur.nom || expediteur.email, email: expediteur.email },
        to: [{ email: a, ...(m.nom ? { name: m.nom } : {}) }],
        replyTo: { email: expediteur.email },
        subject: m.sujet,
        textContent: m.texte,
      };
      if (m.opposition !== false && !m.interne) corps.headers = { 'List-Unsubscribe': `<mailto:${expediteur.email}?subject=STOP>` };
      if (m.pieceJointe) corps.attachment = [{ name: m.pieceJointe.nom, content: m.pieceJointe.contenu.toString('base64') }];
      const r = await fetch(BREVO, {
        method: 'POST',
        headers: { 'api-key': cle, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(corps),
      });
      if (!r.ok) throw new Error(`Brevo ${r.status} : ${(await r.text()).slice(0, 300)}`);
      envoyes += 1;
      return { envoye: true, simule: false, id: (await r.json()).messageId };
    },
  };
}
