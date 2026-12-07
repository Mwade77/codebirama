/* Codebirama — les défis du simulateur.
   Unités : centimètres. L'aire de jeu fait 240 × 160 cm, découpée en cases de 20 cm.
   Repères utiles pour les élèves : avancer(50, 1) = 1 case (20 cm) ; tourner_droite(50, 0.5) = un quart de tour.
   Angle a : 0 = vers la droite de l'écran, -90 = vers le haut, 90 = vers le bas, 180 = vers la gauche.

   Pour ajouter un défi : copier un bloc { ... } et changer les valeurs. La fonction verifier(e) reçoit l'état
   du simulateur et renvoie true quand le défi est réussi. */
(function (global) {
  'use strict';

  const dansZone = (e, id) => e.zoneActuelle(id);
  const arreteDans = (e, id) => dansZone(e, id) && e.arretDepuis >= 0.4;

  // Ligne courbe pour le défi « jardin » : on échantillonne des courbes de Bézier
  function bezier(p0, p1, p2, p3, n) {
    const r = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      r.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ]);
    }
    return r;
  }

  const DEFIS = [
    {
      id: 'ecole',
      titre: "Aller à l'école",
      seance: 'Séance 2', notion: 'Séquence',
      histoire: "C'est la rentrée ! Le robot doit rouler tout droit jusqu'à l'école, puis s'arrêter devant la porte.",
      objectif: "Arrêter le robot dans la zone jaune de l'école.",
      astuce: "Chaque case du sol mesure 20 cm. avancer à 50 % pendant 1 seconde fait avancer le robot d'une case. Compte les cases !",
      par: 1,
      monde: () => ({
        zones: [{ id: 'ecole', x: 160, y: 60, w: 40, h: 40, label: 'École', emoji: '🏫' }],
        decor: [{ x: 30, y: 40, emoji: '🏠', label: 'Maison' }, { x: 220, y: 30, emoji: '🌳' }, { x: 120, y: 135, emoji: '🌳' }],
        depart: { x: 40, y: 80, a: 0 },
      }),
      verifier: e => arreteDans(e, 'ecole'),
    },
    {
      id: 'feu',
      titre: 'Le feu tricolore',
      seance: 'Séance 2', notion: 'Séquence, lumières',
      histoire: "Au carrefour, le feu est en panne et les taxis klando ne savent plus quand passer. Le robot va servir de feu tricolore !",
      objectif: 'Allumer seulement la LED verte, puis seulement la jaune, puis seulement la rouge, chacune au moins 1 seconde.',
      astuce: "Pense à éteindre une lumière avant d'allumer la suivante. Le bloc « attendre » garde la lumière allumée.",
      par: 8,
      monde: () => ({
        routes: true,
        decor: [{ x: 40, y: 30, emoji: '🚕' }, { x: 200, y: 130, emoji: '🛺' }, { x: 205, y: 30, emoji: '🏪' }, { x: 35, y: 130, emoji: '🌴' }],
        depart: { x: 120, y: 80, a: -90 },
      }),
      verifier: e => {
        const ordre = ['verte', 'jaune', 'rouge'];
        let k = 0;
        for (const s of e.segments) if (s.couleur === ordre[k] && s.duree >= 0.95) { k++; if (k === 3) return true; }
        return false;
      },
    },
    {
      id: 'marche',
      titre: 'Le chemin du marché',
      seance: 'Séance 2', notion: 'Séquence, tourner',
      histoire: "Maman a besoin de poisson pour le thiéboudienne. Le robot doit aller au marché sans toucher les maisons.",
      objectif: "Arrêter le robot au marché, sans toucher les murs.",
      astuce: "Tourner à droite à 50 % pendant 0,5 seconde fait un quart de tour. Avance d'abord de 3 cases vers le haut.",
      par: 5,
      monde: () => ({
        murs: [
          { x: 50, y: 90, w: 60, h: 70, style: 'maison', label: 'Maisons' },
          { x: 150, y: 40, w: 90, h: 40, style: 'maison', label: 'Boutiques' },
          { x: 0, y: 0, w: 240, h: 40, style: 'maison' },
        ],
        zones: [{ id: 'marche', x: 110, y: 90, w: 40, h: 40, label: 'Marché', emoji: '🐟' }],
        decor: [{ x: 30, y: 148, emoji: '🏠', taille: 16 }, { x: 200, y: 120, emoji: '🌳' }, { x: 175, y: 140, emoji: '🐐' }],
        depart: { x: 30, y: 130, a: -90 },
      }),
      verifier: e => arreteDans(e, 'marche') && e.bosses === 0,
      echec: e => e.bosses > 0 ? 'Aïe, le robot a touché un mur. Recommence en changeant les durées.' : null,
    },
    {
      id: 'ronde',
      titre: 'La ronde de la cour',
      seance: 'Séance 3', notion: 'Boucle « répéter »',
      histoire: "Journée de nettoyage du quartier (set setal) ! Le robot balayeur doit faire le tour de la cour en passant par les 4 tas de feuilles, puis revenir au départ.",
      objectif: 'Passer sur les 4 tas de feuilles et revenir au point de départ.',
      astuce: "Le carré a 4 côtés pareils : avancer 4 cases, tourner à droite… 4 fois. Utilise le bloc « répéter » pour écrire moins de blocs (3 étoiles !).",
      par: 3,
      monde: () => ({
        zones: [
          { id: 't1', x: 140, y: 30, w: 20, h: 20, emoji: '🍂', rond: true },
          { id: 't2', x: 140, y: 110, w: 20, h: 20, emoji: '🍂', rond: true },
          { id: 't3', x: 60, y: 110, w: 20, h: 20, emoji: '🍂', rond: true },
          { id: 'depart', x: 60, y: 30, w: 20, h: 20, label: 'Départ', couleur: 'vert', rond: true },
        ],
        decor: [{ x: 210, y: 80, emoji: '🌳', taille: 30 }, { x: 105, y: 75, emoji: '🧹' }],
        depart: { x: 70, y: 40, a: 0 },
      }),
      verifier: e => ['t1', 't2', 't3'].every(z => e.zonesVisitees.has(z)) && arreteDans(e, 'depart'),
    },
    {
      id: 'puits',
      titre: 'Le seau du puits',
      seance: 'Séance 4', notion: 'Condition, capteur de distance',
      histoire: "Le robot porte un seau d'eau vers le puits. Attention : le puits n'est jamais à la même place ! Le robot doit s'arrêter juste avant, sans le cogner, puis faire bip.",
      objectif: "S'arrêter à moins de 25 cm du puits sans le toucher, puis faire un bip. Le puits change de place à chaque essai.",
      astuce: "Une durée fixe ne marchera pas à tous les coups. Utilise « tant que distance > 20 : avancer », puis « stop ».",
      par: 4,
      monde: () => {
        const x = 120 + Math.round(Math.random() * 80);
        return {
          murs: [{ x, y: 55, w: 30, h: 50, style: 'puits', label: 'Puits' }],
          decor: [{ x: x + 50 > 230 ? x - 40 : x + 50, y: 40, emoji: '🪣' }, { x: 40, y: 140, emoji: '🌴' }],
          depart: { x: 30, y: 80, a: 0 },
        };
      },
      verifier: e => e.arretDepuis >= 0.4 && e.bosses === 0 && e.distanceVraie() <= 25 && e.bipsApresArret > 0,
      echec: e => e.bosses > 0 ? 'Plouf ! Le robot a cogné le puits. Il faut le faire s\'arrêter avant.' : null,
    },
    {
      id: 'poubelle',
      titre: 'La poubelle qui s\'ouvre seule',
      seance: 'Séance 4', notion: 'Si… alors… sinon',
      histoire: "Pour rester propre, on ne touche pas le couvercle de la poubelle avec les mains. Le robot ouvre le couvercle (servo) quand une main approche, et le referme quand elle s'en va.",
      objectif: "Quand la main est à moins de 20 cm : servo à 180 (ouvert). Sinon : servo à 0 (fermé). Réussir 3 fois de suite.",
      astuce: "Il faut vérifier la distance sans arrêt : mets un « si… sinon » dans un « répéter pour toujours ».",
      par: 5,
      immobile: true,
      capteurFixe: true,
      monde: () => ({
        murs: [{ x: 150, y: 65, w: 14, h: 30, style: 'main', mobile: t => ({ x: 120 + 70 * (0.5 + 0.5 * Math.cos(t * 1.1)) }) }],
        decor: [],
        depart: { x: 100, y: 80, a: 0 },
      }),
      verifier: e => e.poubelleReussites >= 3,
      echec: e => e.poubelleErreur || null,
    },
    {
      id: 'libre',
      titre: 'Bac à sable',
      seance: 'Libre', notion: 'Tout',
      histoire: "Ici, pas de consigne : invente ! Clique sur le sol pour poser ou enlever une caisse. Il y a aussi une piste noire pour essayer le suivi de ligne.",
      objectif: 'Programmer librement le robot. Astuce : colle ici le main.py du vrai robot dans l\'onglet Python.',
      astuce: "Tout le code Python que tu écris ici marche aussi sur le vrai robot Codebirama.",
      libre: true,
      bouton: true,
      monde: () => {
        const pts = [];
        for (let i = 0; i <= 80; i++) { const t = (i / 80) * Math.PI * 2; pts.push([120 + 85 * Math.cos(t), 80 + 50 * Math.sin(t)]); }
        return { lignes: [{ pts }], murs: [], depart: { x: 205, y: 80, a: 90 } };
      },
      verifier: () => false,
    },
  ];

  global.DEFIS_CODEBIRAMA = DEFIS;
})(window);
