// Guides publiés avec les pages de prix. Les chiffres viennent de la
// configuration (pondérations DVF) ou des données DVF (villes/<id>/data/seo-tendance.json) :
// rien n'est saisi à la main ici, sauf les chiffres nationaux cités avec leur source.

import { formatPpm, num } from './build.js';
import { aVille, deVille, villePaths } from './ville.js';

const NBSP = ' ';
const pct = (x) => `${Math.round(Math.abs(x) * 100)}${NBSP}%`;

const cta = (text) => `    <div class="cta">
      <p><strong>${text}</strong> Fourchette immédiate, puis rappel d'un conseiller du secteur si vous le souhaitez.</p>
      <a class="btn-primary" href="/">Estimer mon bien gratuitement</a>
    </div>`;

function mitoyennete({ config }) {
  const v = config.ville;
  const loc = v.local ?? {};
  const k = config.coefficients;
  const t = k.maison.terrain;
  const m = k.maison.mitoyennete;
  return {
    path: 'maison-mitoyenne-prix.html',
    h1: `Maison mitoyenne ${aVille(v)} : quel impact sur le prix ?`,
    title: `Maison mitoyenne : quelle décote sur le prix ${aVille(v)} ? | ${config.brand.name}`,
    description: `Mitoyenne d'un côté, des deux côtés ou individuelle : ce que la mitoyenneté et la taille du terrain changent au prix d'une maison ${aVille(v)}, chiffres DVF à l'appui.`,
    body: `    <p class="lead">Une maison mitoyenne se vend en général moins cher qu'une maison individuelle de même surface. ${loc.mitoyennete ?? 'L\'écart se lit surtout dans la taille du terrain.'}</p>
    <h2>Mitoyenne d'un côté, des deux côtés ou individuelle</h2>
    <p>Une maison mitoyenne partage un ou deux murs avec ses voisines. Mitoyenne d'un côté (maison « jumelée »), elle garde trois façades et souvent un accès latéral au jardin. Mitoyenne des deux côtés${loc.mitoyenneteDeuxCotes ? `, ${loc.mitoyenneteDeuxCotes}` : ''}, elle n'a que deux façades&nbsp;: moins de lumière traversante, pas d'accès direct au jardin depuis la rue, et parfois plus de bruit de voisinage. En contrepartie, elle perd moins de chaleur, ce qui améliore souvent son étiquette énergie.</p>
    <h2>Quelle décote&nbsp;?</h2>
    <p>Les références publiées par la presse immobilière situent la décote d'une maison mitoyenne d'un côté entre 5 et 10${NBSP}% et celle d'une maison mitoyenne des deux côtés entre 10 et 15${NBSP}%, par rapport à une maison individuelle comparable (sources&nbsp;: <a href="https://www.pap.fr/acheteur/offre-achat/les-avantages-et-inconvenients-dune-maison-mitoyenne/a24000" rel="noopener">PAP</a>, <a href="https://blog.qoridor.fr/article/maison-mitoyenne" rel="noopener">Qoridor</a>). Ces pourcentages sont des ordres de grandeur nationaux, pas des mesures locales.</p>
    <p>La base publique des ventes (DVF) ne dit pas si une maison est mitoyenne. Elle donne en revanche la surface du terrain vendu avec la maison, très liée à la mitoyenneté. À quartier et surface habitable comparables, les ventes ${deVille(v)} et des communes voisines donnent&nbsp;:</p>
    <div class="table-wrap">
      <table>
        <caption>Effet du terrain sur le prix au m² d'une maison, à quartier égal</caption>
        <thead><tr><th scope="col">Terrain</th><th scope="col">Écart à la moyenne</th></tr></thead>
        <tbody>
        <tr><th scope="row">Moins de 150 m²</th><td>−${pct(1 - t.moins_150)}</td></tr>
        <tr><th scope="row">150 à 400 m²</th><td>−${pct(1 - t['150_400'])}</td></tr>
        <tr><th scope="row">400 à 800 m²</th><td>+${pct(t['400_800'] - 1)}</td></tr>
        <tr><th scope="row">800 à 1 500 m²</th><td>+${pct(t['800_1500'] - 1)}</td></tr>
        <tr><th scope="row">Plus de 1 500 m²</th><td>+${pct(t.plus_1500 - 1)}</td></tr>
        </tbody>
      </table>
    </div>
    <p>Une maison de ville mitoyenne avec une petite cour se situe donc nettement sous une maison individuelle sur un grand terrain, même dans le même quartier.</p>
    ${cta('Maison mitoyenne ou individuelle : estimez la vôtre en 2 minutes.')}
    <h2>Comment notre estimation en tient compte</h2>
    <p>L'estimateur demande à la fois la mitoyenneté et la surface du terrain. Comme le terrain capte déjà une bonne partie de l'effet, la mitoyenneté ajoute un écart volontairement modéré&nbsp;: +${pct(m.individuelle - 1)} pour une maison individuelle, −${pct(1 - m.deux_cotes)} pour une maison mitoyenne des deux côtés, par rapport à une maison mitoyenne d'un côté. Combinés, les deux critères reproduisent l'écart observé entre une maison de ville et une maison individuelle avec jardin.</p>
    <h2>Valoriser une maison mitoyenne</h2>
    <ul>
      <li>Mettre en avant les atouts propres à la mitoyenneté&nbsp;: chauffage moins coûteux, entretien de façade réduit, emplacement souvent central.</li>
      <li>Faire réaliser le DPE avant la mise en vente&nbsp;: une bonne étiquette compense une partie de la décote.</li>
      <li>Soigner l'isolation phonique des murs mitoyens si des travaux sont prévus.</li>
      <li>Vérifier les servitudes (passage, vues) et l'état des murs mitoyens, souvent examinés par les acheteurs.</li>
    </ul>`,
  };
}

