/* Codebirama — simulateur : monde 2D, robot, capteurs, exécution du programme et interface. */
(function () {
  'use strict';

  /* ---------- Caractéristiques du robot virtuel (en cm et en secondes) ---------- */
  const VMAX = 40;                     // vitesse d'une roue à 100 % : 40 cm/s → avancer(50, 1) = 20 cm = 1 case
  const EMPATTEMENT = VMAX / Math.PI;  // ≈ 12,7 cm → tourner_droite(50, 0.5) = un quart de tour
  const RAYON = 9;                     // encombrement du robot (cercle)
  const AVANT_CAPTEUR = 8;             // capteur ultrason à 8 cm devant le centre
  const LIGNE_AVANT = 7, LIGNE_COTE = 3.5; // capteurs de ligne
  const PORTEE = 400;                  // portée du HC-SR04
  const LARGEUR = 240, HAUTEUR = 160;  // aire de jeu
  const PAS = 0.005;                   // pas de calcul de la physique
  const DEG = Math.PI / 180;

  const $ = s => document.querySelector(s);
  const DEFIS = window.DEFIS_CODEBIRAMA;
  const { Editeur, versPython } = window.BlocsCodebirama;

  /* ---------- Sauvegarde dans le navigateur ---------- */
  const CLE = 'codebirama-simulateur-v1';
  let sauvegarde;
  try { sauvegarde = JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) { sauvegarde = {}; }
  sauvegarde.defis = sauvegarde.defis || {};
  sauvegarde.etoiles = sauvegarde.etoiles || {};
  const enregistrer = () => { try { localStorage.setItem(CLE, JSON.stringify(sauvegarde)); } catch (e) { /* stockage plein ou interdit */ } };

  /* ---------- État ---------- */
  let defi = null;
  let monde = null;
  let robot = null;
  let sol = null;          // pixels du sol pour les capteurs de ligne
  let etat = null;         // mesures utiles aux défis
  let prog = null;         // programme en cours
  let tSim = 0;
  let enMarche = false;
  let vitesse = 1;
  let boutonEnfonce = false;
  let mode = 'blocs';      // 'blocs' ou 'python'
  let codeTexte = '';
  let carteLignes = {};
  let audio = null, osc = null, sonActif = true;
  let reussi = false;
  let finDepuis = null;

  const canvas = $('#scene');
  const ctx = canvas.getContext('2d');

  /* ---------- Monde ---------- */
  function chargerMonde() {
    monde = Object.assign({ murs: [], lignes: [], zones: [], decor: [] }, defi.monde());
    if (defi.libre && sauvegarde.caisses) monde.murs = sauvegarde.caisses.map(c => ({ ...c }));
    monde.murs.forEach(m => { m.x0 = m.x; m.y0 = m.y; });
    dessinerSol();
    replacerRobot();
  }

  function replacerRobot() {
    const d = monde.depart;
    robot = {
      x: d.x, y: d.y, a: d.a * DEG,
      mg: 0, md: 0, servo: 90, servoCible: 90,
      leds: { rouge: false, jaune: false, verte: false },
      son: 0, trace: [[d.x, d.y]], choc: 0, contact: false,
      rayon: null, // dernier tir du capteur ultrason
    };
    monde.murs.forEach(m => { m.x = m.x0; m.y = m.y0; });
    etat = {
      bosses: 0, zonesVisitees: new Set(), segmentsLed: [], ledEnCours: null, ledDepuis: 0,
      arretDepuis: 0, parcouru: 0, tempsProgramme: 0, bipsApresArret: 0, appuisBouton: 0,
      ledRougeAvant5: false, ledRougeApres5: false,
      poubelleReussites: 0, poubelleErreur: null, poubelle: { phase: null, depuis: 0, evalue: false, ouvertOk: false },
      lampeReussites: 0, lampeErreur: null, lampe: { phase: null, depuis: 0, evalue: false },
      get segments() { return this.ledEnCours ? this.segmentsLed.concat([{ couleur: this.ledEnCours, duree: tSim - this.ledDepuis }]) : this.segmentsLed; },
      zoneActuelle: id => {
        const z = monde.zones.find(z => z.id === id);
        return z && dansZone(z, robot.x, robot.y);
      },
      distanceVraie: () => lancerRayon(robot.x + Math.cos(robot.a) * AVANT_CAPTEUR, robot.y + Math.sin(robot.a) * AVANT_CAPTEUR, robot.a).d,
    };
    tSim = 0;
    reussi = false;
    finDepuis = null;
  }

  function dansZone(z, x, y) {
    if (z.rond) return Math.hypot(x - (z.x + z.w / 2), y - (z.y + z.h / 2)) <= z.w / 2 + 4;
    return x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;
  }

  // Le sol est dessiné à 4 pixels par cm dans une image cachée ; les capteurs de ligne lisent ces pixels.
  function dessinerSol() {
    const k = 4;
    const c = document.createElement('canvas');
    c.width = LARGEUR * k; c.height = HAUTEUR * k;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.scale(k, k);
    tracerLignes(g, '#000');
    sol = { k, w: c.width, data: g.getImageData(0, 0, c.width, c.height).data };
  }
  function tracerLignes(g, couleur) {
    g.strokeStyle = couleur;
    g.lineWidth = 2.5;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const l of monde.lignes) {
      g.beginPath();
      l.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    }
  }
  function voitNoir(x, y) {
    const px = Math.round(x * sol.k), py = Math.round(y * sol.k);
    if (px < 0 || py < 0 || px >= sol.w || py >= HAUTEUR * sol.k) return false;
    return sol.data[(py * sol.w + px) * 4] < 128;
  }
  function capteursLigne() {
    const ax = Math.cos(robot.a), ay = Math.sin(robot.a);
    const cx = robot.x + ax * LIGNE_AVANT, cy = robot.y + ay * LIGNE_AVANT;
    // côté gauche du robot = (ay, -ax) dans le repère de l'écran (y vers le bas)
    return {
      g: voitNoir(cx + ay * LIGNE_COTE, cy - ax * LIGNE_COTE),
      d: voitNoir(cx - ay * LIGNE_COTE, cy + ax * LIGNE_COTE),
      pts: [[cx + ay * LIGNE_COTE, cy - ax * LIGNE_COTE], [cx - ay * LIGNE_COTE, cy + ax * LIGNE_COTE]],
    };
  }

  // Distance du capteur ultrason jusqu'au premier obstacle (murs et bords de l'aire)
  function lancerRayon(x, y, ang) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    let best = PORTEE + 1;
    const rects = monde.murs.concat([{ x: -50, y: -50, w: LARGEUR + 100, h: 50 }, { x: -50, y: HAUTEUR, w: LARGEUR + 100, h: 50 }, { x: -50, y: 0, w: 50, h: HAUTEUR }, { x: LARGEUR, y: 0, w: 50, h: HAUTEUR }]);
    for (const r of rects) {
      let t0 = -Infinity, t1 = Infinity;
      for (const [p, dp, lo, hi] of [[x, dx, r.x, r.x + r.w], [y, dy, r.y, r.y + r.h]]) {
        if (Math.abs(dp) < 1e-9) { if (p < lo || p > hi) { t0 = Infinity; break; } }
        else {
          let a = (lo - p) / dp, b = (hi - p) / dp;
          if (a > b) [a, b] = [b, a];
          t0 = Math.max(t0, a); t1 = Math.min(t1, b);
        }
      }
      if (t0 <= t1 && t1 >= 0) {
        const t = Math.max(0, t0);
        if (t < best) best = t;
      }
    }
    return { d: best, x: x + dx * Math.min(best, PORTEE), y: y + dy * Math.min(best, PORTEE) };
  }

  // Le HC-SR04 « voit » dans un cône d'environ 30° : on lance 5 rayons et on garde le plus proche.
  function mesurerDistance() {
    const ang = robot.a - (defi.capteurFixe ? 0 : (robot.servo - 90) * DEG);
    const sx = robot.x + Math.cos(robot.a) * AVANT_CAPTEUR, sy = robot.y + Math.sin(robot.a) * AVANT_CAPTEUR;
    let r = lancerRayon(sx, sy, ang);
    for (const da of [-15, -7.5, 7.5, 15]) {
      const r2 = lancerRayon(sx, sy, ang + da * DEG);
      const d = r2.d * Math.cos(da * DEG);
      if (d < r.d) r = { ...r2, d };
    }
    return { ...r, sx, sy };
  }

  function collision(x, y) {
    if (x < RAYON || y < RAYON || x > LARGEUR - RAYON || y > HAUTEUR - RAYON) return true;
    for (const m of monde.murs) {
      const px = Math.max(m.x, Math.min(x, m.x + m.w)), py = Math.max(m.y, Math.min(y, m.y + m.h));
      if (Math.hypot(x - px, y - py) < RAYON) return true;
    }
    return false;
  }

  /* ---------- Physique ---------- */
  function physique(dt) {
    // obstacles mobiles (la main du défi « poubelle »)
    for (const m of monde.murs) if (m.mobile) Object.assign(m, m.mobile(tSim));

    const vg = robot.mg / 100 * VMAX, vd = robot.md / 100 * VMAX;
    const v = (vg + vd) / 2, w = (vd - vg) / EMPATTEMENT;
    const a2 = robot.a - w * dt;
    const nx = robot.x + Math.cos((robot.a + a2) / 2) * v * dt;
    const ny = robot.y + Math.sin((robot.a + a2) / 2) * v * dt;
    if (!defi.immobile) {
      if (collision(nx, ny)) {
        if (!robot.contact && Math.abs(v) > 0.5) { etat.bosses++; etat.dernierChoc = { x: robot.x, y: robot.y, a: robot.a / DEG, t: tSim, v }; robot.choc = 0.4; bipChoc(); }
        robot.contact = Math.abs(v) > 0.5;
        robot.a = a2; // on peut encore tourner sur place
        if (collision(robot.x, robot.y)) robot.a = robot.a; // rien
      } else {
        robot.contact = false;
        etat.parcouru += Math.hypot(nx - robot.x, ny - robot.y);
        robot.x = nx; robot.y = ny; robot.a = a2;
      }
    }
    robot.choc = Math.max(0, robot.choc - dt);
    // le servo SG90 tourne d'environ 600° par seconde
    const ds = robot.servoCible - robot.servo;
    robot.servo += Math.sign(ds) * Math.min(Math.abs(ds), 600 * dt);

    const trace = robot.trace[robot.trace.length - 1];
    if (Math.hypot(trace[0] - robot.x, trace[1] - robot.y) > 1.5) {
      robot.trace.push([robot.x, robot.y]);
      if (robot.trace.length > 3000) robot.trace.shift();
    }

    /* mesures pour les défis */
    const arrete = robot.mg === 0 && robot.md === 0;
    etat.arretDepuis = arrete ? etat.arretDepuis + dt : 0;
    for (const z of monde.zones) if (dansZone(z, robot.x, robot.y)) etat.zonesVisitees.add(z.id);
    if (prog && !prog.fini) etat.tempsProgramme += dt;

    const allumees = Object.keys(robot.leds).filter(c => robot.leds[c]);
    const seule = allumees.length === 1 ? allumees[0] : null;
    if (seule !== etat.ledEnCours) {
      if (etat.ledEnCours) etat.segmentsLed.push({ couleur: etat.ledEnCours, duree: tSim - etat.ledDepuis });
      etat.ledEnCours = seule; etat.ledDepuis = tSim;
    }
    if (robot.leds.rouge && prog) {
      if (etat.appuisBouton < 5) etat.ledRougeAvant5 = true; else etat.ledRougeApres5 = true;
    }
    if (defi.id === 'poubelle') suivrePoubelle(dt);
    if (defi.id === 'lampe') suivreLampe(dt);
  }

  /* ---------- Capteur de lumière (photorésistance sur GP26) ---------- */
  // 0 = nuit noire, 100 = plein soleil. Un défi peut faire varier la lumière avec le temps (defi.lumiere(t)).
  let lumiereManuelle = 80;
  function lumiereActuelle() {
    return defi && defi.lumiere ? defi.lumiere(tSim) : lumiereManuelle;
  }

  function suivreLampe(dt) {
    const L = lumiereActuelle();
    const phase = L < 20 ? 'nuit' : L > 40 ? 'jour' : null;
    const p = etat.lampe;
    if (phase !== p.phase) { p.phase = phase; p.depuis = 0; p.evalue = false; }
    p.depuis += dt;
    if (!prog || prog.fini || !phase || p.evalue || p.depuis < 1) return;
    p.evalue = true;
    const allumee = robot.leds.jaune;
    if (phase === 'nuit' && allumee || phase === 'jour' && !allumee) { etat.lampeReussites++; etat.lampeErreur = null; }
    else {
      etat.lampeReussites = 0;
      etat.lampeErreur = phase === 'nuit' ? "Il fait nuit mais la lampe (LED jaune) reste éteinte." : "Il fait jour mais la lampe (LED jaune) reste allumée : elle gaspille l'énergie.";
    }
  }

  function suivrePoubelle(dt) {
    const d = etat.distanceVraie();
    const phase = d < 20 ? 'proche' : d > 30 ? 'loin' : null;
    const p = etat.poubelle;
    if (phase !== p.phase) { p.phase = phase; p.depuis = 0; p.evalue = false; }
    p.depuis += dt;
    if (!prog || prog.fini || !phase || p.evalue || p.depuis < 0.8) return;
    p.evalue = true;
    if (phase === 'proche') {
      if (robot.servo >= 150) { p.ouvertOk = true; etat.poubelleErreur = null; }
      else { p.ouvertOk = false; etat.poubelleReussites = 0; etat.poubelleErreur = 'La main est tout près mais le couvercle reste fermé (servo à 180 pour ouvrir).'; }
    } else if (phase === 'loin' && p.ouvertOk) {
      if (robot.servo <= 30) { etat.poubelleReussites++; etat.poubelleErreur = null; }
      else { etat.poubelleReussites = 0; etat.poubelleErreur = 'La main est partie mais le couvercle reste ouvert (servo à 0 pour fermer).'; }
      p.ouvertOk = false;
    }
  }

  /* ---------- Son ---------- */
  function initAudio() {
    if (audio || !window.AudioContext && !window.webkitAudioContext) return;
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio = null; }
  }
  function sonner(freq) {
    robot.son = freq;
    if (!audio || !sonActif) return;
    couperSon();
    osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    g.gain.value = 0.05;
    osc.connect(g).connect(audio.destination);
    osc.start();
  }
  function couperSon() {
    if (osc) { try { osc.stop(); } catch (e) { /* déjà arrêté */ } osc = null; }
  }
  function bipChoc() {
    if (!audio || !sonActif) return;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sawtooth'; o.frequency.value = 110; g.gain.value = 0.06;
    o.connect(g).connect(audio.destination);
    o.start(); o.stop(audio.currentTime + 0.12);
  }

  /* ---------- Fonctions de la bibliothèque codebirama (mêmes noms que codebirama.py) ---------- */
  const NOTES = { do: 523, re: 587, mi: 659, fa: 698, sol: 784, la: 880, si: 988, do2: 1047 };
  function fonctionsRobot(sortie) {
    const m = PySim.integreesDeBase(sortie);
    const { Integree, erreur } = PySim;
    const def = (nom, params, fn) => m.set(nom, new Integree(nom, function* (args, kw, l) {
      const v = {};
      if (args.length > params.length) erreur(`${nom}() reçoit trop de valeurs : ${params.length} au plus.`, l);
      params.forEach(([p, d], i) => {
        if (i < args.length) v[p] = args[i];
        else if (p in kw) v[p] = kw[p];
        else if (d !== undefined) v[p] = d;
        else erreur(`Il manque la valeur « ${p} » pour ${nom}().`, l);
      });
      for (const k in kw) if (!params.some(([p]) => p === k)) erreur(`${nom}() n'a pas de réglage « ${k} ».`, l);
      return yield* fn(v, l);
    }));
    const nombre = (x, nom, l) => {
      if (typeof x !== 'number' && typeof x !== 'boolean') erreur(`${nom} doit être un nombre, pas ${PySim.versTexte(x, true)}.`, l);
      return +x;
    };
    const borne = x => Math.max(-100, Math.min(100, Math.trunc(x)));
    function* mouvement(g, d, duree, l) {
      robot.mg = borne(g); robot.md = borne(d);
      if (duree !== null && duree !== undefined) {
        const s = nombre(duree, 'La durée', l);
        if (s < 0) erreur('La durée ne peut pas être négative.', l);
        yield s;
        robot.mg = 0; robot.md = 0;
      }
    }
    def('attendre', [['secondes']], function* ({ secondes }, l) {
      const s = nombre(secondes, 'Le temps à attendre', l);
      if (s < 0) erreur('On ne peut pas attendre un temps négatif.', l);
      yield s;
    });
    def('moteurs', [['gauche'], ['droite']], function* ({ gauche, droite }, l) { yield* mouvement(nombre(gauche, 'La vitesse gauche', l), nombre(droite, 'La vitesse droite', l), null, l); });
    def('stop', [], function* () { robot.mg = 0; robot.md = 0; });
    def('avancer', [['vitesse', 60], ['duree', null]], function* ({ vitesse, duree }, l) { const v = nombre(vitesse, 'La vitesse', l); yield* mouvement(v, v, duree, l); });
    def('reculer', [['vitesse', 60], ['duree', null]], function* ({ vitesse, duree }, l) { const v = nombre(vitesse, 'La vitesse', l); yield* mouvement(-v, -v, duree, l); });
    def('tourner_gauche', [['vitesse', 50], ['duree', null]], function* ({ vitesse, duree }, l) { const v = nombre(vitesse, 'La vitesse', l); yield* mouvement(-v, v, duree, l); });
    def('tourner_droite', [['vitesse', 50], ['duree', null]], function* ({ vitesse, duree }, l) { const v = nombre(vitesse, 'La vitesse', l); yield* mouvement(v, -v, duree, l); });
    def('distance', [], function* () {
      yield 0.002; // une mesure dure quelques millisecondes
      const r = mesurerDistance();
      robot.rayon = { ...r, t: tSim };
      return r.d > PORTEE ? 999 : Math.round(r.d);
    });
    def('lumiere', [], function* () { yield 0.001; return Math.round(lumiereActuelle()); });
    def('ligne_gauche', [], function* () { return capteursLigne().g; });
    def('ligne_droite', [], function* () { return capteursLigne().d; });
    def('servo', [['angle']], function* ({ angle }, l) { robot.servoCible = Math.max(0, Math.min(180, Math.trunc(nombre(angle, "L'angle", l)))); });
    def('led', [['couleur'], ['allumee', true]], function* ({ couleur, allumee }, l) {
      if (!(couleur in robot.leds)) erreur(`Il n'y a pas de LED « ${PySim.versTexte(couleur)} ». Choisis "rouge", "jaune" ou "verte".`, l);
      robot.leds[couleur] = !!allumee;
    });
    def('eteindre_leds', [], function* () { for (const c in robot.leds) robot.leds[c] = false; });
    function* bip(frequence, duree, l) {
      let f = frequence;
      if (typeof f === 'string') {
        if (!(f in NOTES)) erreur(`Je ne connais pas la note « ${f} ». Notes : do, re, mi, fa, sol, la, si, do2.`, l);
        f = NOTES[f];
      }
      f = nombre(f, 'La fréquence', l);
      if (robot.mg === 0 && robot.md === 0 && etat.parcouru > 5) etat.bipsApresArret++;
      sonner(f);
      yield nombre(duree, 'La durée', l);
      robot.son = 0; couperSon();
    }
    def('bip', [['frequence', 880], ['duree', 0.15]], function* ({ frequence, duree }, l) { yield* bip(frequence, duree, l); });
    def('melodie', [['notes'], ['duree', 0.2]], function* ({ notes, duree }, l) {
      if (!Array.isArray(notes)) erreur('melodie() attend une liste de notes, par exemple ["do", "mi", "sol"].', l);
      for (const n of notes) { yield* bip(n, duree, l); yield 0.03; }
    });
    def('bouton_appuye', [], function* () { return boutonEnfonce; });
    def('attendre_bouton', [], function* () {
      while (!boutonEnfonce) yield 0.01;
      yield 0.03;
      while (boutonEnfonce) yield 0.01;
      yield 0.03;
    });
    def('tout_arreter', [], function* () {
      robot.mg = 0; robot.md = 0;
      for (const c in robot.leds) robot.leds[c] = false;
      robot.son = 0; couperSon();
      robot.servoCible = 90;
    });
    // module time (sleep) pour le code MicroPython classique
    const time = new Map();
    time.set('sleep', new Integree('sleep', function* ([s]) { yield s; }));
    time.set('sleep_ms', new Integree('sleep_ms', function* ([s]) { yield s / 1000; }));
    time.set('sleep_us', new Integree('sleep_us', function* ([s]) { yield s / 1e6; }));
    time.set('ticks_ms', new Integree('ticks_ms', function* () { return Math.floor(tSim * 1000); }));
    time.set('time', new Integree('time', function* () { return tSim; }));
    m.set('time', { module: time });
    m.set('NOTES', new Map(Object.entries(NOTES)));
    return m;
  }

  /* ---------- Exécution ---------- */
  function codeActuel() {
    if (mode === 'python') return codeTexte;
    const r = versPython(editeur.prog);
    carteLignes = r.carte;
    return r.code;
  }

  function lancer() {
    initAudio();
    if (audio && audio.state === 'suspended') audio.resume();
    if (enMarche) { arreter('Programme arrêté.'); return; }
    viderConsole();
    chargerMondeSiBesoin();
    replacerRobot();
    const code = codeActuel();
    try {
      const interp = new PySim.Interpreteur(code, fonctionsRobot(ecrireConsole));
      prog = { interp, gen: interp.executer(), reveil: 0, fini: false };
    } catch (e) {
      afficherErreur(e);
      return;
    }
    if (mode === 'blocs' && !editeur.prog.length) {
      ecrireConsole('Le programme est vide : ajoute des blocs !\n', 'info');
      prog = null;
      return;
    }
    enMarche = true;
    majBoutons();
    $('#resultat').hidden = true;
    dernier = performance.now();
    requestAnimationFrame(boucle);
  }

  function chargerMondeSiBesoin() {
    // le puits change de place à chaque essai
    if (defi.id === 'puits') chargerMonde();
  }

  function arreter(message, type) {
    enMarche = false;
    if (prog) prog.fini = true;
    robot.son = 0;
    couperSon();
    editeur.marquerActif(null);
    marquerLigne(null);
    if (message) ecrireConsole(message + '\n', type || 'info');
    majBoutons();
    dessiner();
  }

  let dernier = 0;
  function boucle(maintenant) {
    if (!enMarche) return;
    const dt = Math.min(0.05, (maintenant - dernier) / 1000);
    dernier = maintenant;
    const cible = tSim + dt * vitesse;
    try {
      while (tSim < cible && enMarche) {
        if (prog && !prog.fini) {
          let garde = 0;
          while (prog.reveil <= tSim && !prog.fini) {
            const r = prog.gen.next();
            if (r.done) { prog.fini = true; finDepuis = tSim; break; }
            prog.reveil += r.value;
            if (++garde > 20000) { prog.reveil = tSim + PAS; break; }
          }
        }
        physique(PAS);
        tSim += PAS;
        verifierDefi();
        if (prog && prog.fini && enMarche) {
          const bouge = robot.mg !== 0 || robot.md !== 0;
          const attente = tSim - finDepuis;
          if (!bouge && attente > 0.6 && !reussi) { arreter('Programme terminé.'); break; }
          if (bouge && attente > 6) {
            robot.mg = 0; robot.md = 0;
            arreter('Programme terminé, mais les moteurs tournaient encore. Sur le vrai robot, ajoute un bloc « stop » à la fin !', 'attention');
            break;
          }
          if (reussi && attente > 0.6) { arreter(); break; }
        }
        if (reussi && tSim - reussi > 1.5) { robot.mg = 0; robot.md = 0; arreter('Bravo ! Simulation arrêtée.', 'ok'); break; }
      }
    } catch (e) {
      afficherErreur(e);
      arreter();
      return;
    }
    // bloc ou ligne en cours
    if (prog && !prog.fini) {
      const l = prog.interp.ligne;
      if (mode === 'blocs') editeur.marquerActif(carteLignes[l] || null);
      else marquerLigne(l);
    }
    dessiner();
    majCapteurs();
    if (enMarche) requestAnimationFrame(boucle);
  }

  function verifierDefi() {
    if (reussi || !defi.verifier || defi.libre) return;
    if (defi.verifier(etat)) {
      reussi = tSim || 0.001;
      let etoiles = 1;
      if (etat.bosses === 0) etoiles++;
      const n = prog ? prog.interp.nbInstructions : 99;
      if (n <= defi.par) etoiles++;
      const avant = sauvegarde.etoiles[defi.id] || 0;
      sauvegarde.etoiles[defi.id] = Math.max(avant, etoiles);
      enregistrer();
      majListeDefis();
      const res = $('#resultat');
      res.hidden = false;
      res.className = 'resultat ok';
      res.innerHTML = `<b>Bravo, défi réussi !</b> <span class="etoiles" aria-label="${etoiles} étoile(s) sur 3">${'★'.repeat(etoiles)}${'☆'.repeat(3 - etoiles)}</span>
        <small>${etoiles < 3 ? (etat.bosses ? 'Une étoile de plus sans aucun choc. ' : '') + (n > defi.par ? `Encore une étoile si ton programme tient en ${defi.par} instruction${defi.par > 1 ? 's' : ''} ou moins (le tien en a ${n}).` : '') : 'Trois étoiles : programme parfait !'}</small>`;
      ecrireConsole('★ Défi réussi !\n', 'ok');
      if (audio && sonActif) jouerVictoire();
    } else if (defi.echec) {
      const msg = defi.echec(etat);
      const res = $('#resultat');
      if (msg && res.dataset.msg !== msg) {
        res.hidden = false;
        res.className = 'resultat non';
        res.textContent = msg;
        res.dataset.msg = msg;
      } else if (!msg && res.classList.contains('non')) { res.hidden = true; res.dataset.msg = ''; }
    }
  }
  function jouerVictoire() {
    [523, 659, 784, 1047].forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'triangle'; o.frequency.value = f; g.gain.value = 0.07;
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + i * 0.12); o.stop(audio.currentTime + i * 0.12 + 0.11);
    });
  }

  /* ---------- Dessin de la scène ---------- */
  function ajusterCanvas() {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.width * HAUTEUR / LARGEUR * dpr);
    dessiner();
  }

  function dessiner() {
    if (!monde) return;
    const s = canvas.width / LARGEUR;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    // sol
    ctx.fillStyle = monde.sol === 'terre' ? '#d8b07c' : '#f6ecd2';
    ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
    if (monde.routes) {
      ctx.fillStyle = '#6b6f72';
      ctx.fillRect(0, 60, LARGEUR, 40); ctx.fillRect(100, 0, 40, HAUTEUR);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(0, 80); ctx.lineTo(95, 80); ctx.moveTo(145, 80); ctx.lineTo(LARGEUR, 80);
      ctx.moveTo(120, 0); ctx.lineTo(120, 55); ctx.moveTo(120, 105); ctx.lineTo(120, HAUTEUR); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (monde.sol === 'terre') {
      ctx.strokeStyle = 'rgba(120,80,40,.25)'; ctx.lineWidth = 3;
      for (let y = 10; y < HAUTEUR; y += 14) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(LARGEUR, y + 4); ctx.stroke(); }
    }
    // quadrillage de 20 cm
    ctx.strokeStyle = monde.sol === 'terre' ? 'rgba(60,40,20,.18)' : 'rgba(19,35,26,.10)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    for (let x = 20; x < LARGEUR; x += 20) { ctx.moveTo(x, 0); ctx.lineTo(x, HAUTEUR); }
    for (let y = 20; y < HAUTEUR; y += 20) { ctx.moveTo(0, y); ctx.lineTo(LARGEUR, y); }
    ctx.stroke();
    tracerLignes(ctx, '#13231a');
    // zones
    for (const z of monde.zones) {
      const vu = etat.zonesVisitees.has(z.id);
      ctx.fillStyle = z.couleur === 'vert' ? 'rgba(0,133,63,.18)' : vu ? 'rgba(0,133,63,.22)' : 'rgba(253,216,53,.45)';
      ctx.strokeStyle = z.couleur === 'vert' || vu ? '#00853f' : '#b38f00';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2.5, 2]);
      ctx.beginPath();
      if (z.rond) ctx.arc(z.x + z.w / 2, z.y + z.h / 2, z.w / 2, 0, Math.PI * 2);
      else ctx.rect(z.x, z.y, z.w, z.h);
      ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
      emoji(z.emoji, z.x + z.w / 2, z.y + z.h / 2 - (z.label ? 3 : 0), z.rond ? 11 : 14);
      if (z.label) etiquette(z.label, z.x + z.w / 2, z.y + z.h - 4);
      if (vu && z.rond && z.id !== 'depart') emoji('✅', z.x + z.w - 2, z.y + 2, 7);
    }
    // décor
    for (const d of monde.decor) {
      emoji(d.emoji, d.x, d.y, d.taille || 14);
      if (d.label) etiquette(d.label, d.x, d.y + (d.taille || 14) / 2 + 5);
    }
    // obstacles
    for (const m of monde.murs) dessinerMur(m);
    // trace
    ctx.strokeStyle = 'rgba(0,133,63,.55)';
    ctx.lineWidth = 0.8;
    ctx.setLineDash([1.5, 1.5]);
    ctx.beginPath();
    robot.trace.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.setLineDash([]);
    // tir ultrason
    if (robot.rayon && tSim - robot.rayon.t < 0.3) {
      ctx.strokeStyle = 'rgba(227,27,35,.55)';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(robot.rayon.sx, robot.rayon.sy); ctx.lineTo(robot.rayon.x, robot.rayon.y); ctx.stroke();
      if (robot.rayon.d <= PORTEE) { ctx.fillStyle = '#e31b23'; ctx.beginPath(); ctx.arc(robot.rayon.x, robot.rayon.y, 1.3, 0, 7); ctx.fill(); }
    }
    if (defi.id === 'poubelle') dessinerPoubelle();
    const nuit = 1 - lumiereActuelle() / 100;
    if (nuit > 0.05) { ctx.fillStyle = `rgba(10,20,60,${(nuit * 0.55).toFixed(3)})`; ctx.fillRect(0, 0, LARGEUR, HAUTEUR); }
    if (robot.leds.jaune && nuit > 0.3) {
      const g = ctx.createRadialGradient(robot.x, robot.y, 2, robot.x, robot.y, 45);
      g.addColorStop(0, 'rgba(255,220,90,.55)'); g.addColorStop(1, 'rgba(255,220,90,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(robot.x, robot.y, 45, 0, 7); ctx.fill();
    }
    dessinerRobot();
  }

  function dessinerPoubelle() {
    const x = 60, y = 112;
    ctx.fillStyle = '#4a7a5a'; ctx.strokeStyle = '#13231a'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(x - 12, y); ctx.lineTo(x + 12, y); ctx.lineTo(x + 9, y + 30); ctx.lineTo(x - 9, y + 30); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.save();
    ctx.translate(x - 13, y - 1);
    ctx.rotate(-robot.servo / 2 * DEG);
    ctx.fillStyle = '#2f5e40'; ctx.fillRect(0, -3, 26, 3); ctx.strokeRect(0, -3, 26, 3);
    ctx.restore();
    etiquette(robot.servo > 90 ? 'Couvercle ouvert' : 'Couvercle fermé', x, y + 36);
  }

  function emoji(e, x, y, taille) {
    if (!e) return;
    ctx.font = `${taille}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(e, x, y);
  }
  function etiquette(t, x, y) {
    ctx.font = '700 5px "Nunito Sans",system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(t).width + 4;
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fillRect(x - w / 2, y - 3.5, w, 7);
    ctx.fillStyle = '#13231a';
    ctx.fillText(t, x, y + 0.3);
  }

  function dessinerMur(m) {
    const st = m.style || 'caisse';
    if (st === 'maison') {
      ctx.fillStyle = '#d7826a'; ctx.fillRect(m.x, m.y, m.w, m.h);
      ctx.strokeStyle = '#8c4a35'; ctx.lineWidth = 1; ctx.strokeRect(m.x + 0.5, m.y + 0.5, m.w - 1, m.h - 1);
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      for (let x = m.x + 6; x < m.x + m.w - 6; x += 14) for (let y = m.y + 6; y < m.y + m.h - 6; y += 14) ctx.fillRect(x, y, 6, 6);
    } else if (st === 'puits') {
      ctx.fillStyle = '#8f9499'; ctx.fillRect(m.x, m.y, m.w, m.h);
      ctx.strokeStyle = '#5c6166'; ctx.lineWidth = 1; ctx.strokeRect(m.x + 0.5, m.y + 0.5, m.w - 1, m.h - 1);
      ctx.fillStyle = '#2b6cb0';
      ctx.beginPath(); ctx.ellipse(m.x + m.w / 2, m.y + m.h / 2, m.w / 2 - 5, m.h / 2 - 6, 0, 0, 7); ctx.fill();
    } else if (st === 'main') {
      ctx.fillStyle = 'rgba(141,85,36,.25)'; ctx.fillRect(m.x, m.y, m.w, m.h);
      emoji('✋', m.x + m.w / 2, m.y + m.h / 2, 18);
      return;
    } else if (st === 'banc') {
      ctx.fillStyle = '#9a6a3a'; ctx.fillRect(m.x, m.y, m.w, m.h);
      ctx.strokeStyle = '#6e4724'; ctx.lineWidth = 0.6;
      for (let y = m.y + 4; y < m.y + m.h; y += 4) { ctx.beginPath(); ctx.moveTo(m.x, y); ctx.lineTo(m.x + m.w, y); ctx.stroke(); }
    } else if (st === 'bidon') {
      ctx.fillStyle = '#2f80c0'; ctx.beginPath(); ctx.arc(m.x + m.w / 2, m.y + m.h / 2, m.w / 2, 0, 7); ctx.fill();
      ctx.strokeStyle = '#1d5a8a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(m.x + m.w / 2, m.y + m.h / 2, m.w / 2 - 3, 0, 7); ctx.stroke();
    } else if (st === 'arbre') {
      ctx.fillStyle = '#2e7d32'; ctx.beginPath(); ctx.arc(m.x + m.w / 2, m.y + m.h / 2, m.w / 2 + 3, 0, 7); ctx.fill();
      ctx.fillStyle = '#6d4c2f'; ctx.fillRect(m.x + 3, m.y + 3, m.w - 6, m.h - 6);
    } else {
      ctx.fillStyle = '#c8a26b'; ctx.fillRect(m.x, m.y, m.w, m.h);
      ctx.strokeStyle = '#8a6a3c'; ctx.lineWidth = 0.8; ctx.strokeRect(m.x + 0.5, m.y + 0.5, m.w - 1, m.h - 1);
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x + m.w, m.y + m.h); ctx.moveTo(m.x + m.w, m.y); ctx.lineTo(m.x, m.y + m.h); ctx.stroke();
    }
    if (m.label) etiquette(m.label, m.x + m.w / 2, m.y + m.h / 2);
  }

  function dessinerRobot() {
    const r = robot;
    ctx.save();
    let tremble = r.choc > 0 ? Math.sin(tSim * 90) * 0.8 : 0;
    ctx.translate(r.x + tremble, r.y);
    ctx.rotate(r.a);
    // ombre
    ctx.fillStyle = 'rgba(0,0,0,.15)';
    arrondi(-8, -7.5, 18, 16, 4); ctx.fill();
    // roues
    ctx.fillStyle = '#1d1d1d';
    ctx.fillRect(-5.5, -9, 8, 3); ctx.fillRect(-5.5, 6, 8, 3);
    // châssis
    ctx.fillStyle = r.choc > 0 ? '#ff6b6b' : '#fdd835';
    ctx.strokeStyle = '#13231a'; ctx.lineWidth = 0.8;
    arrondi(-9, -6.5, 17, 13, 3.5); ctx.fill(); ctx.stroke();
    // capteurs de ligne (dessous, devant)
    const cl = capteursLigne();
    ctx.fillStyle = cl.g ? '#e31b23' : '#9aa5a0'; ctx.beginPath(); ctx.arc(LIGNE_AVANT, -LIGNE_COTE, 0.9, 0, 7); ctx.fill();
    ctx.fillStyle = cl.d ? '#e31b23' : '#9aa5a0'; ctx.beginPath(); ctx.arc(LIGNE_AVANT, LIGNE_COTE, 0.9, 0, 7); ctx.fill();
    // LED (arrière)
    [['rouge', '#ff2d2d', -3.2], ['jaune', '#ffd400', 0], ['verte', '#2bdc6b', 3.2]].forEach(([c, coul, y]) => {
      if (r.leds[c]) {
        ctx.fillStyle = coul + '66'; ctx.beginPath(); ctx.arc(-6, y, 2.8, 0, 7); ctx.fill();
      }
      ctx.fillStyle = r.leds[c] ? coul : '#5a5a5a';
      ctx.beginPath(); ctx.arc(-6, y, 1.3, 0, 7); ctx.fill();
    });
    // tête : servo + capteur ultrason
    ctx.save();
    ctx.translate(3.5, 0);
    if (!defi.capteurFixe) ctx.rotate(-(r.servo - 90) * DEG);
    ctx.fillStyle = '#2563c9';
    ctx.fillRect(1.5, -5, 3, 10);
    ctx.fillStyle = '#d9dde0'; ctx.strokeStyle = '#555'; ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.arc(4.8, -2.6, 1.7, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(4.8, 2.6, 1.7, 0, 7); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#13231a'; ctx.beginPath(); ctx.arc(3.5, 0, 1.2, 0, 7); ctx.fill();
    ctx.restore();
    // son
    if (r.son) {
      emoji('🎵', r.x + 10, r.y - 11, 8);
    }
  }
  function arrondi(x, y, w, h, rr) {
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /* ---------- Panneau des capteurs ---------- */
  function majCapteurs() {
    if (!robot) return;
    const d = mesurerDistance().d;
    const cl = capteursLigne();
    $('#c-distance').textContent = d > PORTEE ? '999 (rien)' : Math.round(d) + ' cm';
    $('#c-ligne').textContent = `${cl.g ? 'noir' : 'blanc'} | ${cl.d ? 'noir' : 'blanc'}`;
    $('#c-moteurs').textContent = `${robot.mg} | ${robot.md}`;
    $('#c-servo').textContent = Math.round(robot.servo) + '°';
    const L = Math.round(lumiereActuelle());
    $('#c-lumiere').textContent = L + (L < 20 ? ' 🌙' : L > 60 ? ' ☀️' : '');
    const curseur = $('#curseur-lumiere');
    curseur.disabled = !!(defi && defi.lumiere);
    if (curseur.disabled) curseur.value = L;
    for (const c of ['rouge', 'jaune', 'verte']) $('#c-led-' + c).classList.toggle('on', robot.leds[c]);
    $('#c-temps').textContent = tSim.toFixed(1) + ' s';
    if (defi && defi.id === 'fontaine') $('#c-extra').textContent = `Seaux comptés par la fontaine : ${etat.appuisBouton}`;
    else if (defi && defi.id === 'lampe') $('#c-extra').textContent = `Bonnes réactions de la lampe : ${etat.lampeReussites} / 3`;
    else if (defi && defi.id === 'poubelle') $('#c-extra').textContent = `Ouvertures réussies : ${etat.poubelleReussites} / 3`;
    else if (defi && defi.id === 'balayeur') $('#c-extra').textContent = `${Math.min(30, etat.tempsProgramme).toFixed(0)} s / 30 s · ${Math.round(etat.parcouru)} cm / 300 cm · chocs : ${etat.bosses}`;
    else $('#c-extra').textContent = etat.bosses ? `Chocs : ${etat.bosses}` : '';
  }

  /* ---------- Console ---------- */
  function viderConsole() { $('#console').textContent = ''; }
  function ecrireConsole(t, type) {
    const c = $('#console');
    const s = document.createElement('span');
    if (type) s.className = type;
    s.textContent = t;
    c.appendChild(s);
    while (c.childNodes.length > 400) c.removeChild(c.firstChild);
    c.scrollTop = c.scrollHeight;
  }
  function afficherErreur(e) {
    if (e instanceof PySim.PyErreur) {
      const bloc = mode === 'blocs' && carteLignes[e.ligne];
      ecrireConsole(`Erreur ligne ${e.ligne} : ${e.message}\n`, 'erreur');
      if (bloc) editeur.marquerActif(bloc);
      else marquerLigne(e.ligne, true);
    } else {
      ecrireConsole('Erreur inattendue du simulateur : ' + e.message + '\n', 'erreur');
      console.error(e);
    }
  }

  /* ---------- Mode Python ---------- */
  const zoneCode = $('#code');
  const numeros = $('#numeros');
  function majNumeros() {
    const n = zoneCode.value.split('\n').length;
    let h = '';
    for (let i = 1; i <= n; i++) h += `<span data-l="${i}">${i}</span>`;
    numeros.innerHTML = h;
    numeros.scrollTop = zoneCode.scrollTop;
  }
  function marquerLigne(l, erreur) {
    for (const el of numeros.querySelectorAll('.actif, .err')) el.classList.remove('actif', 'err');
    if (!l || mode !== 'python') return;
    const el = numeros.querySelector(`[data-l="${l}"]`);
    if (el) el.classList.add(erreur ? 'err' : 'actif');
  }
  zoneCode.addEventListener('input', () => { codeTexte = zoneCode.value; majNumeros(); sauverDefi(); });
  zoneCode.addEventListener('scroll', () => { numeros.scrollTop = zoneCode.scrollTop; });
  zoneCode.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const { selectionStart: a, selectionEnd: b, value: v } = zoneCode;
      zoneCode.value = v.slice(0, a) + '    ' + v.slice(b);
      zoneCode.selectionStart = zoneCode.selectionEnd = a + 4;
      zoneCode.dispatchEvent(new Event('input'));
    } else if (e.key === 'Enter') {
      // garder le décalage de la ligne précédente (+4 après « : »)
      const { selectionStart: a, value: v } = zoneCode;
      const debut = v.lastIndexOf('\n', a - 1) + 1;
      const ligne = v.slice(debut, a);
      let ind = /^ */.exec(ligne)[0];
      if (/:\s*$/.test(ligne)) ind += '    ';
      e.preventDefault();
      zoneCode.value = v.slice(0, a) + '\n' + ind + v.slice(zoneCode.selectionEnd);
      zoneCode.selectionStart = zoneCode.selectionEnd = a + 1 + ind.length;
      zoneCode.dispatchEvent(new Event('input'));
    }
  });

  function changerMode(m) {
    mode = m;
    $('#panneau-blocs').hidden = m !== 'blocs';
    $('#panneau-python').hidden = m !== 'python';
    $('#onglet-blocs').setAttribute('aria-selected', m === 'blocs');
    $('#onglet-python').setAttribute('aria-selected', m === 'python');
    document.body.classList.toggle('mode-python', m === 'python');
    if (m === 'python') {
      if (!codeTexte.trim()) codeTexte = versPython(editeur.prog).code;
      zoneCode.value = codeTexte;
      majNumeros();
    }
    majApercu();
    sauverDefi();
  }

  function majApercu() {
    const r = versPython(editeur.prog);
    $('#apercu').textContent = r.code;
    $('#compte-blocs').textContent = editeur.nbBlocs() + ' bloc' + (editeur.nbBlocs() > 1 ? 's' : '');
  }

  function telecharger(nom, contenu) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([contenu], { type: 'text/x-python' }));
    a.download = nom;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---------- Défis ---------- */
  function majListeDefis() {
    const sel = $('#choix-defi');
    sel.innerHTML = '';
    DEFIS.forEach((d, i) => {
      const o = document.createElement('option');
      o.value = d.id;
      const e = sauvegarde.etoiles[d.id] || 0;
      o.textContent = `${d.libre ? '🧪' : (i + 1) + '.'} ${d.titre}${d.libre ? '' : '  ' + '★'.repeat(e) + '☆'.repeat(3 - e)}`;
      sel.appendChild(o);
    });
    if (defi) sel.value = defi.id;
  }

  function sauverDefi() {
    if (!defi) return;
    sauvegarde.defis[defi.id] = { blocs: editeur.prog, code: codeTexte, mode };
    sauvegarde.dernier = defi.id;
    enregistrer();
  }

  function choisirDefi(id) {
    if (enMarche) arreter();
    defi = DEFIS.find(d => d.id === id) || DEFIS[0];
    const s = sauvegarde.defis[defi.id] || {};
    editeur.charger(s.blocs || []);
    codeTexte = s.code || '';
    $('#d-titre').textContent = defi.titre;
    $('#d-seance').textContent = `${defi.seance} · ${defi.notion}`;
    $('#d-histoire').textContent = defi.histoire;
    $('#d-objectif').textContent = defi.objectif;
    $('#d-astuce').textContent = defi.astuce;
    $('#d-solution').textContent = defi.solution ? 'from codebirama import *\n\n' + defi.solution + '\n' : '';
    $('#solution').hidden = !defi.solution;
    $('#zone-bouton').classList.toggle('mis-en-avant', !!defi.bouton);
    $('#resultat').hidden = true;
    $('#resultat').dataset.msg = '';
    $('#scene').classList.toggle('editable', !!defi.libre);
    chargerMonde();
    changerMode(s.mode || 'blocs');
    viderConsole();
    ecrireConsole(defi.libre ? 'Bac à sable : clique sur le sol pour poser une caisse.\n' : 'Construis ton programme puis appuie sur « Lancer ».\n', 'info');
    majListeDefis();
    majCapteurs();
    ajusterCanvas();
    sauvegarde.dernier = defi.id;
    enregistrer();
    if (location.hash.slice(1) !== defi.id) history.replaceState(null, '', '#' + defi.id);
  }

  /* ---------- Boutons ---------- */
  function majBoutons() {
    const b = $('#lancer');
    b.textContent = enMarche ? '■ Arrêter' : '▶ Lancer';
    b.classList.toggle('stop', enMarche);
    b.setAttribute('aria-pressed', enMarche);
  }

  const editeur = new Editeur($('#palette'), $('#programme'), () => {
    majApercu();
    if (mode === 'blocs') codeTexte = '';
    sauverDefi();
  });

  $('#lancer').addEventListener('click', lancer);
  $('#replacer').addEventListener('click', () => {
    if (enMarche) arreter();
    chargerMonde();
    $('#resultat').hidden = true;
    majCapteurs();
    dessiner();
  });
  $('#vitesse').addEventListener('change', e => { vitesse = parseFloat(e.target.value); });
  $('#son').addEventListener('click', e => {
    sonActif = !sonActif;
    e.currentTarget.setAttribute('aria-pressed', sonActif);
    e.currentTarget.textContent = sonActif ? '🔊 Son' : '🔇 Son';
    if (!sonActif) couperSon();
  });
  const bouton = $('#bouton-robot');
  const appuyer = e => {
    e.preventDefault();
    if (!boutonEnfonce && enMarche) etat.appuisBouton++;
    boutonEnfonce = true; bouton.classList.add('appuye');
  };
  const relacher = () => { boutonEnfonce = false; bouton.classList.remove('appuye'); };
  $('#curseur-lumiere').addEventListener('input', e => { lumiereManuelle = +e.target.value; majCapteurs(); dessiner(); });
  bouton.addEventListener('pointerdown', appuyer);
  bouton.addEventListener('pointerup', relacher);
  bouton.addEventListener('pointerleave', relacher);
  bouton.addEventListener('pointercancel', relacher);
  bouton.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) appuyer(e); });
  bouton.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') relacher(); });

  $('#choix-defi').addEventListener('change', e => choisirDefi(e.target.value));
  $('#precedent').addEventListener('click', () => { const i = DEFIS.indexOf(defi); choisirDefi(DEFIS[(i + DEFIS.length - 1) % DEFIS.length].id); });
  $('#suivant').addEventListener('click', () => { const i = DEFIS.indexOf(defi); choisirDefi(DEFIS[(i + 1) % DEFIS.length].id); });
  $('#onglet-blocs').addEventListener('click', () => {
    if (mode === 'blocs') return;
    const b = $('#onglet-blocs');
    const genere = versPython(editeur.prog).code;
    if (codeTexte.trim() && codeTexte !== genere && !b.dataset.confirme) {
      b.dataset.confirme = '1';
      $('#avert-blocs').hidden = false;
      setTimeout(() => { delete b.dataset.confirme; $('#avert-blocs').hidden = true; }, 5000);
      return;
    }
    delete b.dataset.confirme;
    $('#avert-blocs').hidden = true;
    codeTexte = '';
    changerMode('blocs');
  });
  $('#onglet-python').addEventListener('click', () => changerMode('python'));
  $('#annuler').addEventListener('click', () => editeur.annuler());
  $('#effacer').addEventListener('click', e => {
    const b = e.currentTarget;
    if (!b.dataset.confirme) {
      b.dataset.confirme = '1'; b.textContent = 'Sûr ? Toucher encore';
      setTimeout(() => { delete b.dataset.confirme; b.textContent = 'Tout effacer'; }, 3000);
      return;
    }
    delete b.dataset.confirme; b.textContent = 'Tout effacer';
    editeur.toutEffacer();
  });
  $('#ecrire-python').addEventListener('click', () => changerMode('python'));
  const telechargerMain = () => telecharger('main.py', mode === 'python' ? codeTexte : versPython(editeur.prog).code);
  $('#telecharger').addEventListener('click', telechargerMain);
  $('#telecharger2').addEventListener('click', telechargerMain);
  $('#copier').addEventListener('click', async e => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(versPython(editeur.prog).code); b.textContent = 'Copié !'; }
    catch (err) { b.textContent = 'Sélectionne le texte'; }
    setTimeout(() => { b.textContent = 'Copier'; }, 2000);
  });
  $('#ouvrir').addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then(t => {
      codeTexte = t;
      changerMode('python');
      zoneCode.value = t; majNumeros(); sauverDefi();
      ecrireConsole(`Fichier « ${f.name} » ouvert.\n`, 'info');
    });
    e.target.value = '';
  });
  $('#exemple-main').addEventListener('click', () => {
    codeTexte = EXEMPLE_MAIN;
    changerMode('python');
    zoneCode.value = codeTexte; majNumeros(); sauverDefi();
  });
  $('#voir-solution').addEventListener('click', () => {
    codeTexte = $('#d-solution').textContent;
    changerMode('python');
    zoneCode.value = codeTexte; majNumeros(); sauverDefi();
  });

  // Bac à sable : poser / enlever des caisses
  canvas.addEventListener('click', e => {
    if (!defi.libre || enMarche) return;
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * LARGEUR, y = (e.clientY - r.top) / r.height * HAUTEUR;
    const i = monde.murs.findIndex(m => x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h);
    if (i >= 0) monde.murs.splice(i, 1);
    else {
      const c = { x: Math.floor(x / 20) * 20, y: Math.floor(y / 20) * 20, w: 20, h: 20, style: 'caisse' };
      c.x0 = c.x; c.y0 = c.y;
      const tmp = monde.murs; monde.murs = [c];
      const gene = collision(robot.x, robot.y);
      monde.murs = tmp;
      if (gene) return;
      monde.murs.push(c);
    }
    sauvegarde.caisses = monde.murs.map(({ x, y, w, h, style }) => ({ x, y, w, h, style }));
    enregistrer();
    dessiner();
    majCapteurs();
  });

  window.addEventListener('resize', ajusterCanvas);

  const EXEMPLE_MAIN = `from codebirama import *

# Programme « obstacle » du vrai robot Codebirama (main.py)
# Appuie sur le bouton Départ pour démarrer, et encore une fois pour arrêter.

print("Appuie sur le bouton pour démarrer")
led("jaune", True)
attendre_bouton()
led("jaune", False)
bip("la")

while True:
    if bouton_appuye():
        tout_arreter()
        print("Arrêt")
        break

    d = distance()
    if d > 25:
        led("verte", True)
        led("rouge", False)
        avancer(60)
    else:
        print("Obstacle à", d, "cm !")
        led("verte", False)
        led("rouge", True)
        stop()
        bip("do", 0.2)
        reculer(50, 0.5)
        # regarder à gauche et à droite avec le servo
        servo(160)
        attendre(0.4)
        d_gauche = distance()
        servo(20)
        attendre(0.4)
        d_droite = distance()
        servo(90)
        if d_gauche > d_droite:
            print("Je tourne à gauche")
            tourner_gauche(50, 0.5)
        else:
            print("Je tourne à droite")
            tourner_droite(50, 0.5)
    attendre(0.05)
`;

  /* ---------- Démarrage ---------- */
  majListeDefis();
  const depart = location.hash.slice(1);
  choisirDefi(DEFIS.some(d => d.id === depart) ? depart : (sauvegarde.dernier || DEFIS[0].id));
  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (id !== defi.id && DEFIS.some(d => d.id === id)) choisirDefi(id);
  });

  // pour les tests automatiques
  window.CodebiramaSim = { etat: () => ({ robot, etat, tSim, enMarche, reussi, mode }), lancer, choisirDefi, editeur, versPython };
})();
