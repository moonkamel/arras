<?php
/**
 * Réception des demandes d'estimation (hébergement web OVHcloud).
 *  - envoie chaque demande par e-mail à RECIPIENT ;
 *  - l'ajoute au fichier leads.csv, rangé HORS du dossier www (invisible depuis le web).
 * Le navigateur envoie la demande en JSON (voir site/js/submit.js).
 */

const RECIPIENT = 'contact@estimation-arras.fr';
const SENDER = 'contact@estimation-arras.fr';
const SITE = 'estimation-arras.fr';
const TOKEN = 'arras-W2yZdmZ'; // identique à lead.token dans config.js
const BRAND = 'Estimation Arras';
const SITE_SALT = 'estimation-arras|'; // sel des empreintes anti-abus (propre à chaque site)
const MIN_ELAPSED_MS = 4000;
// Limites anti-abus (le jeton et le délai sont visibles par tous : seule la
// vérification côté serveur protège réellement l'adresse d'envoi).
const MAX_PER_IP_HOUR = 3;        // demandes acceptées par adresse IP et par heure
const MAX_CONFIRM_DAY = 30;       // e-mails de confirmation envoyés par jour, au total
const CONFIRM_EMAIL_DELAY = 86400; // une confirmation par adresse e-mail toutes les 24 h
const MIN_PRICE = 10000;
const MAX_PRICE = 5000000;
const ETATS = ['a_renover' => 'À rénover', 'bon_etat' => 'Bon état', 'refait_neuf' => 'Refait à neuf'];
const PROJETS = [
    'vendre_3_mois' => 'Vendre dans les 3 mois',
    'vendre_annee' => "Vendre dans l'année",
    'curiosite' => 'Simple curiosité',
];

const COLUMNS = [
    'date', 'prenom', 'telephone', 'email', 'type', 'commune', 'rue', 'surface', 'pieces', 'etat',
    'mitoyennete', 'terrain', 'exterieur', 'annexe', 'dpe', 'projet', 'creneau',
    'estimation_basse', 'estimation_haute', 'utm_source', 'utm_campaign', 'utm_content', 'fbclid', 'statut',
];

header('Content-Type: text/plain; charset=utf-8');
header('X-Robots-Tag: noindex');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    exit('');
}

/** "06 12 34 56 78", "+33 6…", "0033 6…" → "+33612345678", sinon null. */
function normalize_phone($input) {
    if (!is_string($input)) return null;
    $d = preg_replace('/[\s.\-()]/', '', $input);
    if (strncmp($d, '+33', 3) === 0) $d = '0' . substr($d, 3);
    elseif (strncmp($d, '0033', 4) === 0) $d = '0' . substr($d, 4);
    return preg_match('/^0[1-9]\d{8}$/', $d) ? '+33' . substr($d, 1) : null;
}

$raw = file_get_contents('php://input', false, null, 0, 20000);
$lead = json_decode($raw === false ? '' : $raw, true);

// Robots et envois invalides : on répond « ok » sans rien enregistrer.
if (!is_array($lead)
    || !empty($lead['hp'])
    || !is_numeric($lead['elapsed_ms'] ?? null) || $lead['elapsed_ms'] < MIN_ELAPSED_MS
    || ($lead['token'] ?? '') !== TOKEN
    || normalize_phone($lead['telephone'] ?? null) === null) {
    exit('ok');
}
$lead['telephone'] = normalize_phone($lead['telephone']);

// Fourchette plausible uniquement, sinon « estimation personnalisée ».
$low = $lead['estimation_basse'] ?? '';
$high = $lead['estimation_haute'] ?? '';
if (!(is_numeric($low) && is_numeric($high) && $low >= MIN_PRICE && $high <= MAX_PRICE && $low < $high)) {
    $lead['estimation_basse'] = $lead['estimation_haute'] = '';
}