function deroulement({ config }) {
  const v = config.ville;
  return {
    path: 'estimation-immobiliere-deroulement.html',
    h1: 'Comment se passe une estimation immobilière ?',
    title: `Estimation immobilière : comment ça se passe, combien ça coûte | ${config.brand.name}`,
    description: 'Estimation en ligne, avis de valeur, expertise : les étapes d\'une estimation immobilière ' + aVille(v) + ', ce qui est examiné, ce que cela coûte et comment vérifier les prix de votre rue.',
    body: `    <p class="lead">Une estimation sérieuse se fait en deux temps&nbsp;: une fourchette de départ fondée sur les ventes du secteur, puis une visite qui ajuste le prix aux particularités du bien.</p>
    <h2>1. La fourchette en ligne</h2>
    <p>Notre estimateur part du prix médian au m² des ventes réelles de votre commune (base DVF), puis l'ajuste selon la surface, le terrain, la mitoyenneté, la présence d'une cave ou d'un parking, l'état et l'étiquette énergie. Il affiche une fourchette de ±${Math.round(config.margin * 100)}${NBSP}% autour de ce prix. C'est un point de départ fiable sur le niveau de prix, pas une valeur au mètre près&nbsp;: la rue exacte, les finitions, la vue ou les travaux récents ne se voient pas dans un formulaire. <a href="/${villePaths(v).commune}">Voir les prix par commune</a>.</p>
    <h2>2. La visite</h2>
    <p>Lors de la visite, le professionnel examine notamment&nbsp;:</p>
    <ul>
      <li>l'emplacement précis&nbsp;: rue, exposition, nuisances, commerces et écoles à proximité&nbsp;;</li>
      <li>l'état général&nbsp;: toiture, menuiseries, chauffage, électricité, humidité&nbsp;;</li>
      <li>les diagnostics, en particulier le DPE, et les travaux à prévoir&nbsp;;</li>
      <li>la distribution des pièces, la luminosité, les extérieurs et le stationnement&nbsp;;</li>
      <li>les ventes récentes de biens comparables dans le quartier.</li>
    </ul>
    <p>Il remet ensuite un avis de valeur, souvent accompagné d'une stratégie de prix de mise en vente.</p>
    ${cta('Commencez par la fourchette : 2 minutes, gratuit.')}
    <h2>Combien coûte une estimation&nbsp;?</h2>
    <p>L'avis de valeur d'un conseiller immobilier est le plus souvent gratuit et sans engagement. Une expertise en valeur vénale, réalisée par un expert immobilier ou un notaire et utilisée notamment pour une succession, un divorce ou un litige, est en revanche payante&nbsp;; son prix dépend du bien et du professionnel.</p>
    <h2>Comment connaître le prix de vente des maisons de ma rue&nbsp;?</h2>
    <p>Les ventes passées sont publiques. Le site officiel <a href="https://app.dvf.etalab.gouv.fr/" rel="noopener">DVF</a> permet de consulter, sur une carte, le prix et la date des ventes des dernières années, parcelle par parcelle. Les propriétaires peuvent aussi utiliser le service «&nbsp;Rechercher des transactions immobilières&nbsp;» de leur espace particulier sur impots.gouv.fr.</p>
    <h2>Pourquoi les estimations diffèrent d'un site à l'autre</h2>
    <p>Les estimateurs en ligne n'utilisent ni les mêmes données (ventes réelles ou prix d'annonces, souvent plus élevés), ni les mêmes périodes, ni les mêmes critères. Nos prix sont des médianes de ventes réellement signées, sur les trois dernières années publiées, ce qui donne des chiffres parfois plus bas que les prix affichés en vitrine.</p>`,
  };
}

