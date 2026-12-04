Mets à jour HANDOFF.md à la racine du dépôt. Remplace le contenu périmé, ne l'empile pas.

En-tête :
- date et heure ;
- branche ;
- SHA du dernier commit (`git rev-parse --short HEAD`) ;
- état du working tree (`git status --short`).

Sections :
1. Objectif : en une phrase.
2. État actuel : ce qui marche. Pour chaque point, la commande lancée + un extrait de sortie collé tel quel. Sans sortie, écris "NON VÉRIFIÉ".
3. Fichiers concernés : chemin + rôle (une ligne).
4. Changements faits : par fichier, le POURQUOI (le quoi est dans git diff).
5. Pistes écartées : pour chacune, ce qui a été tenté, le résultat observé, et si la cause de l'échec est VÉRIFIÉE ou SUPPOSÉE.
6. Décisions validées par Maxime : DA, choix produit, choix techniques. Ne pas les remettre en cause sans lui demander.
7. Setup / lancement : commandes de démarrage (dev, export pg_dump, env Supabase, build Capacitor), variables d'env requises (noms seulement, jamais les valeurs), règles (c'est Maxime qui pousse ; bloc DO unique pour le SQL ; export avant toute écriture en prod ; aucune écriture en prod sans son accord).
8. Prochaine étape : une action concrète, puis les suivantes. Reprendre les étapes encore ouvertes du handoff précédent, sauf celles qui sont faites (et le dire).
9. Inconnues : ce que tu n'as pas pu confirmer.

Règles :
- N'écris rien que tu n'as pas observé dans cette session ou dans le code. Signale toute incertitude.
- Si une info vient de la mémoire ou d'une déduction, marque-la "SUPPOSÉ".
- Aucun secret (clés, tokens, mot de passe, URI complète) dans le fichier. Vérifie-le avant de commiter.
- Concis : listes, pas de prose.
- Commite HANDOFF.md en local, sans pousser.