// --- Limites d'envoi (fichier d'état hors du dossier public, identifiants hachés) ---
$dir = getenv('LEADS_DIR') ?: dirname(__DIR__) . '/leads';
if (!is_dir($dir)) @mkdir($dir, 0700, true);
$now = time();
$hash = function ($v) { return substr(hash('sha256', SITE_SALT . strtolower(trim($v))), 0, 24); };
// Derrière un CDN, tous les visiteurs partagent l'IP du CDN : on tient aussi compte
// de l'adresse d'origine transmise, pour ne jamais bloquer de vrais visiteurs.
$ipKey = $hash(($_SERVER['REMOTE_ADDR'] ?? '') . '|' . trim(explode(',', (string) ($_SERVER['HTTP_X_FORWARDED_FOR'] ?? ''))[0]));
$emailRaw = is_string($lead['email'] ?? null) ? trim($lead['email']) : '';
$emailKey = $emailRaw !== '' ? $hash($emailRaw) : '';
$sendConfirm = false;
$lh = @fopen($dir . '/limits.json', 'c+');
if ($lh) {
    flock($lh, LOCK_EX);
    $state = json_decode(stream_get_contents($lh) ?: '{}', true);
    if (!is_array($state)) $state = [];
    $ips = is_array($state['ip'] ?? null) ? $state['ip'] : [];
    $emails = is_array($state['email'] ?? null) ? $state['email'] : [];
    $confirm = is_array($state['confirm'] ?? null) ? $state['confirm'] : [];
    // Purge des entrées anciennes.
    foreach ($ips as $k => $list) {
        $ips[$k] = array_values(array_filter((array) $list, function ($t) use ($now) { return $t > $now - 3600; }));
        if (!$ips[$k]) unset($ips[$k]);
    }
    $emails = array_filter($emails, function ($t) use ($now) { return $t > $now - CONFIRM_EMAIL_DELAY; });
    $confirm = array_values(array_filter($confirm, function ($t) use ($now) { return $t > $now - 86400; }));

    $blocked = count($ips[$ipKey] ?? []) >= MAX_PER_IP_HOUR;
    if (!$blocked) {
        $ips[$ipKey][] = $now;
        if ($emailKey !== '' && filter_var($emailRaw, FILTER_VALIDATE_EMAIL)
            && !isset($emails[$emailKey]) && count($confirm) < MAX_CONFIRM_DAY) {
            $sendConfirm = true;
            $emails[$emailKey] = $now;
            $confirm[] = $now;
        }
    }
    ftruncate($lh, 0);
    rewind($lh);
    fwrite($lh, json_encode(['ip' => $ips, 'email' => $emails, 'confirm' => $confirm]));
    fflush($lh);
    flock($lh, LOCK_UN);
    fclose($lh);
    if ($blocked) exit('ok');
}

$value = function ($key) use ($lead) {
    $v = $lead[$key] ?? '';
    if (is_bool($v)) return $v ? 'oui' : 'non';
    if (!is_scalar($v)) return '';
    // Une ligne, 200 caractères au plus.
    return mb_substr(trim(preg_replace('/[\r\n\t]+/', ' ', (string) $v)), 0, 200);
};

// +33612345678 → 06 12 34 56 78 (lisible, et pas pris pour un nombre par Excel).
$phone = function ($v) {
    if (preg_match('/^\+33(\d{9})$/', $v, $m)) return trim(chunk_split('0' . $m[1], 2, ' '));
    return $v;
};

$row = [];
foreach (COLUMNS as $key) {
    $v = $key === 'date' ? date('d/m/Y H:i') : ($key === 'statut' ? '' : $value($key));
    if ($key === 'projet') $v = PROJETS[$v] ?? $v;
    if ($key === 'etat') $v = ETATS[$v] ?? $v;
    if ($key === 'telephone') $v = $phone($v);
    // Empêche le tableur d'interpréter une saisie comme formule.
    $row[] = preg_match('/^[=+\-@]/', $v) ? "'" . $v : $v;
}

// --- Fichier tableur, hors du dossier public -----------------------------------
$file = $dir . '/leads.csv';
// Colonnes changées depuis la création du fichier : on le met de côté et on en
// commence un nouveau, pour que chaque colonne reste sous le bon titre.
if (file_exists($file)) {
    $rh = fopen($file, 'r');
    $first = $rh ? (fgets($rh) ?: '') : '';
    if ($rh) fclose($rh);
    $header = str_getcsv(preg_replace('/^\xEF\xBB\xBF/', '', trim($first)), ';');
    if ($header !== COLUMNS) @rename($file, $dir . '/leads-ancien-' . date('Ymd-His') . '.csv');
}
$isNew = !file_exists($file);
$fh = @fopen($file, 'a');
if ($fh) {
    flock($fh, LOCK_EX);
    if ($isNew) {
        fwrite($fh, "\xEF\xBB\xBF"); // UTF-8 pour Excel
        fputcsv($fh, COLUMNS, ';');
    }
    fputcsv($fh, $row, ';');
    flock($fh, LOCK_UN);
    fclose($fh);
}

// Durée de conservation : demandes de plus de 3 ans supprimées (une fois par jour).
require_once __DIR__ . '/retention.php';
purge_old_leads($dir);