// Variation entre deux médianes, en mots. Sous 3 % : « stabilité ».
function evol(a, b) {
  const x = b / a - 1;
  if (Math.abs(x) < 0.03) return `stabilité (${x >= 0 ? '+' : '−'}${pct(x)})`;
  return `${x > 0 ? 'hausse' : 'baisse'} de ${pct(x)}`;
}

function tendanceTable(rows, caption) {
  const body = rows.map((r) => `        <tr><th scope="row">${r.year}</th><td>${formatPpm(r.median_ppm)}</td><td>${num(r.n)}</td></tr>`).join('\n');
  return `    <div class="table-wrap">
      <table>
        <caption>${caption}</caption>
        <thead><tr><th scope="col">Année</th><th scope="col">Prix médian au m²</th><th scope="col">Ventes</th></tr></thead>
        <tbody>
${body}
        </tbody>
      </table>
    </div>`;
}

function resume(rows, label) {
  const first = rows[0];
  const last = rows.at(-1);
  const peak = rows.reduce((a, b) => (b.median_ppm > a.median_ppm ? b : a));
  const vol = rows.reduce((a, b) => (b.n > a.n ? b : a));
  const parts = [`${label}&nbsp;: ${evol(first.median_ppm, last.median_ppm)} entre ${first.year} et ${last.year} (${formatPpm(first.median_ppm)} → ${formatPpm(last.median_ppm)})`];
  if (peak.year !== last.year && peak.year !== first.year) {
    parts.push(`avec un plus haut en ${peak.year} (${formatPpm(peak.median_ppm)}), puis ${evol(peak.median_ppm, last.median_ppm)} depuis`);
  }
  const volTxt = vol.year === last.year
    ? `Le nombre de ventes est au plus haut de la période en ${last.year} (${num(last.n)})`
    : `Le nombre de ventes est passé de ${num(vol.n)} en ${vol.year} à ${num(last.n)} en ${last.year}`;
  return `<li>${parts.join(', ')}. ${volTxt}.</li>`;
}

