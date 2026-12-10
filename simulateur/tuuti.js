/* Codebirama Tuuti — mode grille du simulateur pour les 4–7 ans.
   Le robot avance case par case sur un tapis de 6 × 6 cases de 20 cm. On le programme avec des cartes :
   flèches, « répéter » et « si feu rouge ». Pas de lecture nécessaire : tout passe par les images.
   Ce fichier construit lui-même son interface dans <section id="tuuti"> et gère le choix du mode. */
(function () {
  'use strict';

  const DEFIS = window.DEFIS_TUUTI || [];
  const N = 6;                                   // tapis 6 × 6
  const DIRS = ['N', 'E', 'S', 'O'];
  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  const MAX_CARTES = 24;
  const CARTES = {
    av: { icone: '⬆', nom: 'Avancer d\'une case', couleur: 'bleu' },
    re: { icone: '⬇', nom: 'Reculer d\'une case', couleur: 'bleu' },
    g: { icone: '↶', nom: 'Tourner à gauche', couleur: 'violet' },
    d: { icone: '↷', nom: 'Tourner à droite', couleur: 'violet' },
    rep: { icone: '🔁', nom: 'Répéter', couleur: 'orange' },
    feu: { icone: '🚦', nom: 'Si feu rouge : attendre le vert', couleur: 'rouge' },
  };
  const ROBOT_SVG = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 1 L26 8 H14 Z" fill="#e31b23"/><rect x="6" y="10" width="28" height="24" rx="8" fill="#fdd835" stroke="#13231a" stroke-width="2"/><circle cx="15" cy="21" r="5" fill="#fff" stroke="#13231a" stroke-width="2.5"/><circle cx="25" cy="21" r="5" fill="#fff" stroke="#13231a" stroke-width="2.5"/><circle cx="15" cy="20" r="2" fill="#13231a"/><circle cx="25" cy="20" r="2" fill="#13231a"/><path d="M15 29 Q20 32 25 29" stroke="#13231a" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';

  const section = document.getElementById('tuuti');
  if (!section || !DEFIS.length) return;
  const hashInitial = location.hash.slice(1);

  /* ---------- Sauvegarde ---------- */
  const CLE = 'codebirama-tuuti-v1';
  let sauvegarde;
  try { sauvegarde = JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) { sauvegarde = {}; }
  sauvegarde.progs = sauvegarde.progs || {};
  sauvegarde.etoiles = sauvegarde.etoiles || {};
  const enregistrer = () => { try { localStorage.setItem(CLE, JSON.stringify(sauvegarde)); } catch (e) { /* stockage plein */ } };

  /* ---------- Interface ---------- */
  section.innerHTML = `
<div class="sim-defi">
  <div class="defi-nav">
    <button type="button" class="petit" id="t-precedent" aria-label="Défi précédent">◀</button>
    <label class="visually-hidden" for="t-choix">Choisir un défi Tuuti</label>
    <select id="t-choix"></select>
    <button type="button" class="petit" id="t-suivant" aria-label="Défi suivant">▶</button>
  </div>
  <div class="defi-texte">
    <p class="defi-seance" id="t-seance"></p>
    <h1 id="t-titre"></h1>
    <p id="t-histoire"></p>
    <p class="objectif"><b>Objectif :</b> <span id="t-objectif"></span></p>
    <details><summary>💡 Un indice</summary><p id="t-astuce"></p></details>
    <details id="t-solution-zone" hidden><summary>Pour l'enseignant : une solution</summary><pre id="t-solution"></pre></details>
  </div>
</div>
<div class="t-grille">
  <div class="t-scene">
    <div class="t-tapis-cadre"><div id="t-tapis" class="t-tapis" role="img"></div></div>
    <div id="t-resultat" class="resultat" role="status" hidden></div>
    <p class="t-note">Une case = 20 cm · le tapis mesure 1,20 m × 1,20 m · le vrai robot Tuuti se programme avec ses boutons, comme ici.</p>
  </div>
  <div class="t-commande">
    <h2>Les cartes</h2>
    <div class="t-pave" id="t-pave">
      ${Object.entries(CARTES).map(([k, c]) => `<button type="button" class="t-carte ${c.couleur}" data-carte="${k}" aria-label="${c.nom}" title="${c.nom}"><span>${c.icone}</span><small>${{ av: 'avancer', re: 'reculer', g: 'gauche', d: 'droite', rep: 'répéter', feu: 'si feu rouge' }[k]}</small></button>`).join('')}
    </div>
    <div class="t-titre-prog"><h2>Mon programme</h2><span id="t-compte" class="compte"></span></div>
    <div id="t-prog" class="t-prog" aria-live="polite"></div>
    <p id="t-dans-boucle" class="t-dans-boucle" hidden>Les cartes vont dans la boucle 🔁. <button type="button" class="petit" id="t-fin-boucle">✔ Fin de la boucle</button></p>
    <div class="t-actions">
      <button type="button" class="lancer" id="t-go">▶ Go</button>
      <button type="button" class="petit" id="t-replacer">↺ Replacer</button>
      <button type="button" class="petit" id="t-retirer" aria-label="Retirer la dernière carte">⌫ Retirer</button>
      <button type="button" class="petit" id="t-effacer">🗑 Tout effacer</button>
      <label class="vit">Vitesse <select id="t-vitesse"><option value="0.6">lente</option><option value="1" selected>normale</option><option value="2">rapide</option></select></label>
    </div>
  </div>
</div>
<section class="sim-aide">
  <h2>Comment jouer ?</h2>
  <div class="trois">
    <div><h3>1. Regarder</h3><p>Où est le robot ? De quel côté regarde-t-il ? Le petit triangle rouge montre son avant.</p></div>
    <div><h3>2. Poser les cartes</h3><p>Touche les cartes dans l'ordre. ⬆ avance d'une case, ↶ et ↷ tournent sur place. 🔁 répète les cartes posées dedans. 🚦 fait attendre le robot si le feu devant lui est rouge.</p></div>
    <div><h3>3. Appuyer sur Go</h3><p>La carte en cours s'éclaire. Si le robot se trompe, ce n'est pas grave : on cherche la carte qui ne va pas et on recommence.</p></div>
  </div>
  <p>Au clavier : les flèches posent les cartes, Entrée lance le robot, Retour arrière retire la dernière carte.</p>
  ${window.TUUTI_NOTE ? `<p>${window.TUUTI_NOTE}</p>` : ''}
</section>`;

  const $ = s => section.querySelector(s);
  const tapis = $('#t-tapis');
  const progEl = $('#t-prog');

  let defi = null;
  let prog = [];          // [{t:'av'} | {t:'rep', n:3, corps:[...]}]
  let cible = null;       // boucle 🔁 qui reçoit les nouvelles cartes (ou null)
  let robot = null;       // { x, y, dir }
  let feux = [];          // [{ x, y, vert, el }]
  let objets = [];        // [{ x, y, pris, el }]
  let enCours = false, arretDemande = false;
  let robotEl = null;
  let audio = null;

  /* ---------- Son ---------- */
  function bip(freq, duree = 0.09, type = 'square') {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = type; o.frequency.value = freq; g.gain.value = 0.05;
      o.connect(g).connect(audio.destination);
      o.start(); o.stop(audio.currentTime + duree);
    } catch (e) { /* pas de son */ }
  }
  const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => bip(f, 0.12), i * 130));

  /* ---------- Tapis ---------- */
  function construireTapis() {
    tapis.innerHTML = '';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const c = document.createElement('div');
      c.className = 't-case' + ((x + y) % 2 ? ' sombre' : '');
      c.dataset.x = x; c.dataset.y = y;
      tapis.appendChild(c);
    }
    const poser = (o, cls) => {
      const el = document.createElement('div');
      el.className = 't-objet ' + cls;
      el.style.setProperty('--x', o.x); el.style.setProperty('--y', o.y);
      el.innerHTML = `<span>${o.emoji || ''}</span>` + (o.label ? `<small>${o.label}</small>` : '');
      tapis.appendChild(el);
      return el;
    };
    (defi.decor || []).forEach(o => poser(o, 'decor'));
    (defi.obstacles || []).forEach(o => poser(o, 'obstacle'));
    if (defi.but) poser(defi.but, 'but');
    objets = (defi.objets || []).map(o => ({ ...o, pris: false, el: poser(o, 'ramasser') }));
    feux = (defi.feux || []).map(f => {
      const el = poser({ ...f, emoji: '' }, 'feu');
      el.innerHTML = '<i class="lampe rouge"></i><i class="lampe vert"></i>';
      return { ...f, depart: !!f.vert, el };
    });
    robotEl = document.createElement('div');
    robotEl.className = 't-robot';
    robotEl.innerHTML = ROBOT_SVG;
    tapis.appendChild(robotEl);
    const desc = [`Tapis de 6 cases sur 6. Le robot est colonne ${defi.depart.x + 1}, ligne ${defi.depart.y + 1}.`];
    if (defi.but) desc.push(`But : ${defi.but.label || 'la case'} colonne ${defi.but.x + 1}, ligne ${defi.but.y + 1}.`);
    tapis.setAttribute('aria-label', desc.join(' '));
  }

  function replacer() {
    const d = defi.depart;
    robot = { x: d.x, y: d.y, dir: DIRS.indexOf(d.dir), tours: DIRS.indexOf(d.dir) };
    objets.forEach(o => { o.pris = false; o.el.classList.remove('pris'); });
    feux.forEach(f => { f.vert = f.depart; majFeu(f); });
    robotEl.classList.remove('choc', 'attend', 'gagne');
    robotEl.style.transition = 'none';
    placerRobot();
    void robotEl.offsetWidth;
    robotEl.style.transition = '';
    marquerCarte(null);
    $('#t-resultat').hidden = true;
  }
  function placerRobot() {
    robotEl.style.setProperty('--x', robot.x);
    robotEl.style.setProperty('--y', robot.y);
    robotEl.style.setProperty('--r', robot.tours * 90 + 'deg');
  }
  function majFeu(f) { f.el.classList.toggle('est-vert', f.vert); f.el.setAttribute('aria-label', f.vert ? 'feu vert' : 'feu rouge'); }

  /* ---------- Programme (cartes) ---------- */
  const compter = liste => liste.reduce((n, c) => n + 1 + (c.corps ? compter(c.corps) : 0), 0);
  const contient = (liste, t) => liste.some(c => c.t === t || (c.corps && contient(c.corps, t)));

  function ajouter(t) {
    if (enCours) return;
    if (compter(prog) >= MAX_CARTES) { message('non', 'Le robot ne peut pas retenir plus de ' + MAX_CARTES + ' cartes.'); return; }
    if (t === 'rep') {
      if (cible) cible = null;  // pas de boucle dans une boucle : la nouvelle boucle va dans le programme
      const b = { t: 'rep', n: 2, corps: [] };
      prog.push(b);
      cible = b;
    } else (cible ? cible.corps : prog).push({ t });
    bip(660, 0.05);
    apresChangement();
  }
  function retirer() {
    if (enCours) return;
    if (cible && cible.corps.length) cible.corps.pop();
    else if (cible) { prog.splice(prog.indexOf(cible), 1); cible = null; }
    else {
      const der = prog[prog.length - 1];
      if (der && der.t === 'rep' && der.corps.length) { cible = der; der.corps.pop(); }
      else prog.pop();
    }
    apresChangement();
  }
  function apresChangement() {
    sauvegarde.progs[defi.id] = prog;
    enregistrer();
    afficherProg();
    if (!enCours) replacer();
  }

  function carteEl(c, chemin) {
    const info = CARTES[c.t];
    if (c.t !== 'rep') {
      const s = document.createElement('span');
      s.className = 't-mini ' + info.couleur;
      s.dataset.chemin = chemin;
      s.textContent = info.icone;
      s.title = info.nom;
      return s;
    }
    const b = document.createElement('div');
    b.className = 't-boucle' + (c === cible ? ' cible' : '');
    b.dataset.chemin = chemin;
    const tete = document.createElement('div');
    tete.className = 't-boucle-tete';
    const ouvrir = document.createElement('button');
    ouvrir.type = 'button'; ouvrir.className = 't-boucle-icone';
    ouvrir.textContent = '🔁';
    ouvrir.setAttribute('aria-label', c === cible ? 'Boucle ouverte : les cartes vont dedans' : 'Mettre les cartes dans cette boucle');
    ouvrir.onclick = () => { if (!enCours) { cible = cible === c ? null : c; afficherProg(); } };
    const fois = document.createElement('button');
    fois.type = 'button'; fois.className = 't-fois';
    fois.textContent = '×' + c.n;
    fois.setAttribute('aria-label', `Répéter ${c.n} fois. Toucher pour changer.`);
    fois.onclick = () => { if (!enCours) { c.n = c.n >= 6 ? 2 : c.n + 1; bip(500 + c.n * 60, 0.05); apresChangement(); } };
    tete.append(ouvrir, fois);
    const corps = document.createElement('div');
    corps.className = 't-boucle-corps';
    c.corps.forEach((e, i) => corps.appendChild(carteEl(e, chemin + '.' + i)));
    if (!c.corps.length) { const v = document.createElement('span'); v.className = 't-vide'; v.textContent = 'pose des cartes ici'; corps.appendChild(v); }
    b.append(tete, corps);
    return b;
  }
  function afficherProg() {
    progEl.innerHTML = '';
    prog.forEach((c, i) => progEl.appendChild(carteEl(c, String(i))));
    if (!prog.length) progEl.innerHTML = '<span class="t-vide">Touche une carte pour commencer.</span>';
    const n = compter(prog);
    $('#t-compte').textContent = n ? `${n} carte${n > 1 ? 's' : ''}` + (defi.par ? ` · objectif : ${defi.par} au plus` : '') : '';
    $('#t-dans-boucle').hidden = !cible;
    section.querySelector('[data-carte="rep"]').classList.toggle('discret', !!cible);
  }
  function marquerCarte(chemin) {
    progEl.querySelectorAll('.actif').forEach(e => e.classList.remove('actif'));
    if (chemin !== null) { const e = progEl.querySelector(`[data-chemin="${chemin}"]`); if (e) e.classList.add('actif'); }
  }

  /* ---------- Exécution ---------- */
  const pause = ms => new Promise(r => setTimeout(r, ms / +$('#t-vitesse').value));
  const dans = (liste, x, y) => liste.find(o => o.x === x && o.y === y);

  class Echec extends Error {}

  async function executer(liste, base) {
    for (let i = 0; i < liste.length; i++) {
      if (arretDemande) throw new Echec('');
      const c = liste[i], chemin = base ? base + '.' + i : String(i);
      if (c.t === 'rep') {
        for (let k = 0; k < c.n; k++) {
          marquerCarte(chemin);
          await pause(250);
          await executer(c.corps, chemin);
        }
        continue;
      }
      marquerCarte(chemin);
      await action(c.t);
    }
  }

  async function action(t) {
    if (t === 'g' || t === 'd') {
      robot.dir = (robot.dir + (t === 'd' ? 1 : 3)) % 4;
      robot.tours += t === 'd' ? 1 : -1;
      bip(t === 'd' ? 700 : 600);
      placerRobot();
      await pause(550);
      return;
    }
    if (t === 'feu') {
      const f = dans(feux, robot.x + DX[robot.dir], robot.y + DY[robot.dir]);
      if (f && !f.vert) {
        robotEl.classList.add('attend');
        bip(300, 0.2, 'sine');
        await pause(1300);
        f.vert = true; majFeu(f);
        bip(880, 0.1, 'sine');
        await pause(400);
        robotEl.classList.remove('attend');
      } else await pause(300);
      return;
    }
    // avancer ou reculer d'une case
    const s = t === 'av' ? 1 : -1;
    const nx = robot.x + s * DX[robot.dir], ny = robot.y + s * DY[robot.dir];
    const dehors = nx < 0 || ny < 0 || nx >= N || ny >= N;
    const obstacle = !dehors && dans(defi.obstacles || [], nx, ny);
    const feu = !dehors && dans(feux, nx, ny);
    if (dehors || obstacle) {
      robotEl.classList.add('choc');
      robotEl.style.setProperty('--cx', s * DX[robot.dir] * 18 + '%');
      robotEl.style.setProperty('--cy', s * DY[robot.dir] * 18 + '%');
      bip(110, 0.25, 'sawtooth');
      await pause(500);
      throw new Echec(dehors ? 'Oups ! Le robot allait tomber du tapis.' : `Bong ! Il y a un ${obstacle.emoji} sur cette case : le robot ne peut pas passer.`);
    }
    const quitte = dans(feux, robot.x, robot.y);
    robot.x = nx; robot.y = ny;
    bip(t === 'av' ? 520 : 400);
    placerRobot();
    if (feu && !feu.vert) {
      await pause(450);
      bip(110, 0.3, 'sawtooth');
      throw new Echec('Le robot est passé au feu rouge ! Pose la carte 🚦 juste avant le feu.');
    }
    if (quitte && quitte !== feu) { quitte.vert = false; majFeu(quitte); }  // derrière le robot, le feu repasse au rouge
    const o = objets.find(o => !o.pris && o.x === nx && o.y === ny);
    if (o) { o.pris = true; o.el.classList.add('pris'); setTimeout(() => bip(1047, 0.08, 'sine'), 200); }
    await pause(550);
  }

  async function go() {
    if (enCours) { arretDemande = true; return; }
    if (!prog.length) { message('non', 'Le programme est vide : touche une carte flèche pour commencer.'); return; }
    replacer();
    cible = null; afficherProg();
    enCours = true; arretDemande = false;
    $('#t-go').textContent = '■ Stop'; $('#t-go').classList.add('stop');
    let erreur = null;
    try { await executer(prog, ''); } catch (e) { if (e instanceof Echec) erreur = e.message; else throw e; }
    enCours = false;
    $('#t-go').textContent = '▶ Go'; $('#t-go').classList.remove('stop');
    marquerCarte(null);
    if (arretDemande) { arretDemande = false; message('non', 'Robot arrêté.'); return; }
    if (erreur) { message('non', erreur, 'Touche ↺ Replacer ou change une carte, puis réessaie.'); return; }
    bilan();
  }

  function bilan() {
    if (defi.libre) { message('ok', 'Bravo, le programme est fini !', 'Raconte à ton voisin le chemin du robot.'); return; }
    const manque = objets.filter(o => !o.pris).length;
    const surBut = robot.x === defi.but.x && robot.y === defi.but.y;
    if (!surBut || manque) {
      message('non', manque ? `Il reste ${manque} ${objets[0].emoji} à ramasser.` : `Le robot n'est pas sur la case ${defi.but.emoji}.`, 'Suis le chemin avec ton doigt pour trouver la carte à changer.');
      return;
    }
    const n = compter(prog);
    const e2 = !defi.par || n <= defi.par;
    const e3 = !defi.exige || contient(prog, defi.exige);
    const etoiles = 1 + e2 + e3;
    sauvegarde.etoiles[defi.id] = Math.max(sauvegarde.etoiles[defi.id] || 0, etoiles);
    enregistrer();
    majListe();
    robotEl.classList.add('gagne');
    fanfare();
    const conseils = [];
    if (!e2) conseils.push(`Essaie avec ${defi.par} cartes au plus.`);
    if (!e3) conseils.push(`Essaie avec la carte ${CARTES[defi.exige].icone} ${CARTES[defi.exige].nom.toLowerCase()}.`);
    message('ok', `Bravo ! <span class="etoiles">${'★'.repeat(etoiles)}${'☆'.repeat(3 - etoiles)}</span>`, conseils.join(' ') || 'Défi parfait !');
  }

  function message(type, texte, petit) {
    const r = $('#t-resultat');
    r.className = 'resultat ' + type;
    r.innerHTML = texte + (petit ? `<small>${petit}</small>` : '');
    r.hidden = false;
  }

  /* ---------- Défis ---------- */
  function majListe() {
    const sel = $('#t-choix');
    sel.innerHTML = DEFIS.map((d, i) => {
      const e = sauvegarde.etoiles[d.id] || 0;
      return `<option value="${d.id}">${d.libre ? '🎨' : i + 1 + '.'} ${d.titre}${e ? ' ' + '★'.repeat(e) : ''}</option>`;
    }).join('');
    if (defi) sel.value = defi.id;
  }
  function choisir(id) {
    if (enCours) arretDemande = true;
    defi = DEFIS.find(d => d.id === id) || DEFIS[0];
    sauvegarde.dernier = defi.id; enregistrer();
    $('#t-choix').value = defi.id;
    $('#t-seance').textContent = `${defi.seance} · ${defi.notion}`;
    $('#t-titre').textContent = defi.titre;
    $('#t-histoire').textContent = defi.histoire;
    $('#t-objectif').textContent = defi.objectif;
    $('#t-astuce').textContent = defi.astuce;
    $('#t-solution-zone').hidden = !defi.solution;
    $('#t-solution').textContent = defi.solution || '';
    prog = JSON.parse(JSON.stringify(sauvegarde.progs[defi.id] || []));
    cible = null;
    construireTapis();
    replacer();
    afficherProg();
    if (modeActuel === 'tuuti') history.replaceState(null, '', '#tuuti-' + defi.id);
  }

  /* ---------- Choix du mode : Codeur (8–13 ans) ou Tuuti (4–7 ans) ---------- */
  const codeur = [...document.querySelectorAll('.sim > .sim-defi, .sim > .sim-grille, .sim > .sim-aide')];
  const boutonsMode = document.querySelectorAll('[data-mode]');
  let modeActuel = 'codeur';
  function changerMode(m) {
    modeActuel = m;
    codeur.forEach(e => { e.hidden = m === 'tuuti'; });
    section.hidden = m !== 'tuuti';
    boutonsMode.forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m ? 'true' : 'false'));
    try { localStorage.setItem('codebirama-mode', m); } catch (e) { /* rien */ }
    if (m === 'tuuti') history.replaceState(null, '', '#tuuti-' + defi.id);
    else {
      if (location.hash.startsWith('#tuuti')) history.replaceState(null, '', location.pathname + location.search);
      window.dispatchEvent(new Event('resize'));  // le canvas du mode Codeur reprend sa taille
    }
  }
  boutonsMode.forEach(b => b.addEventListener('click', () => changerMode(b.dataset.mode)));

  /* ---------- Événements ---------- */
  section.querySelectorAll('[data-carte]').forEach(b => b.addEventListener('click', () => ajouter(b.dataset.carte)));
  $('#t-go').onclick = go;
  $('#t-replacer').onclick = () => { arretDemande = enCours; if (!enCours) replacer(); };
  $('#t-retirer').onclick = retirer;
  $('#t-effacer').onclick = () => { if (enCours) return; prog = []; cible = null; apresChangement(); };
  $('#t-fin-boucle').onclick = () => { cible = null; afficherProg(); };
  $('#t-choix').onchange = e => choisir(e.target.value);
  const decaler = k => { const i = DEFIS.indexOf(defi); choisir(DEFIS[(i + k + DEFIS.length) % DEFIS.length].id); };
  $('#t-precedent').onclick = () => decaler(-1);
  $('#t-suivant').onclick = () => decaler(1);
  section.addEventListener('keydown', e => {
    if (e.target.closest('select, input, textarea')) return;
    const touches = { ArrowUp: 'av', ArrowDown: 're', ArrowLeft: 'g', ArrowRight: 'd' };
    if (touches[e.key]) { e.preventDefault(); ajouter(touches[e.key]); }
    else if (e.key === 'Backspace') { e.preventDefault(); retirer(); }
    else if (e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); go(); }
  });

  /* ---------- Démarrage ---------- */
  majListe();
  const idHash = hashInitial.startsWith('tuuti') ? hashInitial.slice(6) : '';
  choisir(DEFIS.some(d => d.id === idHash) ? idHash : (sauvegarde.dernier || DEFIS[0].id));
  let modeDepart = 'codeur';
  try { modeDepart = localStorage.getItem('codebirama-mode') || 'codeur'; } catch (e) { /* rien */ }
  if (hashInitial.startsWith('tuuti')) modeDepart = 'tuuti';
  else if (hashInitial) modeDepart = 'codeur';
  // sim.js réécrit l'adresse au démarrage : on choisit le mode juste après lui
  setTimeout(() => changerMode(modeDepart), 0);

  // pour les tests automatiques
  window.CodebiramaTuuti = { choisir, ajouter, go, etat: () => ({ robot, prog, enCours, defi: defi.id, feux: feux.map(f => f.vert) }), changerMode, set prog(p) { prog = p; cible = null; apresChangement(); } };
})();
