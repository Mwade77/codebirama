/* Codebirama Tuuti (4–7 ans) — les défis du mode grille.
   Le tapis fait 6 × 6 cases de 20 cm (1,20 m de côté). x = colonne (0 à 5, de gauche à droite),
   y = ligne (0 à 5, de haut en bas). dir : 'N' = vers le haut, 'E' = droite, 'S' = bas, 'O' = gauche.
   Cartes : av (avancer d'une case), re (reculer), g (tourner à gauche), d (tourner à droite),
   rep (répéter), feu (si feu rouge : attendre le vert).
   Version de démonstration : défis 1 à 3. Les séances 4 à 8 et les solutions sont fournies aux écoles équipées.
   Pour ajouter un défi : copier un bloc { ... } et changer les valeurs. */
(function (global) {
  'use strict';
  const arbres = (...cases) => cases.map(([x, y]) => ({ x, y, emoji: '🌳' }));

  global.TUUTI_NOTE = "Les défis des séances 4 à 8 (mangues, répéter, feu rouge…) et les solutions pour l'enseignant sont fournis aux écoles équipées. Toutes les cartes marchent déjà dans « Le tapis libre ».";

  global.DEFIS_TUUTI = [
    {
      id: 'mame',
      titre: 'Chez Mame',
      seance: 'Tuuti · Séance 1', notion: 'Avancer',
      histoire: "Le petit robot veut dire bonjour à Mame. Sa maison est tout droit devant lui.",
      objectif: "Amener le robot sur la case de la maison de Mame.",
      astuce: "Compte les cases avec ton doigt : une flèche ⬆ = une case.",
      par: 3,
      depart: { x: 0, y: 2, dir: 'E' },
      but: { x: 3, y: 2, emoji: '🏠', label: 'Mame' },
      decor: [{ x: 1, y: 0, emoji: '🐐' }, { x: 4, y: 4, emoji: '🌴' }],
    },
    {
      id: 'boutique',
      titre: 'La boutique du coin',
      seance: 'Tuuti · Séance 2', notion: 'Tourner',
      histoire: "Il faut acheter du pain à la boutique. Le robot doit monter la rue, puis tourner.",
      objectif: "Arriver à la boutique.",
      astuce: "La flèche ↷ fait tourner le robot sur place, sans changer de case. Tourne-toi comme lui pour savoir où est sa droite !",
      par: 7,
      depart: { x: 0, y: 5, dir: 'N' },
      but: { x: 3, y: 2, emoji: '🏪', label: 'Boutique' },
      decor: [{ x: 5, y: 0, emoji: '🌴' }, { x: 4, y: 5, emoji: '🐔' }],
    },
    {
      id: 'baobabs',
      titre: 'Le chemin entre les baobabs',
      seance: 'Tuuti · Séance 3', notion: 'Éviter les obstacles',
      histoire: "C'est l'heure de l'école ! Des baobabs bloquent le chemin : le robot ne peut pas passer à travers.",
      objectif: "Aller à l'école sans toucher un arbre.",
      astuce: "Trace le chemin avec ton doigt avant de poser les cartes.",
      par: 9,
      depart: { x: 0, y: 0, dir: 'E' },
      but: { x: 4, y: 3, emoji: '🏫', label: 'École' },
      obstacles: arbres([2, 0], [2, 1], [2, 2], [1, 4], [3, 4], [5, 2]),
    },
    {
      id: 'libre',
      titre: 'Le tapis libre',
      seance: 'Bac à sable', notion: 'Inventer',
      histoire: "Le tapis est à toi ! Invente un chemin, raconte une histoire à ton voisin, puis programme le robot.",
      objectif: "Pas de règle : essaie toutes les cartes.",
      astuce: "Demande à ton voisin de deviner où le robot va s'arrêter avant d'appuyer sur ▶.",
      libre: true,
      depart: { x: 0, y: 5, dir: 'N' },
      feux: [{ x: 2, y: 2, vert: true }],
      decor: [{ x: 5, y: 0, emoji: '🏫' }, { x: 0, y: 0, emoji: '🏠' }, { x: 5, y: 5, emoji: '🏪' }],
      obstacles: arbres([3, 3], [4, 1]),
    },
  ];
})(typeof window !== 'undefined' ? window : globalThis);
