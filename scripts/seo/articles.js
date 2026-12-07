// Guides publiés avec les pages de prix. Les chiffres viennent de la
// configuration (pondérations DVF) : rien n'est saisi à la main ici.

const NBSP = ' ';
const pct = (x) => `${Math.round(Math.abs(x) * 100)}${NBSP}%`;

const cta = (text) => `    <aside class="cta">
      <p><strong>${text}</strong> Fourchette immédiate, puis rappel d'un conseiller du secteur si vous le souhaitez.</p>
      <a class="btn-primary" href="/">Estimer mon bien gratuitement</a>
    </aside>`;

function mitoyennete({ config }) {
  const k = config.coefficients;
  const t = k.maison.terrain;
  const m = k.maison.mitoyennete;
  return {
    path: 'maison-mitoyenne-prix.html',
    h1: 'Maison mitoyenne à Arras : quel impact sur le prix ?',
    title: `Maison mitoyenne : quelle décote sur le prix à Arras ? | ${config.brand.name}`,
    description: 'Mitoyenne d\'un côté, des deux côtés ou individuelle : ce que la mitoyenneté et la taille du terrain changent au prix d\'une maison à Arras, chiffres DVF à l\'appui.',
    body: `    <p class="lead">Une maison mitoyenne se vend en général moins cher qu'une maison individuelle de même surface. À Arras, où les maisons de ville en bande sont nombreuses, l'écart se lit surtout dans la taille du terrain.</p>
    <h2>Mitoyenne d'un côté, des deux côtés ou individuelle</h2>
    <p>Une maison mitoyenne partage un ou deux murs avec ses voisines. Mitoyenne d'un côté (maison « jumelée »), elle garde trois façades et souvent un accès latéral au jardin. Mitoyenne des deux côtés, typique des maisons de ville d'Arras, elle n'a que deux façades&nbsp;: moins de lumière traversante, pas d'accès direct au jardin depuis la rue, et parfois plus de bruit de voisinage. En contrepartie, elle perd moins de chaleur, ce qui améliore souvent son étiquette énergie.</p>
    <h2>Quelle décote&nbsp;?</h2>
    <p>Les références publiées par la presse immobilière situent la décote d'une maison mitoyenne d'un côté entre 5 et 10${NBSP}% et celle d'une maison mitoyenne des deux côtés entre 10 et 15${NBSP}%, par rapport à une maison individuelle comparable (sources&nbsp;: <a href="https://www.pap.fr/acheteur/offre-achat/les-avantages-et-inconvenients-dune-maison-mitoyenne/a24000" rel="noopener">PAP</a>, <a href="https://blog.qoridor.fr/article/maison-mitoyenne" rel="noopener">Qoridor</a>). Ces pourcentages sont des ordres de grandeur nationaux, pas des mesures locales.</p>
    <p>La base publique des ventes (DVF) ne dit pas si une maison est mitoyenne. Elle donne en revanche la surface du terrain vendu avec la maison, très liée à la mitoyenneté. À quartier et surface habitable comparables, les ventes d'Arras et des communes voisines donnent&nbsp;:</p>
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
  return {
    path: 'estimation-immobiliere-deroulement.html',
    h1: 'Comment se passe une estimation immobilière ?',
    title: `Estimation immobilière : comment ça se passe, combien ça coûte | ${config.brand.name}`,
    description: 'Estimation en ligne, avis de valeur, expertise : les étapes d\'une estimation immobilière à Arras, ce qui est examiné, ce que cela coûte et comment vérifier les prix de votre rue.',
    body: `    <p class="lead">Une estimation sérieuse se fait en deux temps&nbsp;: une fourchette de départ fondée sur les ventes du secteur, puis une visite qui ajuste le prix aux particularités du bien.</p>
    <h2>1. La fourchette en ligne</h2>
    <p>Notre estimateur part du prix médian au m² des ventes réelles de votre commune (base DVF), puis l'ajuste selon la surface, le terrain, la mitoyenneté, la présence d'une cave ou d'un parking, l'état et l'étiquette énergie. Il affiche une fourchette de ±${Math.round(config.margin * 100)}${NBSP}% autour de ce prix. C'est un point de départ fiable sur le niveau de prix, pas une valeur au mètre près&nbsp;: la rue exacte, les finitions, la vue ou les travaux récents ne se voient pas dans un formulaire. <a href="/prix-immobilier-arras.html">Voir les prix par commune</a>.</p>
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

export function articles(ctx) {
  return [mitoyennete(ctx), deroulement(ctx)];
}
