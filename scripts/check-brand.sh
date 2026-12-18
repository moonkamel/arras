#!/bin/sh
# Échoue si un nom de réseau interdit apparaît dans le code livré.
# Le motif est construit pour que ce fichier ne se signale pas lui-même.
PATTERN="fon""cia"
MATCHES=$(grep -riIl "$PATTERN" site modele villes apps-script scripts README.md 2>/dev/null)
if [ -n "$MATCHES" ]; then
  echo "Nom interdit trouvé dans :"
  echo "$MATCHES"
  exit 1
fi
echo "OK : aucun nom de réseau dans le code livré."