function tendanceArticle({ config, tendance, quartiers }) {
  const v = config.ville;
  const P = villePaths(v);
  const { ville, secteur } = tendance;
  const [y0, y1] = tendance.years;
  return {
    path: P.evolution,
    h1: `Prix immobilier ${aVille(v)} : vont-ils remonter en 2027 ?`,
    title: `Prix immobilier ${aVille(v)} : évolution ${y0}-${y1} et perspectives 2027 | ${config.brand.name}`,
    description: `Évolution réelle du prix au m² des maisons et appartements ${aVille(v)} de ${y0} à ${y1}, année par année, d'après les ventes enregistrées (DVF). Ce que l'on sait, et ce que personne ne peut prédire pour 2027.`,
    body: `    <p class="lead">Avant de se demander où vont les prix, il faut savoir d'où ils viennent. Voici l'évolution du prix au m² ${aVille(v)}, année par année, calculée sur les ventes réellement signées de ${y0} à ${y1}.</p>
    <h2>Ce que disent les ventes</h2>
    <ul>
      ${resume(ville.maison, 'Maisons')}
      ${resume(ville.appartement, 'Appartements')}
    </ul>
${tendanceTable(ville.maison, `Maisons ${aVille(v)} : prix médian au m² par année`)}
${tendanceTable(ville.appartement, `Appartements ${aVille(v)} : prix médian au m² par année`)}
    <p>Sur l'ensemble du secteur (${v.label} et les communes voisines suivies par ce site), la tendance est proche&nbsp;:</p>
    <ul>
      ${resume(secteur.maison, 'Maisons du secteur')}
      ${resume(secteur.appartement, 'Appartements du secteur')}
    </ul>
    ${cta('Où se situe votre bien aujourd\'hui ? Estimez-le en 2 minutes.')}
    <h2>Et en 2027&nbsp;?</h2>
    <p>Personne ne peut prédire les prix de 2027, et nous ne le ferons pas. Les médianes ci-dessus décrivent le passé&nbsp;; elles ne garantissent rien pour la suite. Quelques indicateurs méritent en revanche d'être suivis&nbsp;:</p>
    <ul>
      <li><strong>Le nombre de ventes</strong>&nbsp;: un marché où les volumes remontent est en général un marché où vendeurs et acheteurs se retrouvent plus facilement sur un prix.</li>
      <li><strong>Les taux de crédit</strong>&nbsp;: ils déterminent la capacité d'emprunt des acheteurs, donc le prix qu'ils peuvent payer.</li>
      <li><strong>L'étiquette énergie</strong>&nbsp;: l'écart de prix entre logements économes et passoires thermiques s'est creusé ces dernières années (voir <a href="/${P.dpe}">la décote d'une maison classée F ou G</a>).</li>
    </ul>
    <p>Pour un vendeur, attendre une hypothétique remontée a un coût&nbsp;: charges, taxe foncière, éventuel double loyer ou prêt relais. La bonne question est souvent moins «&nbsp;quand vendre&nbsp;?&nbsp;» que «&nbsp;à quel prix mon bien se vend-il aujourd'hui&nbsp;?&nbsp;».</p>
    <h2>Lire ces chiffres avec prudence</h2>
    <p>Une médiane annuelle dépend aussi des biens vendus cette année-là&nbsp;: si davantage de petites surfaces ou de biens rénovés se vendent, la médiane monte sans que chaque bien ait pris de la valeur. Les écarts de quelques pourcents d'une année sur l'autre sont donc à prendre comme des ordres de grandeur.</p>
    <h2>Méthode</h2>
    <p>Base DVF (Demandes de valeurs foncières), publiée par l'administration fiscale sous Licence Ouverte, années civiles ${y0} à ${y1} (dernière vente enregistrée&nbsp;: ${tendance.last_sale.split('-').reverse().join('/')}). Seules les ventes d'une maison ou d'un appartement seul sont retenues&nbsp;; les 5${NBSP}% de prix au m² les plus bas et les plus hauts de chaque année sont écartés. Voir aussi <a href="/${P.commune}">les prix actuels par commune</a>${quartiers ? ` et <a href="/${P.rues}">par quartier et par rue</a>` : ''}.</p>`,
  };
}

