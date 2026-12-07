/* Codebirama — mini-interpréteur Python (sous-ensemble de MicroPython) pour le simulateur.
   Il exécute le même code que le vrai robot : from codebirama import *, avancer(50, 1), while True:, if/elif/else,
   for ... in range(...), def, variables, listes, print...
   Le programme tourne comme un générateur : chaque instruction « coûte » un peu de temps simulé,
   et attendre() / avancer(v, d) / bip() rendent la main au simulateur pendant la durée demandée. */
(function (global) {
  'use strict';

  class PyErreur extends Error {
    constructor(message, ligne) { super(message); this.ligne = ligne; }
  }
  const erreur = (msg, ligne) => { throw new PyErreur(msg, ligne); };

  /* ---------------- Lexique ---------------- */
  const MOTS = new Set(['if', 'elif', 'else', 'while', 'for', 'in', 'def', 'return', 'break', 'continue', 'pass',
    'and', 'or', 'not', 'True', 'False', 'None', 'from', 'import', 'global', 'is', 'as']);
  const OPS = ['**=', '//=', '==', '!=', '<=', '>=', '//', '**', '+=', '-=', '*=', '/=', '%=', '->',
    '+', '-', '*', '/', '%', '<', '>', '=', '(', ')', '[', ']', '{', '}', ',', ':', '.'];

  function lexer(source) {
    const toks = [];
    const lignes = source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
    const pile = [0];
    let prof = 0; // profondeur des parenthèses
    const ouvertures = []; // ligne de chaque parenthèse ouverte
    for (let n = 0; n < lignes.length; n++) {
      const texte = lignes[n];
      const num = n + 1;
      let i = 0;
      if (prof === 0) {
        while (i < texte.length && texte[i] === ' ') i++;
        if (i >= texte.length || texte[i] === '#') continue; // ligne vide ou commentaire
        if (i > pile[pile.length - 1]) { pile.push(i); toks.push({ t: 'INDENT', l: num }); }
        while (i < pile[pile.length - 1]) {
          pile.pop();
          toks.push({ t: 'DEDENT', l: num });
          if (i > pile[pile.length - 1]) erreur("Le décalage (l'indentation) de cette ligne ne correspond à aucun bloc au-dessus.", num);
        }
      }
      while (i < texte.length) {
        const c = texte[i];
        if (c === ' ') { i++; continue; }
        if (c === '#') break;
        if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(texte[i + 1] || ''))) {
          const m = /^(\d+\.?\d*(e[+-]?\d+)?|\.\d+(e[+-]?\d+)?)/i.exec(texte.slice(i));
          toks.push({ t: 'NUM', v: parseFloat(m[0]), l: num });
          i += m[0].length; continue;
        }
        if (/[A-Za-z_À-ÿ]/.test(c)) {
          const m = /^[A-Za-z_À-ÿ][A-Za-z_0-9À-ÿ]*/.exec(texte.slice(i));
          toks.push({ t: MOTS.has(m[0]) ? m[0] : 'NOM', v: m[0], l: num });
          i += m[0].length; continue;
        }
        if (c === '"' || c === "'") {
          let j = i + 1, s = '';
          while (j < texte.length && texte[j] !== c) {
            if (texte[j] === '\\' && j + 1 < texte.length) {
              const e = texte[j + 1];
              s += e === 'n' ? '\n' : e === 't' ? '\t' : e;
              j += 2;
            } else { s += texte[j]; j++; }
          }
          if (j >= texte.length) erreur('Il manque le guillemet de fin du texte.', num);
          toks.push({ t: 'STR', v: s, l: num });
          i = j + 1; continue;
        }
        const op = OPS.find(o => texte.startsWith(o, i));
        if (!op) erreur(`Je ne comprends pas le caractère « ${c} ».`, num);
        if ('([{'.includes(op)) { prof++; ouvertures.push(num); }
        if (')]}'.includes(op)) {
          if (!prof) erreur(`Il y a un « ${op} » en trop.`, num);
          prof--; ouvertures.pop();
        }
        toks.push({ t: op, l: num });
        i += op.length;
      }
      if (prof > 0 && n + 1 < lignes.length && /^\s*(if|elif|else|while|for|def|from|import|return)\b/.test(lignes[n + 1]) && !/[,(\[{]\s*(#.*)?$/.test(texte)) {
        erreur('Il manque une parenthèse fermante « ) » à la fin de cette ligne.', ouvertures[ouvertures.length - 1]);
      }
      if (prof === 0 && toks.length && toks[toks.length - 1].t !== 'NL') toks.push({ t: 'NL', l: num });
    }
    if (prof > 0) erreur('Il manque une parenthèse « ) » ou un crochet « ] » fermant.', ouvertures[ouvertures.length - 1]);
    while (pile.length > 1) { pile.pop(); toks.push({ t: 'DEDENT', l: lignes.length }); }
    toks.push({ t: 'FIN', l: lignes.length });
    return toks;
  }

  /* ---------------- Analyse (arbre) ---------------- */
  function analyser(source) {
    const toks = lexer(source);
    let p = 0;
    const voir = () => toks[p];
    const est = t => toks[p].t === t;
    const prendre = t => {
      const k = toks[p];
      if (t && k.t !== t) {
        const attendu = { NL: 'la fin de la ligne', INDENT: 'un bloc décalé (indenté)', ':': 'deux-points « : »', ')': 'une parenthèse fermante « ) »', NOM: 'un nom' }[t] || `« ${t} »`;
        const trouve = k.t === 'NL' ? 'la fin de la ligne' : k.t === 'FIN' ? 'la fin du programme' : `« ${k.v !== undefined ? k.v : k.t} »`;
        erreur(`J'attendais ${attendu} mais j'ai trouvé ${trouve}.`, k.l);
      }
      p++; return k;
    };

    function bloc() {
      prendre(':');
      if (!est('NL')) { // instruction sur la même ligne : if x: stop()
        const s = instructionSimple();
        prendre('NL');
        return [s];
      }
      prendre('NL');
      if (!est('INDENT')) erreur('Après les deux-points « : », les lignes du bloc doivent être décalées (indentées).', voir().l);
      prendre('INDENT');
      const corps = [];
      while (!est('DEDENT') && !est('FIN')) corps.push(instruction());
      if (est('DEDENT')) prendre('DEDENT');
      return corps;
    }

    function instruction() {
      const k = voir();
      switch (k.t) {
        case 'if': {
          prendre('if');
          const branches = [{ cond: expr(), corps: bloc() }];
          let sinon = null;
          while (est('elif')) { prendre('elif'); branches.push({ cond: expr(), corps: bloc() }); }
          if (est('else')) { prendre('else'); sinon = bloc(); }
          return { t: 'si', branches, sinon, l: k.l };
        }
        case 'while': { prendre('while'); const cond = expr(); return { t: 'tantque', cond, corps: bloc(), l: k.l }; }
        case 'for': {
          prendre('for');
          const nom = prendre('NOM').v;
          prendre('in');
          const iter = expr();
          return { t: 'pour', nom, iter, corps: bloc(), l: k.l };
        }
        case 'def': {
          prendre('def');
          const nom = prendre('NOM').v;
          prendre('(');
          const params = [];
          while (!est(')')) {
            const pn = prendre('NOM').v;
            let def = null;
            if (est('=')) { prendre('='); def = expr(); }
            params.push({ nom: pn, def });
            if (!est(')')) prendre(',');
          }
          prendre(')');
          return { t: 'def', nom, params, corps: bloc(), l: k.l };
        }
        default: {
          const s = instructionSimple();
          prendre('NL');
          return s;
        }
      }
    }

    function instructionSimple() {
      const k = voir();
      switch (k.t) {
        case 'pass': prendre(); return { t: 'pass', l: k.l };
        case 'break': prendre(); return { t: 'break', l: k.l };
        case 'continue': prendre(); return { t: 'continue', l: k.l };
        case 'return': prendre(); return { t: 'return', val: est('NL') ? null : expr(), l: k.l };
        case 'global': {
          prendre(); const noms = [prendre('NOM').v];
          while (est(',')) { prendre(','); noms.push(prendre('NOM').v); }
          return { t: 'global', noms, l: k.l };
        }
        case 'from': case 'import': {
          while (!est('NL') && !est('FIN')) p++;
          return { t: 'pass', l: k.l, import: true };
        }
      }
      const gauche = expr();
      if (est('=')) {
        const cibles = [gauche];
        let val;
        prendre('=');
        val = expr();
        while (est('=')) { prendre('='); cibles.push(val); val = expr(); }
        for (const c of cibles) if (c.t !== 'nom' && c.t !== 'index' && c.t !== 'tuple') erreur("On ne peut pas mettre une valeur dans cette expression (à gauche du « = »).", k.l);
        return { t: 'affecter', cibles, val, l: k.l };
      }
      for (const op of ['+=', '-=', '*=', '/=', '//=', '%=', '**=']) {
        if (est(op)) {
          prendre(op);
          if (gauche.t !== 'nom' && gauche.t !== 'index') erreur('On ne peut pas modifier cette expression.', k.l);
          return { t: 'affecter', cibles: [gauche], val: { t: 'bin', op: op.slice(0, -1), a: gauche, b: expr(), l: k.l }, l: k.l };
        }
      }
      return { t: 'expr', e: gauche, l: k.l };
    }

    // Expressions, de la priorité la plus faible à la plus forte
    function expr() {
      const e = ternaire();
      if (est(',') && !dansParens) { // tuple sans parenthèses : a, b = 1, 2
        const elts = [e];
        while (est(',')) { prendre(','); if (est('NL') || est('=')) break; elts.push(ternaire()); }
        return { t: 'tuple', elts, l: e.l };
      }
      return e;
    }
    let dansParens = 0;
    function ternaire() {
      const a = ou();
      if (est('if')) {
        prendre('if'); const c = ou(); prendre('else'); const b = ternaire();
        return { t: 'ternaire', c, a, b, l: a.l };
      }
      return a;
    }
    function ou() {
      let a = et();
      while (est('or')) { const k = prendre(); a = { t: 'ou', a, b: et(), l: k.l }; }
      return a;
    }
    function et() {
      let a = non();
      while (est('and')) { const k = prendre(); a = { t: 'et', a, b: non(), l: k.l }; }
      return a;
    }
    function non() {
      if (est('not')) { const k = prendre(); return { t: 'non', a: non(), l: k.l }; }
      return comparaison();
    }
    function comparaison() {
      const a = somme();
      const ops = [], vals = [a];
      for (;;) {
        let op = null;
        if (['<', '>', '<=', '>=', '==', '!='].includes(voir().t)) op = prendre().t;
        else if (est('in')) { prendre(); op = 'in'; }
        else if (est('not') && toks[p + 1].t === 'in') { p += 2; op = 'not in'; }
        else if (est('is')) { prendre(); op = 'is'; if (est('not')) { prendre(); op = 'is not'; } }
        if (!op) break;
        ops.push(op); vals.push(somme());
      }
      return ops.length ? { t: 'cmp', ops, vals, l: a.l } : a;
    }
    function somme() {
      let a = produit();
      while (est('+') || est('-')) { const k = prendre(); a = { t: 'bin', op: k.t, a, b: produit(), l: k.l }; }
      return a;
    }
    function produit() {
      let a = unaire();
      while (est('*') || est('/') || est('//') || est('%')) { const k = prendre(); a = { t: 'bin', op: k.t, a, b: unaire(), l: k.l }; }
      return a;
    }
    function unaire() {
      if (est('-') || est('+')) { const k = prendre(); return { t: 'unaire', op: k.t, a: unaire(), l: k.l }; }
      return puissance();
    }
    function puissance() {
      const a = suffixe();
      if (est('**')) { const k = prendre(); return { t: 'bin', op: '**', a, b: unaire(), l: k.l }; }
      return a;
    }
    function suffixe() {
      let a = atome();
      for (;;) {
        if (est('(')) {
          const k = prendre('(');
          dansParens++;
          const args = [], kw = {};
          while (!est(')')) {
            if (voir().t === 'NOM' && toks[p + 1].t === '=') {
              const n = prendre().v; prendre('='); kw[n] = ternaire();
            } else args.push(ternaire());
            if (!est(')')) prendre(',');
          }
          prendre(')');
          dansParens--;
          a = { t: 'appel', f: a, args, kw, l: k.l };
        } else if (est('[')) {
          const k = prendre('[');
          dansParens++;
          const i = ternaire();
          prendre(']');
          dansParens--;
          a = { t: 'index', a, i, l: k.l };
        } else if (est('.')) {
          const k = prendre('.');
          a = { t: 'attr', a, nom: prendre('NOM').v, l: k.l };
        } else return a;
      }
    }
    function atome() {
      const k = voir();
      switch (k.t) {
        case 'NUM': prendre(); return { t: 'const', v: k.v, l: k.l };
        case 'STR': {
          prendre(); let s = k.v;
          while (est('STR')) s += prendre().v; // "a" "b"
          return { t: 'const', v: s, l: k.l };
        }
        case 'True': prendre(); return { t: 'const', v: true, l: k.l };
        case 'False': prendre(); return { t: 'const', v: false, l: k.l };
        case 'None': prendre(); return { t: 'const', v: null, l: k.l };
        case 'NOM': prendre(); return { t: 'nom', nom: k.v, l: k.l };
        case '(': {
          prendre('('); dansParens++;
          if (est(')')) { prendre(')'); dansParens--; return { t: 'tuple', elts: [], l: k.l }; }
          const e = ternaire();
          if (est(',')) {
            const elts = [e];
            while (est(',')) { prendre(','); if (est(')')) break; elts.push(ternaire()); }
            prendre(')'); dansParens--;
            return { t: 'tuple', elts, l: k.l };
          }
          prendre(')'); dansParens--;
          return e;
        }
        case '[': {
          prendre('['); dansParens++;
          const elts = [];
          while (!est(']')) { elts.push(ternaire()); if (!est(']')) prendre(','); }
          prendre(']'); dansParens--;
          return { t: 'liste', elts, l: k.l };
        }
        case '{': {
          prendre('{'); dansParens++;
          const cles = [], vals = [];
          while (!est('}')) { cles.push(ternaire()); prendre(':'); vals.push(ternaire()); if (!est('}')) prendre(','); }
          prendre('}'); dansParens--;
          return { t: 'dict', cles, vals, l: k.l };
        }
      }
      if (k.t === 'NL') erreur('La ligne se termine trop tôt : il manque quelque chose.', k.l);
      if (k.t === 'INDENT') erreur("Cette ligne est décalée (indentée) alors qu'elle ne devrait pas l'être.", k.l);
      erreur(`Je ne m'attendais pas à trouver « ${k.v !== undefined ? k.v : k.t} » ici.`, k.l);
    }

    const prog = [];
    while (!est('FIN')) {
      if (est('INDENT')) erreur("Cette ligne est décalée (indentée) alors qu'elle ne devrait pas l'être.", voir().l);
      if (est('NL') || est('DEDENT')) { p++; continue; }
      prog.push(instruction());
    }
    return prog;
  }

  function compterInstructions(prog) {
    let n = 0;
    const parcourir = liste => {
      for (const s of liste) {
        if (s.t === 'pass' && s.import) continue;
        n++;
        if (s.corps) parcourir(s.corps);
        if (s.branches) for (const b of s.branches) parcourir(b.corps);
        if (s.sinon) parcourir(s.sinon);
      }
    };
    parcourir(prog);
    return n;
  }

  /* ---------------- Exécution ---------------- */
  class Interruption { constructor(t, v) { this.t = t; this.v = v; } }
  class FonctionPy { constructor(def, globaux) { this.def = def; this.globaux = globaux; } }
  // Fonctions intégrées : function* (args, kw, ligne) qui peuvent rendre la main (yield durée)
  class Integree { constructor(nom, fn) { this.nom = nom; this.fn = fn; } }

  function typeNom(v) {
    if (v === null || v === undefined) return 'None';
    if (typeof v === 'boolean') return 'booléen';
    if (typeof v === 'number') return 'nombre';
    if (typeof v === 'string') return 'texte';
    if (Array.isArray(v)) return 'liste';
    if (v instanceof FonctionPy || v instanceof Integree) return 'fonction';
    return 'objet';
  }
  function versTexte(v, dansListe) {
    if (v === null || v === undefined) return 'None';
    if (v === true) return 'True';
    if (v === false) return 'False';
    if (typeof v === 'number') {
      if (Number.isInteger(v) || !isFinite(v)) return String(v);
      return String(Math.round(v * 1e10) / 1e10);
    }
    if (typeof v === 'string') return dansListe ? `'${v}'` : v;
    if (Array.isArray(v)) return (v.tuple ? '(' : '[') + v.map(x => versTexte(x, true)).join(', ') + (v.tuple ? ')' : ']');
    if (v instanceof Map) return '{' + [...v].map(([a, b]) => versTexte(a, true) + ': ' + versTexte(b, true)).join(', ') + '}';
    if (v instanceof FonctionPy) return `<fonction ${v.def.nom}>`;
    if (v instanceof Integree) return `<fonction ${v.nom}>`;
    return String(v);
  }
  function vrai(v) {
    if (Array.isArray(v) || typeof v === 'string') return v.length > 0;
    if (v instanceof Map) return v.size > 0;
    return !!v;
  }
  function egal(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => egal(x, b[i]));
    return a === b || (a === null && b === undefined) || (a === undefined && b === null);
  }

  class Interpreteur {
    constructor(source, integrees, options = {}) {
      this.prog = analyser(source);
      this.globaux = new Map();
      this.integrees = integrees;
      this.coutInstruction = options.coutInstruction ?? 0.0002; // secondes simulées par instruction
      this.ligne = 0;
      this.nbInstructions = compterInstructions(this.prog);
    }

    *executer() {
      try {
        yield* this.corps(this.prog, null);
      } catch (e) {
        if (e instanceof Interruption) {
          if (e.t === 'return') erreur("« return » ne peut s'utiliser que dans une fonction (def).", this.ligne);
          erreur(`« ${e.t} » ne peut s'utiliser que dans une boucle.`, this.ligne);
        }
        throw e;
      }
    }

    *corps(liste, local) {
      for (const s of liste) yield* this.instr(s, local);
    }

    *instr(s, local) {
      this.ligne = s.l;
      yield this.coutInstruction;
      switch (s.t) {
        case 'pass': case 'global': return;
        case 'expr': yield* this.eval(s.e, local); return;
        case 'affecter': {
          const v = yield* this.eval(s.val, local);
          for (const c of s.cibles) yield* this.affecter(c, v, local);
          return;
        }
        case 'si': {
          for (const b of s.branches) {
            if (vrai(yield* this.eval(b.cond, local))) { yield* this.corps(b.corps, local); return; }
            this.ligne = s.l;
          }
          if (s.sinon) yield* this.corps(s.sinon, local);
          return;
        }
        case 'tantque': {
          while (vrai(yield* this.eval(s.cond, local))) {
            try { yield* this.corps(s.corps, local); }
            catch (e) {
              if (e instanceof Interruption && e.t === 'break') break;
              if (e instanceof Interruption && e.t === 'continue') { yield this.coutInstruction; continue; }
              throw e;
            }
            this.ligne = s.l;
            yield this.coutInstruction;
          }
          return;
        }
        case 'pour': {
          const it = yield* this.eval(s.iter, local);
          let elems;
          if (Array.isArray(it)) elems = it.slice();
          else if (typeof it === 'string') elems = [...it];
          else if (it && it.range) elems = it.range;
          else if (it instanceof Map) elems = [...it.keys()];
          else erreur(`On ne peut pas parcourir un(e) ${typeNom(it)} avec « for ».`, s.l);
          for (const v of elems) {
            this.ligne = s.l;
            this.ecrire(s.nom, v, local);
            try { yield* this.corps(s.corps, local); }
            catch (e) {
              if (e instanceof Interruption && e.t === 'break') break;
              if (e instanceof Interruption && e.t === 'continue') continue;
              throw e;
            }
            yield this.coutInstruction;
          }
          return;
        }
        case 'def': {
          const f = new FonctionPy(s, this.globaux);
          this.ecrire(s.nom, f, local);
          return;
        }
        case 'return': throw new Interruption('return', s.val ? yield* this.eval(s.val, local) : null);
        case 'break': throw new Interruption('break');
        case 'continue': throw new Interruption('continue');
      }
      erreur('Instruction inconnue.', s.l);
    }

    ecrire(nom, v, local) {
      if (local && !local.globaux.has(nom)) local.vars.set(nom, v);
      else this.globaux.set(nom, v);
    }

    *affecter(c, v, local) {
      if (c.t === 'nom') { this.ecrire(c.nom, v, local); return; }
      if (c.t === 'tuple') {
        if (!Array.isArray(v) || v.length !== c.elts.length) erreur(`Il faut ${c.elts.length} valeurs à droite du « = ».`, c.l);
        for (let i = 0; i < c.elts.length; i++) yield* this.affecter(c.elts[i], v[i], local);
        return;
      }
      if (c.t === 'index') {
        const obj = yield* this.eval(c.a, local);
        const i = yield* this.eval(c.i, local);
        if (obj instanceof Map) { obj.set(i, v); return; }
        if (!Array.isArray(obj) || obj.tuple) erreur('On ne peut changer un élément que dans une liste.', c.l);
        const k = this.indice(obj, i, c.l);
        obj[k] = v;
      }
    }

    indice(obj, i, l) {
      if (typeof i !== 'number' || !Number.isInteger(i)) erreur('La position dans une liste doit être un nombre entier.', l);
      const k = i < 0 ? obj.length + i : i;
      if (k < 0 || k >= obj.length) erreur(`La position ${i} n'existe pas (il y a ${obj.length} éléments, numérotés à partir de 0).`, l);
      return k;
    }

    lire(nom, local, l) {
      if (local) {
        if (local.vars.has(nom)) return local.vars.get(nom);
      }
      if (this.globaux.has(nom)) return this.globaux.get(nom);
      if (this.integrees.has(nom)) return this.integrees.get(nom);
      if (local && local.def.params.some(p => p.nom === nom)) return null;
      erreur(`Je ne connais pas « ${nom} ». Vérifie l'orthographe, ou donne-lui une valeur avant de l'utiliser.`, l);
    }

    *eval(e, local) {
      switch (e.t) {
        case 'const': return e.v;
        case 'nom': return this.lire(e.nom, local, e.l);
        case 'liste': { const r = []; for (const x of e.elts) r.push(yield* this.eval(x, local)); return r; }
        case 'tuple': { const r = []; for (const x of e.elts) r.push(yield* this.eval(x, local)); r.tuple = true; return r; }
        case 'dict': {
          const m = new Map();
          for (let i = 0; i < e.cles.length; i++) m.set(yield* this.eval(e.cles[i], local), yield* this.eval(e.vals[i], local));
          return m;
        }
        case 'ou': { const a = yield* this.eval(e.a, local); return vrai(a) ? a : yield* this.eval(e.b, local); }
        case 'et': { const a = yield* this.eval(e.a, local); return vrai(a) ? yield* this.eval(e.b, local) : a; }
        case 'non': return !vrai(yield* this.eval(e.a, local));
        case 'ternaire': return vrai(yield* this.eval(e.c, local)) ? yield* this.eval(e.a, local) : yield* this.eval(e.b, local);
        case 'unaire': {
          const a = yield* this.eval(e.a, local);
          if (typeof a !== 'number' && typeof a !== 'boolean') erreur(`On ne peut pas mettre « ${e.op} » devant un(e) ${typeNom(a)}.`, e.l);
          return e.op === '-' ? -a : +a;
        }
        case 'bin': return this.binaire(e.op, yield* this.eval(e.a, local), yield* this.eval(e.b, local), e.l);
        case 'cmp': {
          let a = yield* this.eval(e.vals[0], local);
          for (let i = 0; i < e.ops.length; i++) {
            const b = yield* this.eval(e.vals[i + 1], local);
            if (!this.comparer(e.ops[i], a, b, e.l)) return false;
            a = b;
          }
          return true;
        }
        case 'index': {
          const obj = yield* this.eval(e.a, local);
          const i = yield* this.eval(e.i, local);
          if (obj instanceof Map) {
            if (!obj.has(i)) erreur(`La clé ${versTexte(i, true)} n'existe pas.`, e.l);
            return obj.get(i);
          }
          if (!Array.isArray(obj) && typeof obj !== 'string') erreur(`On ne peut pas prendre un élément d'un(e) ${typeNom(obj)}.`, e.l);
          return obj[this.indice(obj, i, e.l)];
        }
        case 'attr': {
          const obj = yield* this.eval(e.a, local);
          const m = this.methode(obj, e.nom, e.l);
          return m;
        }
        case 'appel': {
          const f = yield* this.eval(e.f, local);
          const args = [];
          for (const a of e.args) args.push(yield* this.eval(a, local));
          const kw = {};
          for (const k in e.kw) kw[k] = yield* this.eval(e.kw[k], local);
          return yield* this.appeler(f, args, kw, e.l, e.f.nom);
        }
      }
      erreur('Expression inconnue.', e.l);
    }

    methode(obj, nom, l) {
      if (Array.isArray(obj)) {
        const m = { append: (a) => { obj.push(a[0]); return null; }, pop: (a) => obj.length ? obj.splice(a.length ? this.indice(obj, a[0], l) : obj.length - 1, 1)[0] : erreur('La liste est vide.', l), insert: (a) => { obj.splice(a[0], 0, a[1]); return null; }, index: (a) => { const k = obj.findIndex(x => egal(x, a[0])); if (k < 0) erreur("Cet élément n'est pas dans la liste.", l); return k; }, count: (a) => obj.filter(x => egal(x, a[0])).length, reverse: () => { obj.reverse(); return null; }, sort: () => { obj.sort((x, y) => x < y ? -1 : x > y ? 1 : 0); return null; } }[nom];
        if (m) return new Integree(nom, function* (a) { return m(a); });
      }
      if (typeof obj === 'string') {
        const m = { upper: () => obj.toUpperCase(), lower: () => obj.toLowerCase(), strip: () => obj.trim(), split: (a) => obj.split(a.length ? a[0] : /\s+/).filter(x => a.length || x), replace: (a) => obj.split(a[0]).join(a[1]), startswith: (a) => obj.startsWith(a[0]), endswith: (a) => obj.endsWith(a[0]) }[nom];
        if (m) return new Integree(nom, function* (a) { return m(a); });
      }
      if (obj instanceof Map) {
        const m = { get: (a) => obj.has(a[0]) ? obj.get(a[0]) : (a.length > 1 ? a[1] : null), keys: () => [...obj.keys()], values: () => [...obj.values()] }[nom];
        if (m) return new Integree(nom, function* (a) { return m(a); });
      }
      if (obj && obj.module) {
        if (obj.module.has(nom)) return obj.module.get(nom);
      }
      erreur(`« ${nom} » n'existe pas pour un(e) ${typeNom(obj)} dans le simulateur.`, l);
    }

    binaire(op, a, b, l) {
      const num = x => typeof x === 'number' || typeof x === 'boolean';
      if (op === '+') {
        if (num(a) && num(b)) return a + b;
        if (typeof a === 'string' && typeof b === 'string') return a + b;
        if (Array.isArray(a) && Array.isArray(b)) return a.concat(b);
        if (typeof a === 'string' || typeof b === 'string') erreur("On ne peut pas ajouter un texte et un nombre. Astuce : str(nombre) transforme un nombre en texte.", l);
      } else if (op === '*') {
        if (num(a) && num(b)) return a * b;
        if (typeof a === 'string' && typeof b === 'number') return a.repeat(Math.max(0, b));
        if (Array.isArray(a) && typeof b === 'number') { let r = []; for (let i = 0; i < b; i++) r = r.concat(a); return r; }
      } else if (num(a) && num(b)) {
        switch (op) {
          case '-': return a - b;
          case '/': if (b == 0) erreur('Division par zéro !', l); return a / b;
          case '//': if (b == 0) erreur('Division par zéro !', l); return Math.floor(a / b);
          case '%': if (b == 0) erreur('Division par zéro !', l); return ((a % b) + b) % b;
          case '**': return a ** b;
        }
      }
      erreur(`On ne peut pas faire « ${op} » entre un(e) ${typeNom(a)} et un(e) ${typeNom(b)}.`, l);
    }

    comparer(op, a, b, l) {
      switch (op) {
        case '==': return egal(a, b);
        case '!=': return !egal(a, b);
        case 'is': return a === b;
        case 'is not': return a !== b;
        case 'in': case 'not in': {
          let r;
          if (Array.isArray(b)) r = b.some(x => egal(x, a));
          else if (typeof b === 'string') r = b.includes(a);
          else if (b instanceof Map) r = b.has(a);
          else erreur(`« in » ne marche pas avec un(e) ${typeNom(b)}.`, l);
          return op === 'in' ? r : !r;
        }
      }
      const ok = (typeof a === 'number' || typeof a === 'boolean') && (typeof b === 'number' || typeof b === 'boolean') || (typeof a === 'string' && typeof b === 'string');
      if (!ok) erreur(`On ne peut pas comparer un(e) ${typeNom(a)} et un(e) ${typeNom(b)} avec « ${op} ».`, l);
      switch (op) {
        case '<': return a < b;
        case '>': return a > b;
        case '<=': return a <= b;
        case '>=': return a >= b;
      }
    }

    *appeler(f, args, kw, l, nomAffiche) {
      if (f instanceof Integree) {
        const ligne = this.ligne;
        const r = yield* f.fn(args, kw, l);
        this.ligne = ligne;
        return r === undefined ? null : r;
      }
      if (f instanceof FonctionPy) {
        const d = f.def;
        const local = { vars: new Map(), globaux: new Set(), def: d };
        // noms déclarés « global » dans la fonction
        const chercherGlobaux = liste => {
          for (const s of liste) {
            if (s.t === 'global') s.noms.forEach(n => local.globaux.add(n));
            if (s.corps && s.t !== 'def') chercherGlobaux(s.corps);
            if (s.branches) s.branches.forEach(b => chercherGlobaux(b.corps));
            if (s.sinon) chercherGlobaux(s.sinon);
          }
        };
        chercherGlobaux(d.corps);
        if (args.length > d.params.length) erreur(`${d.nom}() reçoit trop de valeurs (${args.length} au lieu de ${d.params.length} au plus).`, l);
        for (let i = 0; i < d.params.length; i++) {
          const pr = d.params[i];
          let v;
          if (i < args.length) v = args[i];
          else if (pr.nom in kw) v = kw[pr.nom];
          else if (pr.def) v = yield* this.eval(pr.def, null);
          else erreur(`Il manque la valeur « ${pr.nom} » pour ${d.nom}().`, l);
          local.vars.set(pr.nom, v);
        }
        if (this.profondeur > 200) erreur('Trop de fonctions qui s\'appellent les unes les autres.', l);
        this.profondeur = (this.profondeur || 0) + 1;
        const ligne = this.ligne;
        try {
          yield* this.corps(d.corps, local);
        } catch (e) {
          if (e instanceof Interruption && e.t === 'return') return e.v;
          throw e;
        } finally {
          this.profondeur--;
          this.ligne = ligne;
        }
        return null;
      }
      erreur(`« ${nomAffiche || versTexte(f)} » n'est pas une fonction : on ne peut pas l'appeler avec des parenthèses.`, l);
    }
  }

  /* Fonctions Python de base */
  function integreesDeBase(sortie) {
    const m = new Map();
    const def = (nom, fn) => m.set(nom, new Integree(nom, fn));
    const nombre = (v, nom, l) => { if (typeof v !== 'number' && typeof v !== 'boolean') erreur(`${nom}() attend un nombre, pas un(e) ${typeNom(v)}.`, l); return +v; };
    def('print', function* (args, kw) {
      sortie(args.map(a => versTexte(a)).join(kw.sep !== undefined ? kw.sep : ' ') + (kw.end !== undefined ? kw.end : '\n'));
    });
    def('range', function* (args, kw, l) {
      args.forEach(a => { if (!Number.isInteger(a)) erreur('range() attend des nombres entiers.', l); });
      let [a, b, pas] = args.length === 1 ? [0, args[0], 1] : [args[0], args[1], args[2] || 1];
      if (pas === 0) erreur('Le pas de range() ne peut pas être 0.', l);
      const r = [];
      for (let i = a; pas > 0 ? i < b : i > b; i += pas) { r.push(i); if (r.length > 100000) erreur('range() trop grand.', l); }
      return r;
    });
    def('len', function* ([v], kw, l) {
      if (Array.isArray(v) || typeof v === 'string') return v.length;
      if (v instanceof Map) return v.size;
      erreur(`len() ne marche pas avec un(e) ${typeNom(v)}.`, l);
    });
    def('abs', function* ([v], kw, l) { return Math.abs(nombre(v, 'abs', l)); });
    def('round', function* ([v, n], kw, l) {
      v = nombre(v, 'round', l);
      if (n) { const f = 10 ** n; return Math.round(v * f) / f; }
      const r = Math.round(v);
      return (Math.abs(v % 1) === 0.5 && r % 2 !== 0) ? r - 1 : r; // arrondi « au pair » comme Python
    });
    def('int', function* ([v], kw, l) {
      if (typeof v === 'string') { const n = parseInt(v, 10); if (isNaN(n)) erreur(`« ${v} » n'est pas un nombre entier.`, l); return n; }
      return Math.trunc(nombre(v, 'int', l));
    });
    def('float', function* ([v], kw, l) {
      if (typeof v === 'string') { const n = parseFloat(v); if (isNaN(n)) erreur(`« ${v} » n'est pas un nombre.`, l); return n; }
      return nombre(v, 'float', l);
    });
    def('str', function* ([v]) { return versTexte(v); });
    def('bool', function* ([v]) { return vrai(v); });
    def('list', function* ([v]) { return v === undefined ? [] : Array.isArray(v) ? v.slice() : typeof v === 'string' ? [...v] : v instanceof Map ? [...v.keys()] : []; });
    def('min', function* (args, kw, l) { const v = args.length === 1 ? args[0] : args; if (!v.length) erreur('min() a besoin de valeurs.', l); return v.reduce((a, b) => b < a ? b : a); });
    def('max', function* (args, kw, l) { const v = args.length === 1 ? args[0] : args; if (!v.length) erreur('max() a besoin de valeurs.', l); return v.reduce((a, b) => b > a ? b : a); });
    def('sum', function* ([v]) { return v.reduce((a, b) => a + b, 0); });
    def('isinstance', function* () { return true; });
    let graine = 12345;
    const alea = () => { graine = (graine * 1103515245 + 12345) & 0x7fffffff; return graine / 0x7fffffff; };
    const random = new Map();
    random.set('randint', new Integree('randint', function* ([a, b]) { return a + Math.floor(Math.random() * (b - a + 1)); }));
    random.set('random', new Integree('random', function* () { return Math.random(); }));
    random.set('choice', new Integree('choice', function* ([v]) { return v[Math.floor(Math.random() * v.length)]; }));
    void alea;
    m.set('random', { module: random });
    m.set('randint', random.get('randint'));
    m.set('choice', random.get('choice'));
    return m;
  }

  global.PySim = { analyser, Interpreteur, Integree, PyErreur, integreesDeBase, versTexte, compterInstructions, erreur };
})(window);
