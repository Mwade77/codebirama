/* Codebirama — éditeur de blocs du simulateur (sans bibliothèque externe).
   On touche ou on clique un bloc de la palette pour l'ajouter à l'endroit marqué « ici »,
   ou on le fait glisser. Chaque bloc produit une ligne de Python identique à celle du vrai robot. */
(function (global) {
  'use strict';

  const CATEGORIES = [
    { id: 'mouv', nom: 'Bouger', couleur: '#2563c9' },
    { id: 'lum', nom: 'Lumière et son', couleur: '#c77700' },
    { id: 'capt', nom: 'Tête et capteurs', couleur: '#00853f' },
    { id: 'ctrl', nom: 'Contrôle', couleur: '#b4232a' },
    { id: 'var', nom: 'Compteur', couleur: '#7a3fb0' },
  ];

  const MOUVEMENTS = [['avancer', 'avancer'], ['reculer', 'reculer'], ['tourner_gauche', 'tourner à gauche'], ['tourner_droite', 'tourner à droite']];
  const NOTES = [['do', 'do'], ['re', 'ré'], ['mi', 'mi'], ['fa', 'fa'], ['sol', 'sol'], ['la', 'la'], ['si', 'si'], ['do2', 'do aigu']];
  const COULEURS = [['rouge', 'rouge'], ['jaune', 'jaune'], ['verte', 'verte']];
  const CONDITIONS = [
    ['distance', 'distance (cm)'], ['lumiere', 'lumière (0 à 100)'], ['lg', 'ligne gauche voit noir'], ['ld', 'ligne droite voit noir'],
    ['lgb', 'ligne gauche voit blanc'], ['ldb', 'ligne droite voit blanc'], ['bouton', 'bouton appuyé'], ['compteur', 'compteur'],
  ];
  const OPERATEURS = [['<', '<'], ['>', '>'], ['==', '='], ['>=', '≥'], ['<=', '≤']];

  const num = (nom, def, extra = {}) => ({ f: nom, k: 'num', def, ...extra });
  const choix = (nom, options, def) => ({ f: nom, k: 'sel', options, def: def ?? options[0][0] });
  const condition = [
    choix('c', CONDITIONS, 'distance'),
    { ...choix('op', OPERATEURS, '<'), si: b => b.c === 'distance' || b.c === 'lumiere' || b.c === 'compteur' },
    { ...num('n', 20), si: b => b.c === 'distance' || b.c === 'lumiere' || b.c === 'compteur' },
  ];
  function pyCondition(b) {
    switch (b.c) {
      case 'distance': return `distance() ${b.op} ${n(b.n, 20)}`;
      case 'lumiere': return `lumiere() ${b.op} ${n(b.n, 30)}`;
      case 'compteur': return `compteur ${b.op} ${n(b.n, 0)}`;
      case 'lg': return 'ligne_gauche()';
      case 'ld': return 'ligne_droite()';
      case 'lgb': return 'not ligne_gauche()';
      case 'ldb': return 'not ligne_droite()';
      case 'bouton': return 'bouton_appuye()';
    }
    return 'True';
  }
  function n(v, def) {
    const x = parseFloat(String(v).replace(',', '.'));
    if (!isFinite(x)) return def;
    return Math.round(x * 1000) / 1000;
  }
  const texte = s => JSON.stringify(String(s ?? ''));

  // Définition des blocs : morceaux = textes et champs ; py = ligne(s) de Python ; corps = nombre de « trous »
  const BLOCS = {
    deplacer_t: { cat: 'mouv', m: [choix('f', MOUVEMENTS), 'à', num('v', 50, { min: 0, max: 100 }), '% pendant', num('d', 1, { min: 0 }), 's'], py: b => `${b.f}(${n(b.v, 50)}, ${n(b.d, 1)})` },
    deplacer: { cat: 'mouv', m: [choix('f', MOUVEMENTS), 'à', num('v', 50, { min: 0, max: 100 }), '% sans s\'arrêter'], py: b => `${b.f}(${n(b.v, 50)})` },
    moteurs: { cat: 'mouv', m: ['moteurs : gauche', num('g', 50, { min: -100, max: 100 }), 'droite', num('d', 50, { min: -100, max: 100 })], py: b => `moteurs(${n(b.g, 0)}, ${n(b.d, 0)})` },
    stop: { cat: 'mouv', m: ['stop (arrêter les roues)'], py: () => 'stop()' },

    led: { cat: 'lum', m: ['LED', choix('c', COULEURS), choix('e', [['True', 'allumer'], ['False', 'éteindre']])], py: b => `led(${texte(b.c)}, ${b.e === 'False' ? 'False' : 'True'})` },
    eteindre: { cat: 'lum', m: ['éteindre toutes les LED'], py: () => 'eteindre_leds()' },
    bip: { cat: 'lum', m: ['bip : note', choix('note', NOTES, 'la'), 'pendant', num('d', 0.3, { min: 0 }), 's'], py: b => `bip(${texte(b.note)}, ${n(b.d, 0.3)})` },

    servo: { cat: 'capt', m: ['tourner la tête (servo) à', num('a', 90, { min: 0, max: 180 }), '°'], py: b => `servo(${n(b.a, 90)})` },
    afficher: { cat: 'capt', m: ['afficher', choix('quoi', [['distance', 'la distance'], ['lumiere', 'la lumière'], ['lignes', 'les capteurs de ligne'], ['compteur', 'le compteur']])], py: b => b.quoi === 'lignes' ? 'print("ligne gauche :", ligne_gauche(), "| ligne droite :", ligne_droite())' : b.quoi === 'compteur' ? 'print("compteur =", compteur)' : b.quoi === 'lumiere' ? 'print("lumière =", lumiere())' : 'print("distance =", distance(), "cm")' },
    message: { cat: 'capt', m: ['afficher le message', { f: 't', k: 'txt', def: 'Bonjour !' }], py: b => `print(${texte(b.t)})` },

    attendre: { cat: 'ctrl', m: ['attendre', num('s', 1, { min: 0 }), 's'], py: b => `attendre(${n(b.s, 1)})` },
    repeter: { cat: 'ctrl', m: ['répéter', num('n', 4, { min: 0 }), 'fois'], corps: 1, py: b => `for i in range(${Math.max(0, Math.round(n(b.n, 4)))}):` },
    toujours: { cat: 'ctrl', m: ['répéter pour toujours'], corps: 1, py: () => 'while True:' },
    tantque: { cat: 'ctrl', m: ['tant que', ...condition], corps: 1, py: b => `while ${pyCondition(b)}:` },
    si: { cat: 'ctrl', m: ['si', ...condition, 'alors'], corps: 1, py: b => `if ${pyCondition(b)}:` },
    sisinon: { cat: 'ctrl', m: ['si', ...condition, 'alors'], corps: 2, sinon: 'sinon', py: b => `if ${pyCondition(b)}:` },
    attendre_que: { cat: 'ctrl', m: ['attendre jusqu\'à', ...condition], py: b => `while not (${pyCondition(b)}):\n    attendre(0.01)` },
    bouton: { cat: 'ctrl', m: ['attendre un appui sur le bouton'], py: () => 'attendre_bouton()' },
    tout_arreter: { cat: 'ctrl', m: ['tout arrêter'], py: () => 'tout_arreter()' },

    cpt_mettre: { cat: 'var', m: ['mettre le compteur à', num('n', 0)], py: b => `compteur = ${n(b.n, 0)}` },
    cpt_ajouter: { cat: 'var', m: ['ajouter', num('n', 1), 'au compteur'], py: b => `compteur = compteur + ${n(b.n, 1)}` },
  };

  let suivantId = 1;
  function nouveauBloc(type) {
    const def = BLOCS[type];
    const b = { id: 'b' + (suivantId++), type };
    for (const m of def.m) if (typeof m === 'object') b[m.f] = m.def;
    if (def.corps) { b.corps = []; if (def.corps === 2) b.corps2 = []; }
    return b;
  }
  function renumeroter(liste) {
    for (const b of liste) {
      const k = parseInt(String(b.id).slice(1), 10);
      if (k >= suivantId) suivantId = k + 1;
      if (b.corps) renumeroter(b.corps);
      if (b.corps2) renumeroter(b.corps2);
    }
  }

  /* -------- Programme → Python -------- */
  function versPython(prog) {
    const lignes = ['from codebirama import *', ''];
    const carte = {}; // numéro de ligne → id du bloc
    let utiliseCompteur = false, definitCompteur = false;
    const parcourir = liste => liste.forEach(b => {
      if (b.type === 'cpt_mettre') definitCompteur = true;
      if (b.type === 'cpt_ajouter' || b.c === 'compteur' || b.quoi === 'compteur') utiliseCompteur = true;
      if (b.corps) parcourir(b.corps);
      if (b.corps2) parcourir(b.corps2);
    });
    parcourir(prog);
    if (utiliseCompteur && !definitCompteur) lignes.push('compteur = 0');
    const gen = (liste, ind) => {
      if (!liste.length) { lignes.push(ind + 'pass'); return; }
      for (const b of liste) {
        const def = BLOCS[b.type];
        if (!def) continue;
        for (const l of def.py(b).split('\n')) { lignes.push(ind + l); carte[lignes.length] = b.id; }
        if (def.corps) {
          gen(b.corps, ind + '    ');
          if (def.corps === 2) { lignes.push(ind + 'else:'); carte[lignes.length] = b.id; gen(b.corps2, ind + '    '); }
        }
      }
    };
    if (prog.length) gen(prog, '');
    return { code: lignes.join('\n') + '\n', carte };
  }

  /* -------- Interface -------- */
  class Editeur {
    constructor(palette, zone, surChangement) {
      this.palette = palette;
      this.zone = zone;
      this.surChangement = surChangement;
      this.prog = [];
      this.curseur = { liste: this.prog, i: 0 };
      this.historique = [];
      this.actif = null;
      this.construirePalette();
      this.zone.addEventListener('pointerdown', e => this.debutGlisser(e));
      this.palette.addEventListener('pointerdown', e => this.debutGlisser(e));
    }

    charger(prog) {
      this.prog = prog || [];
      renumeroter(this.prog);
      this.curseur = { liste: this.prog, i: this.prog.length };
      this.historique = [];
      this.afficher();
    }

    memoriser() {
      this.historique.push(JSON.stringify(this.prog));
      if (this.historique.length > 50) this.historique.shift();
    }
    annuler() {
      if (!this.historique.length) return;
      this.prog = JSON.parse(this.historique.pop());
      this.curseur = { liste: this.prog, i: this.prog.length };
      this.afficher();
      this.surChangement();
    }
    toutEffacer() {
      this.memoriser();
      this.prog = [];
      this.curseur = { liste: this.prog, i: 0 };
      this.afficher();
      this.surChangement();
    }

    construirePalette() {
      this.palette.innerHTML = '';
      for (const cat of CATEGORIES) {
        const g = document.createElement('div');
        g.className = 'pal-groupe';
        g.innerHTML = `<h3 style="--c:${cat.couleur}">${cat.nom}</h3>`;
        for (const type in BLOCS) {
          if (BLOCS[type].cat !== cat.id) continue;
          const el = this.dessinerBloc(nouveauBloc(type), true);
          el.dataset.nouveau = type;
          el.title = 'Toucher pour ajouter, ou faire glisser';
          el.tabIndex = 0;
          el.setAttribute('role', 'button');
          el.setAttribute('aria-label', 'Ajouter le bloc : ' + BLOCS[type].m.map(m => typeof m === 'string' ? m : '…').join(' '));
          el.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.inserer(nouveauBloc(type)); }
          });
          g.appendChild(el);
        }
        this.palette.appendChild(g);
      }
    }

    dessinerBloc(b, dansPalette) {
      const def = BLOCS[b.type];
      const cat = CATEGORIES.find(c => c.id === def.cat);
      const el = document.createElement('div');
      el.className = 'bloc' + (def.corps ? ' conteneur' : '');
      el.style.setProperty('--c', cat.couleur);
      el.dataset.id = b.id;
      const ligne = document.createElement('div');
      ligne.className = 'bloc-ligne';
      if (!dansPalette) {
        const poignee = document.createElement('span');
        poignee.className = 'poignee';
        poignee.textContent = '⠿';
        poignee.setAttribute('aria-hidden', 'true');
        ligne.appendChild(poignee);
      }
      const champs = document.createElement('span');
      champs.className = 'bloc-champs';
      const majVisibles = () => {
        for (const c of champs.querySelectorAll('[data-si]')) {
          const m = def.m.find(x => typeof x === 'object' && x.f === c.dataset.f);
          c.hidden = !m.si(b);
        }
      };
      for (const m of def.m) {
        if (typeof m === 'string') {
          const s = document.createElement('span');
          s.textContent = m;
          champs.appendChild(s);
          continue;
        }
        let input;
        if (m.k === 'sel') {
          input = document.createElement('select');
          for (const [v, t] of m.options) {
            const o = document.createElement('option');
            o.value = v; o.textContent = t;
            input.appendChild(o);
          }
          input.value = b[m.f];
        } else {
          input = document.createElement('input');
          input.type = 'text';
          input.value = b[m.f];
          if (m.k === 'num') {
            input.inputMode = 'decimal';
            input.className = 'num';
            input.size = 3;
          } else input.size = Math.max(6, String(b[m.f]).length);
        }
        input.dataset.f = m.f;
        input.setAttribute('aria-label', m.f);
        if (m.si) { input.dataset.si = '1'; }
        if (dansPalette) { input.tabIndex = -1; }
        input.addEventListener('change', () => {
          this.memoriser();
          let v = input.value;
          if (m.k === 'num') {
            const x = n(v, m.def);
            v = Math.min(m.max ?? Infinity, Math.max(m.min ?? -Infinity, x));
            input.value = v;
          }
          b[m.f] = v;
          if (m.k === 'txt') input.size = Math.max(6, String(v).length);
          majVisibles();
          if (!dansPalette) this.surChangement();
        });
        champs.appendChild(input);
      }
      ligne.appendChild(champs);
      if (!dansPalette) {
        const outils = document.createElement('span');
        outils.className = 'bloc-outils';
        outils.innerHTML = '<button type="button" data-a="haut" aria-label="Monter le bloc">▲</button><button type="button" data-a="bas" aria-label="Descendre le bloc">▼</button><button type="button" data-a="suppr" aria-label="Supprimer le bloc">✕</button>';
        outils.addEventListener('click', e => {
          const a = e.target.dataset.a;
          if (a) this.action(b, a);
        });
        ligne.appendChild(outils);
      }
      el.appendChild(ligne);
      majVisibles();
      if (def.corps && !dansPalette) {
        el.appendChild(this.dessinerListe(b.corps));
        if (def.corps === 2) {
          const s = document.createElement('div');
          s.className = 'bloc-ligne sinon';
          s.textContent = def.sinon;
          el.appendChild(s);
          el.appendChild(this.dessinerListe(b.corps2));
        }
        const fin = document.createElement('div');
        fin.className = 'bloc-fin';
        el.appendChild(fin);
      } else if (def.corps) {
        const v = document.createElement('div');
        v.className = 'trou-palette';
        el.appendChild(v);
      }
      return el;
    }

    dessinerListe(liste) {
      const ul = document.createElement('div');
      ul.className = 'liste-blocs';
      ul._liste = liste;
      for (let i = 0; i <= liste.length; i++) {
        ul.appendChild(this.dessinerFente(liste, i));
        if (i < liste.length) ul.appendChild(this.dessinerBloc(liste[i], false));
      }
      return ul;
    }

    dessinerFente(liste, i) {
      const f = document.createElement('button');
      f.type = 'button';
      f.className = 'fente';
      f._liste = liste; f._i = i;
      const ici = this.curseur.liste === liste && this.curseur.i === i;
      if (ici) f.classList.add('ici');
      f.setAttribute('aria-label', ici ? 'Les nouveaux blocs arrivent ici' : 'Ajouter les nouveaux blocs ici');
      f.innerHTML = ici ? '<span>▶ ici</span>' : '';
      f.addEventListener('click', () => { this.curseur = { liste, i }; this.afficher(); });
      return f;
    }

    afficher() {
      const defil = this.zone.scrollTop;
      this.zone.innerHTML = '';
      const racine = this.dessinerListe(this.prog);
      racine.classList.add('racine');
      this.zone.appendChild(racine);
      if (!this.prog.length) {
        const v = document.createElement('p');
        v.className = 'vide';
        v.textContent = 'Touche un bloc à gauche pour l\'ajouter ici, ou fais-le glisser.';
        this.zone.appendChild(v);
      }
      this.zone.scrollTop = defil;
      this.marquerActif(this.actif);
    }

    trouver(id, liste = this.prog) {
      for (let i = 0; i < liste.length; i++) {
        const b = liste[i];
        if (b.id === id) return { liste, i };
        for (const sous of [b.corps, b.corps2]) {
          if (sous) { const r = this.trouver(id, sous); if (r) return r; }
        }
      }
      return null;
    }

    contient(b, liste) {
      if (!b.corps) return false;
      for (const sous of [b.corps, b.corps2]) {
        if (!sous) continue;
        if (sous === liste) return true;
        for (const x of sous) if (this.contient(x, liste)) return true;
      }
      return false;
    }

    action(b, a) {
      const pos = this.trouver(b.id);
      if (!pos) return;
      this.memoriser();
      const { liste, i } = pos;
      if (a === 'suppr') {
        liste.splice(i, 1);
        if (this.curseur.liste === liste && this.curseur.i > i) this.curseur.i--;
        if (this.contient(b, this.curseur.liste) || b.corps === this.curseur.liste || b.corps2 === this.curseur.liste) this.curseur = { liste: this.prog, i: this.prog.length };
        this.curseur.i = Math.min(this.curseur.i, this.curseur.liste.length);
      } else if (a === 'haut' && i > 0) {
        [liste[i - 1], liste[i]] = [liste[i], liste[i - 1]];
      } else if (a === 'bas' && i < liste.length - 1) {
        [liste[i + 1], liste[i]] = [liste[i], liste[i + 1]];
      } else { this.historique.pop(); return; }
      this.afficher();
      this.surChangement();
    }

    inserer(b, liste = this.curseur.liste, i = this.curseur.i) {
      this.memoriser();
      liste.splice(i, 0, b);
      this.curseur = b.corps ? { liste: b.corps, i: 0 } : { liste, i: i + 1 };
      this.afficher();
      this.surChangement();
      const el = this.zone.querySelector(`[data-id="${b.id}"]`);
      if (el) {
        el.classList.add('nouveau');
        el.scrollIntoView({ block: 'nearest' });
      }
    }

    deplacer(b, liste, i) {
      const pos = this.trouver(b.id);
      if (!pos) return;
      if (b.corps === liste || b.corps2 === liste || this.contient(b, liste)) return; // pas dans lui-même
      this.memoriser();
      pos.liste.splice(pos.i, 1);
      if (pos.liste === liste && pos.i < i) i--;
      liste.splice(i, 0, b);
      this.curseur = { liste, i: i + 1 };
      this.afficher();
      this.surChangement();
    }

    /* Glisser-déposer au doigt ou à la souris (événements « pointer ») */
    debutGlisser(e) {
      if (e.button > 0) return;
      if (e.target.closest('input, select, button.fente, .bloc-outils')) return;
      const blocEl = e.target.closest('.bloc');
      if (!blocEl) return;
      const depuisPalette = !!blocEl.dataset.nouveau;
      if (!depuisPalette && !e.target.closest('.poignee, .bloc-ligne')) return;
      if (e.pointerType === 'mouse') e.preventDefault(); // pas de sélection de texte pendant le glisser
      const x0 = e.clientX, y0 = e.clientY;
      let fantome = null, cible = null;
      const pointeur = e.pointerId;
      const bouger = ev => {
        if (ev.pointerId !== pointeur) return;
        if (!fantome) {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
          fantome = blocEl.cloneNode(true);
          fantome.classList.add('fantome');
          fantome.style.width = Math.min(blocEl.offsetWidth, 360) + 'px';
          document.body.appendChild(fantome);
          document.body.classList.add('glisse');
          if (!depuisPalette) blocEl.classList.add('deplace');
        }
        ev.preventDefault();
        fantome.style.left = ev.clientX + 6 + 'px';
        fantome.style.top = ev.clientY + 6 + 'px';
        const sous = document.elementFromPoint(ev.clientX, ev.clientY);
        let f = sous && sous.closest('.fente');
        if (!f && sous && this.zone.contains(sous)) {
          // au-dessus d'un bloc : prendre la fente la plus proche dans la même liste
          const fentes = [...this.zone.querySelectorAll('.fente')];
          let mieux = null, dMin = 1e9;
          for (const x of fentes) {
            const r = x.getBoundingClientRect();
            if (ev.clientX < r.left - 20 || ev.clientX > r.right + 40) continue;
            const d = Math.abs(ev.clientY - (r.top + r.height / 2));
            if (d < dMin) { dMin = d; mieux = x; }
          }
          f = mieux;
        }
        if (cible !== f) {
          if (cible) cible.classList.remove('survol');
          cible = f;
          if (cible) cible.classList.add('survol');
        }
        // défilement automatique de la zone
        const r = this.zone.getBoundingClientRect();
        if (ev.clientY < r.top + 30) this.zone.scrollTop -= 12;
        else if (ev.clientY > r.bottom - 30) this.zone.scrollTop += 12;
      };
      const fin = ev => {
        if (ev.pointerId !== pointeur) return;
        window.removeEventListener('pointermove', bouger);
        window.removeEventListener('pointerup', fin);
        window.removeEventListener('pointercancel', fin);
        document.body.classList.remove('glisse');
        if (fantome) {
          fantome.remove();
          blocEl.classList.remove('deplace');
          if (cible && ev.type === 'pointerup') {
            if (depuisPalette) this.inserer(nouveauBloc(blocEl.dataset.nouveau), cible._liste, cible._i);
            else {
              const pos = this.trouver(blocEl.dataset.id);
              if (pos) this.deplacer(pos.liste[pos.i], cible._liste, cible._i);
            }
          }
        } else if (depuisPalette && ev.type === 'pointerup') {
          this.inserer(nouveauBloc(blocEl.dataset.nouveau));
        }
      };
      window.addEventListener('pointermove', bouger, { passive: false });
      window.addEventListener('pointerup', fin);
      window.addEventListener('pointercancel', fin);
    }

    marquerActif(id) {
      this.actif = id;
      for (const el of this.zone.querySelectorAll('.bloc.actif')) el.classList.remove('actif');
      if (id) {
        const el = this.zone.querySelector(`[data-id="${id}"]`);
        if (el) el.classList.add('actif');
      }
    }

    nbBlocs(liste = this.prog) {
      return liste.reduce((s, b) => s + 1 + (b.corps ? this.nbBlocs(b.corps) : 0) + (b.corps2 ? this.nbBlocs(b.corps2) : 0), 0);
    }
  }

  global.BlocsCodebirama = { Editeur, versPython, BLOCS, nouveauBloc };
})(window);
