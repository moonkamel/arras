<?php
/**
 * Compteur anonyme des étapes du formulaire.
 *  - POST {e, src} (envoyé par site/js/stats.js) : ajoute 1 au compteur du jour,
 *    dans etapes.json, rangé HORS du dossier www. Ni adresse IP, ni cookie.
 *    Le navigateur n'envoie chaque étape qu'une fois par jour (vues uniques).
 *  - GET stats.php?cle=… : tableau de suivi (visites, étapes, demandes, taux).
 *    La clé est créée à la première consultation sans clé, et envoyée par e-mail
 *    à RECIPIENT (au plus un e-mail par heure). Elle n'est pas dans le code
 *    publié : le fichier stats-cle.txt reste sur l'hébergement.
 */

const RECIPIENT = 'contact@estimation-arras.fr';
const SENDER = 'contact@estimation-arras.fr';
const SITE_URL = 'https://estimation-arras.fr';
const BRAND = 'Estimation Arras';
const EVENTS = ['visite', 's2', 's3', 's4', 's5', 's6', 'envoi'];
const LABELS = ['visite' => 'Visites', 's2' => 'Étape 2', 's3' => 'Étape 3', 's4' => 'Étape 4', 's5' => 'Étape 5', 's6' => 'Étape 6', 'envoi' => 'Demandes'];
const SOURCES = ['facebook' => 'Facebook / Instagram', 'autre' => 'Autres'];
const KEEP_DAYS = 400;

date_default_timezone_set('Europe/Paris');
header('X-Robots-Tag: noindex');
header('Cache-Control: no-store');

$dir = getenv('LEADS_DIR') ?: dirname(__DIR__) . '/leads';
if (!is_dir($dir)) @mkdir($dir, 0700, true);
$file = $dir . '/etapes.json';

// --- Comptage -----------------------------------------------------------------
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    header('Content-Type: text/plain; charset=utf-8');
    $in = json_decode((string) file_get_contents('php://input', false, null, 0, 200), true);
    $event = is_array($in) ? ($in['e'] ?? '') : '';
    $source = is_array($in) ? ($in['src'] ?? '') : '';
    if (!in_array($event, EVENTS, true) || !isset(SOURCES[$source])) exit('ok');

    $fh = @fopen($file, 'c+');
    if ($fh) {
        flock($fh, LOCK_EX);
        $data = json_decode(stream_get_contents($fh) ?: '{}', true) ?: [];
        $day = date('Y-m-d');
        $data[$day][$source][$event] = ($data[$day][$source][$event] ?? 0) + 1;
        $oldest = date('Y-m-d', strtotime('-' . KEEP_DAYS . ' days'));
        foreach (array_keys($data) as $d) if ($d < $oldest) unset($data[$d]);
        ksort($data);
        ftruncate($fh, 0);
        rewind($fh);
        fwrite($fh, json_encode($data));
        fflush($fh);
        flock($fh, LOCK_UN);
        fclose($fh);
    }
    // Durée de conservation des demandes (RGPD) : vérifiée une fois par jour.
    require_once __DIR__ . '/retention.php';
    purge_old_leads($dir);
    exit('ok');
}

// --- Consultation -------------------------------------------------------------
header('Content-Type: text/html; charset=utf-8');
$keyFile = $dir . '/stats-cle.txt';
$key = is_file($keyFile) ? trim((string) file_get_contents($keyFile)) : '';
$given = is_string($_GET['cle'] ?? null) ? $_GET['cle'] : '';

