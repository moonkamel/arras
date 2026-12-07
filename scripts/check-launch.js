// Vérifie que site/config.js est prêt pour la mise en ligne.
// Usage : npm run check:launch
import { pathToFileURL } from 'node:url';

export function launchProblems(config) {
  const problems = [];
  if (!config.publisher?.name?.trim()) problems.push('publisher.name est vide (mentions légales)');
  if (!config.publisher?.email?.trim()) problems.push('publisher.email est vide (mentions légales et droits RGPD)');
  if (!config.lead?.endpoint?.trim()) problems.push('lead.endpoint est vide (les leads ne seraient pas reçus)');
  if (!config.lead?.token?.trim()) problems.push('lead.token est vide (filtre anti-spam inactif)');
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: CONFIG } = await import('../site/config.js');
  const problems = launchProblems(CONFIG);
  if (problems.length) {
    console.log('Pas prêt pour la mise en ligne :');
    for (const p of problems) console.log(`- ${p}`);
    process.exit(1);
  }
  console.log('OK : configuration prête pour la mise en ligne.');
}
