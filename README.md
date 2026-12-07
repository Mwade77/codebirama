# Site web Codebirama

Site statique (HTML + CSS, sans outil de construction), prévu pour être hébergé gratuitement sur GitHub Pages.

## Pages

| Fichier | Contenu |
|---|---|
| `index.html` | Accueil : présentation du projet, parcours, liens vers tout le reste |
| `cours.html` | Les 12 séances et le dossier pédagogique |
| `lecon-1.html`, `lecon-2.html` | Fiches enseignant des leçons 1 et 2 |
| `simulateur.html` | Le simulateur Codebirama : défis, blocs en français, Python, robot 2D |
| `kit.html` | Présentation du robot et du futur kit de classe |
| `offres.html` | Offres pour écoles, clubs, enseignants, entreprises, familles |
| `ecoles.html` | Ateliers gratuits pour les écoles, partenaires, contact |
| `avancement.html` | Étapes de la phase de démarrage et liste des actions |
| `ressources.html` | Ressources gratuites (cartes des leçons 1 et 2, simulateur) |
| `assets/style.css`, `assets/site.js` | Apparence commune et menu mobile |
| `simulateur/` | Code du simulateur (voir ci-dessous) |
| `ressources/` | Cartes débranchées des leçons 1 et 2 (PDF) |

## Mettre à jour

- Modifier un texte : ouvrir le fichier `.html` sur GitHub, cliquer sur le crayon, changer le texte entre les balises, puis « Commit changes ». Le site se met à jour en 1 à 2 minutes.
- Ajouter un fichier à télécharger : le déposer dans `ressources/` (« Add file » → « Upload files »), puis ajouter une ligne dans `ressources.html`.
- Marquer une étape comme faite dans `avancement.html` : remplacer `class=""` par `class="ok"` sur la ligne, et « À venir » par « Fait ».
- Ajouter le numéro WhatsApp : dans `ecoles.html`, remplacer « numéro à ajouter ».

## Le simulateur

Fait maison, sans bibliothèque externe ni serveur : tout tourne dans le navigateur, sans compte, et le travail des élèves est gardé dans le navigateur (localStorage).

| Fichier | Rôle |
|---|---|
| `simulateur/defis.js` | Les défis : histoire, objectif, terrain, condition de réussite. **C'est le fichier à modifier pour ajouter un défi.** |
| `simulateur/blocs.js` | L'éditeur de blocs et la traduction blocs → Python |
| `simulateur/python.js` | Un petit interpréteur Python (sous-ensemble de MicroPython) avec messages d'erreur en français |
| `simulateur/sim.js` | Le terrain, le robot, ses capteurs, le son, l'interface |
| `simulateur/simulateur.css` | L'apparence |

- Repères du robot virtuel : `avancer(50, 1)` = 1 case de 20 cm ; `tourner_droite(50, 0.5)` = un quart de tour. Ces réglages sont en haut de `sim.js` (VMAX, EMPATTEMENT).
- Les fonctions ont les mêmes noms et réglages que la bibliothèque du vrai robot (fournie aux clients) : un programme du simulateur se copie tel quel sur le robot (bouton « Télécharger main.py »).
- Lien direct vers un défi : `simulateur.html#feu`, `#marche`, `#ronde`, `#puits`, `#poubelle`, `#libre`.
- La version complète des défis (avec solutions et défis avancés) et l'outil de version hors ligne sont gardés hors de ce dépôt.
- Traduction en wolof : les textes des défis sont dans `defis.js`, ceux des blocs dans `blocs.js` (tableaux BLOCS et CATEGORIES).

## Ce qui est public, ce qui ne l'est pas

Ce dépôt est public : il ne contient que le site vitrine. Les contenus réservés aux clients (séances 3 à 12, solutions, défis avancés, simulateur hors ligne, bibliothèque et programmes du robot, composants et prix) ne doivent jamais être ajoutés ici.

© 2026 Codebirama. Tous droits réservés. Leçons 1 et 2 et leurs cartes : licence CC BY-NC-ND 4.0.