if ($key === '' || $given === '' || !hash_equals($key, $given)) {
    http_response_code(403);
    if ($given === '') {
        if ($key === '') {
            $key = bin2hex(random_bytes(16));
            file_put_contents($keyFile, $key);
            @chmod($keyFile, 0600);
        }
        $sentFile = $dir . '/stats-cle-envoi.txt';
        if (!is_file($sentFile) || filemtime($sentFile) < time() - 3600) {
            touch($sentFile);
            $subject = 'Lien du tableau de suivi — ' . BRAND;
            $body = "Voici le lien privé du tableau de suivi des étapes du formulaire :\r\n\r\n"
                . SITE_URL . '/stats.php?cle=' . $key . "\r\n\r\n"
                . "Gardez-le pour vous : il donne accès aux chiffres de fréquentation (aucune donnée personnelle).\r\n"
                . "Pour changer de lien, supprimez le fichier leads/stats-cle.txt sur l'hébergement, puis rouvrez " . SITE_URL . "/stats.php.";
            $headers = ['From: ' . BRAND . ' <' . SENDER . '>', 'MIME-Version: 1.0',
                'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: 8bit'];
            $log = getenv('LEAD_MAIL_LOG');
            if ($log) {
                file_put_contents($log, json_encode(['to' => RECIPIENT, 'subject' => $subject, 'body' => $body, 'headers' => $headers], JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND);
            } else {
                @mail(RECIPIENT, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, implode("\r\n", $headers), '-f' . SENDER);
            }
        }
    }
    exit('<!doctype html><meta charset="utf-8"><title>Accès réservé</title><p>Accès réservé. Le lien du tableau de suivi a été envoyé par e-mail à l\'adresse de contact du site.</p>');
}

$data = is_file($file) ? (json_decode((string) file_get_contents($file), true) ?: []) : [];
$sum = function ($days, $source) use ($data) {
    $from = $days ? date('Y-m-d', strtotime('-' . ($days - 1) . ' days')) : '0000';
    $out = array_fill_keys(EVENTS, 0);
    foreach ($data as $day => $bySource) {
        if ($day < $from) continue;
        foreach ($bySource as $src => $counts) {
            if ($source !== null && $src !== $source) continue;
            foreach ($counts as $e => $n) if (isset($out[$e])) $out[$e] += (int) $n;
        }
    }
    return $out;
};
$pct = fn ($a, $b) => $b > 0 ? number_format(100 * $a / $b, 1, ',', ' ') . ' %' : '—';
$h = fn ($s) => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');

$table = function ($title, $source) use ($sum, $pct, $h) {
    $html = '<h2>' . $h($title) . '</h2><table><thead><tr><th>Période</th>';
    foreach (EVENTS as $e) $html .= '<th>' . $h(LABELS[$e]) . '</th>';
    $html .= '<th>Visite → demande</th></tr></thead><tbody>';
    foreach ([1 => 'Aujourd\'hui', 7 => '7 derniers jours', 30 => '30 derniers jours', 0 => 'Depuis le début'] as $days => $label) {
        $c = $sum($days, $source);
        $html .= '<tr><th>' . $h($label) . '</th>';
        foreach (EVENTS as $e) {
            $html .= '<td>' . $c[$e] . ($e !== 'visite' ? '<small>' . $pct($c[$e], $c['visite']) . '</small>' : '') . '</td>';
        }
        $html .= '<td><b>' . $pct($c['envoi'], $c['visite']) . '</b></td></tr>';
    }
    return $html . '</tbody></table>';
};

$body = $table('Toutes sources', null);
foreach (SOURCES as $id => $label) $body .= $table($label, $id);
?><!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Suivi du formulaire — <?= htmlspecialchars(BRAND) ?></title>
<style>
body{font-family:system-ui,sans-serif;margin:16px;color:#1A2433}h1{font-size:20px}h2{font-size:16px;margin-top:24px}
table{border-collapse:collapse;font-size:14px;display:block;overflow-x:auto}th,td{border:1px solid #E6EAF0;padding:6px 8px;text-align:right;white-space:nowrap}
thead th{background:#F2F6FB}tbody th{text-align:left}small{display:block;color:#4A5668;font-size:12px}p{color:#4A5668;font-size:14px}
</style></head><body>
<h1>Suivi du formulaire</h1>
<p>Visiteurs uniques ayant atteint chaque étape : chaque navigateur est compté une seule fois par jour (un rechargement, un nouvel onglet ou un retour le même jour ne compte pas). Sur 7 ou 30 jours, une personne revenue plusieurs jours est comptée une fois par jour. « Demandes » : formulaire envoyé avec les coordonnées. Les visiteurs qui bloquent JavaScript ne sont pas comptés.</p>
<?= $body ?>
</body></html>