function dpe({ config }) {
  const v = config.ville;
  const P = villePaths(v);
  const d = config.coefficients.dpe;
  const dec = (x) => `−${Math.round((1 - x) * 100)}${NBSP}%`;
  return {
    path: P.dpe,
    h1: `Vendre une maison classée F ou G ${aVille(v)} : quelle décote ?`,
    title: `Maison classée F ou G : quelle décote à la vente ? | ${config.brand.name}`,
    description: 'Passoire thermique : de combien une étiquette F ou G fait baisser le prix d\'une maison, audit énergétique obligatoire, calendrier locatif, et faut-il faire des travaux avant de vendre ' + aVille(v) + ' ?',
    body: `    <p class="lead">Une maison classée F ou G se vend moins cher qu'une maison comparable classée D. L'écart s'est creusé depuis que la location des logements les plus énergivores est progressivement interdite.</p>
    <h2>Les chiffres des notaires</h2>
    <p>Selon l'étude des Notaires de France sur la «&nbsp;valeur verte&nbsp;» des logements vendus en 2024, à caractéristiques comparables et par rapport à une étiquette D&nbsp;:</p>
    <ul>
      <li>une maison classée <strong>F</strong> s'est vendue en moyenne <strong>18${NBSP}% moins cher</strong>, une maison classée <strong>G</strong> <strong>25${NBSP}% moins cher</strong>&nbsp;;</li>
      <li>en 2021, ces écarts étaient de 10${NBSP}% et 17${NBSP}%&nbsp;: la décote a nettement augmenté en trois ans&nbsp;;</li>
      <li>pour les appartements, l'écart est plus faible&nbsp;: jusqu'à 12${NBSP}% pour une étiquette G.</li>
    </ul>
    <p>Ce sont des moyennes nationales, ventilées par grande région dans l'étude (source&nbsp;: <a href="https://www.notaires.fr/fr/article/la-valeur-verte-des-logements-vendus-en-2024" rel="noopener">notaires.fr</a>). La base publique des ventes (DVF) n'indique pas l'étiquette énergie&nbsp;: il n'existe donc pas de mesure publique de cette décote propre ${aVille(v)}.</p>
    <h2>Comment notre estimation en tient compte</h2>
    <p>L'estimateur applique ${dec(d.maison.f)} à une maison classée F et ${dec(d.maison.g)} à une maison classée G (${dec(d.appartement.f)} et ${dec(d.appartement.g)} pour un appartement). C'est environ la moitié de l'écart des notaires&nbsp;: une passoire thermique est souvent aussi un bien à rénover, et l'état du bien, demandé séparément, capte déjà une partie de la décote.</p>
    ${cta('Maison classée F ou G : estimez-la en 2 minutes.')}
    <h2>Ce qui change pour un vendeur</h2>
    <ul>
      <li><strong>Le DPE est obligatoire</strong> dès l'annonce&nbsp;: l'étiquette doit y figurer.</li>
      <li><strong>Un audit énergétique</strong> doit être remis à l'acheteur pour la vente d'une maison (ou d'un immeuble en monopropriété) classée F ou G depuis avril 2023, et classée E depuis janvier 2025. Il présente des scénarios de travaux chiffrés&nbsp;: l'acheteur arrive donc en connaissant le coût de la rénovation.</li>
      <li><strong>Le calendrier de la loi Climat et résilience</strong> exclut progressivement de la location les logements les plus énergivores&nbsp;: G depuis 2025, F à partir de 2028, E à partir de 2034. Les acheteurs investisseurs intègrent ces travaux dans leur offre.</li>
    </ul>
    <p>Les règles évoluent&nbsp;: vérifiez la situation de votre bien auprès de votre diagnostiqueur ou de votre notaire au moment de la vente.</p>
    <h2>Travaux avant la vente, ou vente en l'état&nbsp;?</h2>
    <p>Il n'y a pas de réponse unique. Quelques repères&nbsp;:</p>
    <ul>
      <li>Les travaux qui font gagner une ou deux classes à coût limité (isolation des combles, remplacement d'une chaudière ancienne, régulation du chauffage) sont souvent les plus rentables. Un diagnostiqueur peut simuler l'étiquette après travaux.</li>
      <li>Une rénovation lourde juste avant de vendre se récupère rarement en totalité dans le prix, et retarde la mise en vente.</li>
      <li>Vendre en l'état, avec l'audit et des devis à l'appui, rassure l'acheteur&nbsp;: il négocie sur des montants connus plutôt que sur des craintes.</li>
    </ul>
    <p>Voir aussi <a href="/${P.vendre}">les étapes et délais d'une vente</a>.</p>`,
  };
}

