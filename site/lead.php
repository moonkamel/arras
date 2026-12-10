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
const MIN_ELAPSED_MS = 4000;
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

$raw = file_get_contents('php://input', false, null, 0, 20000);
$lead = json_decode($raw === false ? '' : $raw, true);

// Robots et envois invalides : on répond « ok » sans rien enregistrer.
if (!is_array($lead)
    || !empty($lead['hp'])
    || !is_numeric($lead['elapsed_ms'] ?? null) || $lead['elapsed_ms'] < MIN_ELAPSED_MS
    || ($lead['token'] ?? '') !== TOKEN
    || trim((string) ($lead['telephone'] ?? '')) === '') {
    exit('ok');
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
    $row[] = preg_match('/^(=|@|[+\-]\D)/', $v) ? "'" . $v : $v;
}

// --- Fichier tableur, hors du dossier public -----------------------------------
$dir = getenv('LEADS_DIR') ?: dirname(__DIR__) . '/leads';
if (!is_dir($dir)) @mkdir($dir, 0700, true);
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
    'From: Estimation Arras <' . SENDER . '>',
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
if (filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $tel = $phone($value('telephone'));
    $masked = preg_match('/^(\d{2}) \d{2} \d{2} \d{2} (\d{2})$/', $tel, $m) ? $m[1] . ' •• •• •• ' . $m[2] : $tel;
    $low = $lead['estimation_basse'] ?? '';
    $high = $lead['estimation_haute'] ?? '';
    $range = is_numeric($low) && is_numeric($high)
        ? 'D\'après vos réponses, votre bien est estimé entre ' . $euros($low) . ' et ' . $euros($high) . '.'
        : 'Votre bien nécessite une estimation personnalisée.';
    $hello = $value('prenom') !== '' && !preg_match('/^[=@+\-]/', $value('prenom')) ? 'Bonjour ' . $value('prenom') . ',' : 'Bonjour,';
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
        'Estimation Arras',
        SITE,
    ];
    $send($email, 'Votre estimation immobilière — Estimation Arras', implode("\r\n", $confirmation), [
        'From: Estimation Arras <' . SENDER . '>',
        'Reply-To: ' . RECIPIENT,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: 8bit',
    ]);
}

echo 'ok';