// --- E-mail -------------------------------------------------------------------
$euros = function ($n) {
    return is_numeric($n) ? number_format((float) $n, 0, ',', ' ') . ' €' : '—';
};
$projet = PROJETS[$value('projet')] ?? $value('projet');
$urgent = $value('projet') === 'vendre_3_mois';
$subject = ($urgent ? 'URGENT — ' : '') . 'Nouvelle demande — ' . $value('commune') . ' — ' . $projet;
$isMaison = $value('type') === 'maison';
$lines = [
    'Prénom : ' . $value('prenom'),
    'Téléphone : ' . $phone($value('telephone')),
    'E-mail : ' . $value('email'),
    '',
    'Bien : ' . $value('type') . ', ' . $value('surface') . ' m², ' . $value('pieces') . ' pièces',
    'Commune : ' . $value('commune'),
    'Rue : ' . ($value('rue') ?: 'non précisée'),
    'État : ' . (ETATS[$value('etat')] ?? $value('etat')) . ' — DPE : ' . ($value('dpe') ?: '—'),
    $isMaison
        ? 'Maison : ' . ($value('mitoyennete') ?: '—') . ' — terrain : ' . ($value('terrain') ?: '—')
        : 'Balcon/terrasse : ' . ($value('exterieur') ?: '—') . ' — cave/garage/parking : ' . ($value('annexe') ?: '—'),
    'Projet : ' . $projet,
    'Rappel souhaité : ' . ($value('creneau') ?: 'non précisé'),
    'Estimation affichée : ' . $euros($lead['estimation_basse'] ?? '') . ' – ' . $euros($lead['estimation_haute'] ?? ''),
    '',
    'Source : ' . ($value('utm_source') ?: '—') . ' / ' . ($value('utm_campaign') ?: '—') . ' / ' . ($value('utm_content') ?: '—'),
    '',
    'À rappeler sous 24 h.',
];
$headers = [
    'From: ' . BRAND . ' <' . SENDER . '>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
];
$email = $value('email');
if (filter_var($email, FILTER_VALIDATE_EMAIL)) $headers[] = 'Reply-To: ' . $email;
$body = implode("\r\n", $lines);

$send = function ($to, $subject, $body, $headers) {
    $log = getenv('LEAD_MAIL_LOG');
    if ($log) {
        file_put_contents($log, json_encode(['to' => $to, 'subject' => $subject, 'body' => $body, 'headers' => $headers], JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND);
    } else {
        @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, implode("\r\n", $headers), '-f' . SENDER);
    }
};
$send(RECIPIENT, $subject, $body, $headers);

// --- Confirmation au visiteur (s'il a laissé une adresse valide) ---------------
// Pas de nom de conseiller : signature du service uniquement.
if ($sendConfirm && filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $tel = $phone($value('telephone'));
    $masked = preg_match('/^(\d{2}) \d{2} \d{2} \d{2} (\d{2})$/', $tel, $m) ? $m[1] . ' •• •• •• ' . $m[2] : $tel;
    $low = $lead['estimation_basse'] ?? '';
    $high = $lead['estimation_haute'] ?? '';
    $range = is_numeric($low) && is_numeric($high)
        ? 'D\'après vos réponses, votre bien est estimé entre ' . $euros($low) . ' et ' . $euros($high) . '.'
        : 'Votre bien nécessite une estimation personnalisée.';
    // Prénom repris seulement s'il ressemble à un prénom (pas de lien ni de publicité).
    $hello = preg_match("/^\\p{L}[\\p{L} '’\\-]{0,39}$/u", $value('prenom')) ? 'Bonjour ' . $value('prenom') . ',' : 'Bonjour,';
    $confirmation = [
        $hello,
        '',
        'Merci pour votre demande d\'estimation sur ' . SITE . '.',
        '',
        $range,
        'Cette fourchette est indicative : elle s\'appuie sur les ventes enregistrées près de chez vous (base publique DVF) et sur vos réponses. Seule une visite permet de fixer un prix précis.',
        '',
        'Un conseiller vous rappelle sous 24 h au ' . $masked . ' pour affiner l\'estimation, sans engagement.',
        '',
        'Vous n\'êtes pas à l\'origine de cette demande, ou vous souhaitez que vos données soient supprimées ? Répondez simplement à cet e-mail.',
        '',
        BRAND,
        SITE,
    ];
    $send($email, 'Votre estimation immobilière — ' . BRAND, implode("\r\n", $confirmation), [
        'From: ' . BRAND . ' <' . SENDER . '>',
        'Reply-To: ' . RECIPIENT,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: 8bit',
    ]);
}

echo 'ok';