function etapes({ config, quartiers }) {
  const v = config.ville;
  const P = villePaths(v);
  return {
    path: P.vendre,
    h1: `Vendre sa maison ${aVille(v)} : étapes et délais`,
    title: `Vendre sa maison : étapes, diagnostics et délais légaux | ${config.brand.name}`,
    description: 'De l\'estimation à l\'acte chez le notaire : les étapes d\'une vente immobilière, les diagnostics obligatoires, le délai de rétractation de 10 jours, le droit de préemption et le calendrier type.',
    body: `    <p class="lead">Entre la décision de vendre et la remise des clés, une vente passe par des étapes fixées par la loi. Les connaître permet d'anticiper les délais et d'éviter les mauvaises surprises.</p>
    <h2>1. Estimer le bien</h2>
    <p>Un prix juste dès la mise en vente est le premier facteur d'une vente rapide&nbsp;: un bien surévalué attire peu de visites et finit souvent par baisser son prix. Commencez par les ventes réelles du secteur (<a href="/${P.commune}">prix par commune</a>${quartiers ? `, <a href="/${P.rues}">par quartier et par rue</a>` : ''}), puis faites ajuster la valeur lors d'une visite. <a href="/estimation-immobiliere-deroulement.html">Comment se passe une estimation</a>.</p>
    <h2>2. Réunir les diagnostics</h2>
    <p>Le dossier de diagnostic technique doit être annexé à l'avant-contrat. Selon le bien, il comprend notamment&nbsp;:</p>
    <ul>
      <li>le diagnostic de performance énergétique (DPE), et l'audit énergétique pour une maison classée E, F ou G&nbsp;;</li>
      <li>le constat de risque d'exposition au plomb (logement construit avant 1949)&nbsp;;</li>
      <li>l'état d'amiante (permis de construire antérieur au 1er juillet 1997)&nbsp;;</li>
      <li>les états des installations d'électricité et de gaz (installations de plus de 15 ans)&nbsp;;</li>
      <li>l'état des risques et pollutions, et le contrôle de l'assainissement non collectif le cas échéant&nbsp;;</li>
      <li>pour un appartement, le mesurage loi Carrez et les documents de copropriété.</li>
    </ul>
    <h2>3. Mettre en vente et négocier</h2>
    <p>Annonce avec l'étiquette énergie, visites, offres. Une offre d'achat acceptée par écrit engage les deux parties à négocier sur cette base, mais la vente n'est formée qu'à la signature de l'avant-contrat.</p>
    ${cta('Avant de mettre en vente : estimez votre bien en 2 minutes.')}
    <h2>4. Signer l'avant-contrat</h2>
    <p>Compromis (promesse synallagmatique) ou promesse unilatérale de vente, signé chez le notaire ou sous seing privé. Il fixe le prix, les conditions suspensives (obtention du prêt notamment) et la date limite de signature de l'acte.</p>
    <ul>
      <li><strong>Délai de rétractation de 10${NBSP}jours</strong> pour l'acheteur non professionnel, à compter du lendemain de la notification de l'avant-contrat signé (article L.${NBSP}271-1 du Code de la construction et de l'habitation). Le vendeur, lui, est engagé dès la signature.</li>
      <li><strong>Condition suspensive de prêt</strong>&nbsp;: si l'acheteur finance par un crédit, la vente est subordonnée à son obtention&nbsp;; la loi impose une durée d'au moins un mois pour cette condition.</li>
      <li>Un dépôt de garantie est généralement versé par l'acheteur, souvent autour de 5 à 10${NBSP}% du prix.</li>
    </ul>
    <h2>5. Purger le droit de préemption</h2>
    <p>Dans les zones où la commune dispose d'un droit de préemption urbain, le notaire lui adresse une déclaration d'intention d'aliéner. Elle a <strong>deux mois</strong> pour répondre&nbsp;; son silence vaut renonciation. Cette démarche court en parallèle de l'instruction du prêt.</p>
    <h2>6. Signer l'acte authentique</h2>
    <p>Une fois les conditions suspensives levées et les pièces réunies, l'acte de vente est signé chez le notaire&nbsp;: le prix est versé, les clés sont remises. Entre l'avant-contrat et l'acte, il faut compter le plus souvent deux à trois mois, principalement pour l'obtention du prêt et les formalités du notaire.</p>
    <h2>Et la plus-value&nbsp;?</h2>
    <p>La vente de la résidence principale est exonérée d'impôt sur la plus-value. Pour une résidence secondaire ou un bien locatif, la plus-value est imposable, avec des abattements selon la durée de détention&nbsp;: votre notaire la calcule et la prélève lors de la vente.</p>`,
  };
}

export function articles(ctx) {
  return [mitoyennete(ctx), deroulement(ctx), dpe(ctx), etapes(ctx), ctx.tendance ? tendanceArticle(ctx) : null].filter(Boolean);
}
