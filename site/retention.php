<?php
/**
 * Durée de conservation (RGPD) : supprime des fichiers leads*.csv les demandes de
 * plus de 3 ans, comme annoncé dans la page confidentialité.
 * Appelé par lead.php et stats.php ; tourne au plus une fois par jour.
 * La date de référence est la colonne « date » (jour de la demande).
 */

// Ce fichier ne fait rien s'il est ouvert directement depuis le web.
if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    http_response_code(404);
    exit;
}

const RETENTION_YEARS = 3;

function purge_old_leads($dir) {
    $marker = $dir . '/purge-jour.txt';
    $today = date('Y-m-d');
    if (is_file($marker) && trim((string) file_get_contents($marker)) === $today) return;

    $lock = @fopen($dir . '/purge.lock', 'c');
    if (!$lock) return;
    if (!flock($lock, LOCK_EX | LOCK_NB)) { fclose($lock); return; }
    if (!(is_file($marker) && trim((string) file_get_contents($marker)) === $today)) {
        file_put_contents($marker, $today);
        $cutoff = strtotime('-' . RETENTION_YEARS . ' years');
        foreach (glob($dir . '/leads*.csv') ?: [] as $file) purge_leads_file($file, $cutoff);
    }
    flock($lock, LOCK_UN);
    fclose($lock);
}

function purge_leads_file($file, $cutoff) {
    $fh = @fopen($file, 'r+');
    if (!$fh) return;
    flock($fh, LOCK_EX); // même verrou que l'ajout d'une demande dans lead.php
    $lines = [];
    while (($line = fgets($fh)) !== false) $lines[] = $line;
    $kept = [];
    foreach ($lines as $i => $line) {
        if ($i === 0) { $kept[] = $line; continue; } // en-tête
        $first = str_getcsv(rtrim($line, "\r\n"), ';')[0] ?? '';
        $date = DateTime::createFromFormat('d/m/Y H:i', (string) $first);
        // Date illisible : on garde la ligne plutôt que de risquer d'effacer une demande.
        if ($date && $date->getTimestamp() < $cutoff) continue;
        $kept[] = $line;
    }
    if (count($kept) !== count($lines)) {
        ftruncate($fh, 0);
        rewind($fh);
        fwrite($fh, implode('', $kept));
        fflush($fh);
    }
    flock($fh, LOCK_UN);
    fclose($fh);
}
