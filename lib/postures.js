// Vignettes « posture » des mouvements : un pictogramme gris de profil dans la position du
// mouvement (suspendu pour une traction, en pont au sol pour un glute bridge…), muscles travaillés
// en rouge. Tout est dessiné ici en coordonnées : pas d'image externe, donc pas de droits à payer
// et un style identique partout. Les GIF Gym visual ont été écartés pour cette raison.
//
// Repère : viewBox 0 0 100 100, personnage tourné vers la droite, sol à y = 92.
// Chaque posture donne les articulations visibles (côté proche) ; bras2/jambe2 = membres du côté
// éloigné, dessinés plus clairs.

const SOL = 92

// Accessoires, en formes simples.
const sol = (y = SOL) => [{ t: 'ligne', a: [4, y], b: [96, y], w: 1.5, c: 'decor' }]
const barre = (y, x1 = 20, x2 = 80) => [{ t: 'ligne', a: [x1, y], b: [x2, y], w: 3, c: 'decor' }]
const disque = (x, y, r = 8) => [{ t: 'cercle', o: [x, y], r, w: 2.5, c: 'decor' }]
const banc = (x1, x2, y) => [
  { t: 'ligne', a: [x1, y], b: [x2, y], w: 4, c: 'decor' },
  { t: 'ligne', a: [x1 + 4, y], b: [x1 + 4, SOL], w: 2, c: 'decor' },
  { t: 'ligne', a: [x2 - 4, y], b: [x2 - 4, SOL], w: 2, c: 'decor' },
]
const haltere = (x, y) => [{ t: 'ligne', a: [x - 4, y], b: [x + 4, y], w: 2, c: 'decor' }, { t: 'cercle', o: [x - 4, y], r: 2.5, w: 0, c: 'decorPlein' }, { t: 'cercle', o: [x + 4, y], r: 2.5, w: 0, c: 'decorPlein' }]

// Muscles par défaut de chaque posture : servent quand le mouvement n'a pas de muscles saisis.
export const POSTURES = {
  suspendu: {
    decor: barre(8),
    tete: [55, 31], epaule: [48, 32], coude: [48, 21], main: [48, 8], hanche: [48, 61], genou: [50, 77], cheville: [48, 92], orteil: [51, 96],
    defaut: ['grand dorsal', 'biceps'],
  },
  suspenduJambes: {
    decor: barre(8),
    tete: [54, 29], epaule: [47, 32], coude: [48, 21], main: [48, 8], hanche: [47, 60], genou: [67, 56], cheville: [72, 73], orteil: [76, 75],
    defaut: ['abdominaux', 'psoas'],
  },
  pont: {
    decor: sol(),
    tete: [11, 85], epaule: [22, 87], coude: [33, 89], main: [44, 89], hanche: [50, 69], genou: [70, 61], cheville: [75, 88], orteil: [83, 90],
    defaut: ['fessiers', 'ischio-jambiers'],
  },
  hipThrust: {
    decor: [...sol(), ...banc(6, 30, 72)],
    tete: [18, 64], epaule: [26, 70], coude: [36, 74], main: [46, 70], hanche: [50, 68], genou: [70, 66], cheville: [72, 89], orteil: [80, 91],
    defaut: ['fessiers', 'ischio-jambiers'],
  },
  squat: {
    decor: sol(),
    tete: [52, 25], epaule: [47, 36], coude: [60, 44], main: [72, 42], hanche: [34, 64], genou: [64, 67], cheville: [49, 89], orteil: [57, 91],
    defaut: ['quadriceps', 'fessiers'],
  },
  fente: {
    decor: sol(),
    tete: [50, 18], epaule: [50, 29], coude: [50, 43], main: [50, 55], hanche: [50, 57], genou: [68, 64], cheville: [68, 89], orteil: [76, 91],
    jambe2: [[40, 80], [26, 88]],
    defaut: ['quadriceps', 'fessiers'],
  },
  charniere: {
    decor: [...sol(), ...disque(62, 76, 9)],
    tete: [72, 41], epaule: [62, 44], coude: [62, 58], main: [62, 73], hanche: [34, 52], genou: [50, 71], cheville: [48, 89], orteil: [57, 91],
    defaut: ['ischio-jambiers', 'fessiers', 'lombaires'],
  },
  rowing: {
    decor: [...sol(), ...haltere(58, 56)],
    tete: [72, 41], epaule: [62, 44], coude: [50, 50], main: [58, 56], hanche: [34, 52], genou: [50, 71], cheville: [48, 89], orteil: [57, 91],
    defaut: ['grand dorsal', 'trapèzes', 'biceps'],
  },
  pompe: {
    decor: sol(),
    tete: [20, 58], epaule: [29, 63], coude: [28, 76], main: [28, 90], hanche: [60, 69], genou: [75, 76], cheville: [90, 84], orteil: [93, 90],
    defaut: ['pectoraux', 'triceps'],
  },
  gainage: {
    decor: sol(),
    tete: [19, 67], epaule: [29, 72], coude: [28, 89], main: [40, 89], hanche: [60, 76], genou: [75, 80], cheville: [90, 84], orteil: [93, 90],
    defaut: ['abdominaux', 'obliques'],
  },
  coteGainage: {
    decor: sol(),
    tete: [22, 55], epaule: [28, 63], coude: [28, 89], main: [38, 89], hanche: [58, 74], genou: [74, 80], cheville: [90, 86], orteil: [92, 90],
    defaut: ['obliques', 'abdominaux'],
  },
  developpeCouche: {
    decor: [...sol(), ...banc(14, 70, 70), ...barre(36, 36, 52)],
    tete: [18, 63], epaule: [28, 65], coude: [36, 54], main: [44, 38], hanche: [58, 65], genou: [72, 56], cheville: [74, 89], orteil: [82, 91],
    defaut: ['pectoraux', 'triceps', 'deltoïde-antérieur'],
  },
  couche: {
    decor: sol(),
    tete: [12, 84], epaule: [22, 86], coude: [26, 74], main: [28, 62], hanche: [50, 86], genou: [58, 66], cheville: [76, 64], orteil: [80, 60],
    defaut: ['abdominaux', 'psoas'],
  },
  ventre: {
    decor: sol(),
    tete: [20, 77], epaule: [30, 82], coude: [20, 76], main: [10, 72], hanche: [56, 87], genou: [72, 88], cheville: [88, 85], orteil: [94, 87],
    defaut: ['lombaires', 'fessiers', 'trapèzes'],
  },
  extensionDos: {
    decor: [...sol(), { t: 'ligne', a: [40, 60], b: [74, 80], w: 4, c: 'decor' }, { t: 'ligne', a: [60, 72], b: [60, SOL], w: 2, c: 'decor' }],
    tete: [20, 52], epaule: [28, 55], coude: [26, 63], main: [24, 70], hanche: [50, 60], genou: [70, 72], cheville: [86, 82], orteil: [88, 88],
    defaut: ['lombaires', 'fessiers', 'ischio-jambiers'],
  },
  developpeDebout: {
    decor: sol(),
    tete: [46, 20], epaule: [49, 31], coude: [56, 20], main: [55, 6], hanche: [49, 59], genou: [50, 75], cheville: [49, 90], orteil: [57, 92],
    defaut: ['deltoïde-antérieur', 'triceps'],
  },
  curl: {
    decor: [...sol(), ...haltere(58, 38)],
    tete: [50, 20], epaule: [49, 31], coude: [49, 46], main: [58, 38], hanche: [49, 59], genou: [50, 75], cheville: [49, 90], orteil: [57, 92],
    defaut: ['biceps', 'avant-bras'],
  },
  elevation: {
    decor: sol(),
    tete: [50, 20], epaule: [49, 31], coude: [61, 33], main: [74, 34], hanche: [49, 59], genou: [50, 75], cheville: [49, 90], orteil: [57, 92],
    defaut: ['deltoïde-latéral', 'deltoïde-antérieur'],
  },
  debout: {
    decor: [...sol(), ...haltere(50, 64)],
    tete: [50, 20], epaule: [49, 31], coude: [50, 46], main: [50, 60], hanche: [49, 59], genou: [50, 75], cheville: [49, 90], orteil: [57, 92],
    defaut: ['avant-bras', 'trapèzes', 'abdominaux'],
  },
  mollets: {
    decor: sol(),
    tete: [50, 15], epaule: [49, 26], coude: [50, 41], main: [50, 55], hanche: [49, 54], genou: [50, 70], cheville: [51, 85], orteil: [58, 92],
    defaut: ['mollets'],
  },
  assis: {
    decor: [...sol(), ...banc(26, 56, 64)],
    tete: [40, 30], epaule: [40, 41], coude: [46, 54], main: [56, 56], hanche: [40, 62], genou: [60, 62], cheville: [66, 82], orteil: [72, 86],
    defaut: ['ischio-jambiers', 'quadriceps'],
  },
  tirageVertical: {
    decor: [...sol(), ...banc(26, 56, 64), ...barre(10, 28, 60)],
    tete: [42, 30], epaule: [40, 41], coude: [48, 27], main: [46, 12], hanche: [40, 62], genou: [60, 62], cheville: [62, 89], orteil: [70, 91],
    defaut: ['grand dorsal', 'biceps'],
  },
  dips: {
    decor: [...sol(), { t: 'ligne', a: [40, 52], b: [70, 52], w: 3, c: 'decor' }, { t: 'ligne', a: [64, 52], b: [64, SOL], w: 2, c: 'decor' }],
    tete: [54, 29], epaule: [50, 40], coude: [40, 45], main: [51, 52], hanche: [50, 66], genou: [53, 80], cheville: [40, 84], orteil: [37, 88],
    defaut: ['pectoraux', 'triceps'],
  },
  quadrupedie: {
    decor: sol(),
    tete: [22, 52], epaule: [30, 58], coude: [30, 74], main: [30, 90], hanche: [62, 58], genou: [62, 90], cheville: [80, 90], orteil: [84, 88],
    defaut: ['abdominaux', 'lombaires'],
  },
  saut: {
    decor: sol(),
    tete: [53, 12], epaule: [50, 23], coude: [57, 14], main: [61, 5], hanche: [49, 51], genou: [58, 64], cheville: [52, 79], orteil: [58, 82],
    defaut: ['quadriceps', 'fessiers', 'mollets'],
  },
  course: {
    decor: sol(),
    tete: [54, 16], epaule: [52, 27], coude: [62, 38], main: [70, 30], hanche: [49, 55], genou: [66, 62], cheville: [62, 78], orteil: [69, 79],
    bras2: [[42, 38], [36, 48]], jambe2: [[44, 73], [40, 90]],
    defaut: ['quadriceps', 'mollets', 'psoas'],
  },
}

// Muscle (clés de MUSCLE_GROUPS / parseMusclesFromText) → zone du pictogramme vu de profil.
const ZONE = {
  quadriceps: 'cuisse', 'ischio-jambiers': 'cuisse', adducteurs: 'cuisse',
  mollets: 'jambe', tibial: 'jambe', pieds: 'pied',
  fessiers: 'bassin', psoas: 'bassin',
  pectoraux: 'poitrine', 'deltoïde-antérieur': 'epaule', 'deltoïde-latéral': 'epaule', 'deltoïde-postérieur': 'epaule',
  'grand dorsal': 'tronc', lombaires: 'tronc', abdominaux: 'tronc', obliques: 'tronc', trapèzes: 'epaule',
  biceps: 'bras', triceps: 'bras', 'avant-bras': 'avantBras', cou: 'cou',
}

// Formes à dessiner, du fond vers l'avant. c = rôle de couleur ('gris', 'grisLoin', 'rouge',
// 'decor', 'decorPlein'), traduit en vraie couleur par le composant.
export function dessinPosture(cle, groupes) {
  const p = POSTURES[cle]
  const g = groupes && groupes.length ? groupes : p.defaut
  const zones = new Set(g.map(m => ZONE[m]).filter(Boolean))
  const c = z => (zones.has(z) ? 'rouge' : 'gris')
  const ligne = (a, b, w, couleur) => ({ t: 'ligne', a, b, w, c: couleur })
  const milieu = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
  const formes = [...(p.decor || [])]
  if (p.bras2) formes.push(ligne(p.epaule, p.bras2[0], 6, 'grisLoin'), ligne(p.bras2[0], p.bras2[1], 5, 'grisLoin'))
  if (p.jambe2) formes.push(ligne(p.hanche, p.jambe2[0], 8, 'grisLoin'), ligne(p.jambe2[0], p.jambe2[1], 6.5, 'grisLoin'))
  formes.push(ligne(p.epaule, p.hanche, 11, c('tronc')))
  formes.push(ligne(p.hanche, p.genou, 8, c('cuisse')), ligne(p.genou, p.cheville, 6.5, c('jambe')))
  // Pastilles par-dessus le tronc et la cuisse, sinon elles disparaissent sous les traits.
  if (zones.has('poitrine')) formes.push({ t: 'disque', o: milieu(p.epaule, p.hanche, 0.25), r: 5.5, c: 'rouge' })
  if (zones.has('bassin')) formes.push({ t: 'disque', o: p.hanche, r: 6.5, c: 'rouge' })
  if (p.orteil) formes.push(ligne(p.cheville, p.orteil, 4.5, c('pied')))
  formes.push(ligne(milieu(p.epaule, p.tete, 0.2), milieu(p.epaule, p.tete, 0.6), 4.5, c('cou')))
  formes.push({ t: 'disque', o: p.tete, r: 6.5, c: 'gris' })
  if (zones.has('epaule')) formes.push({ t: 'disque', o: p.epaule, r: 5.5, c: 'rouge' })
  formes.push(ligne(p.epaule, p.coude, 6, c('bras')), ligne(p.coude, p.main, 5, c('avantBras')))
  return formes
}

// Nom du mouvement (anglais le plus souvent, parfois français) → posture. Premier motif qui
// correspond gagne : les plus spécifiques d'abord. Pas de posture = silhouette face/dos.
const REGLES = [
  [/foot arch|massage|stretch|cars /, null],
  [/floor knee raise/, 'couche'],
  [/squat jump|jump squat|box jump|broad jump|tuck jump|vertical jump/, 'saut'],
  [/floor hip extension/, 'pont'],
  [/toes to (bar|ring)|hanging (knee|leg)|knee raise|captain/, 'suspenduJambes'],
  [/pull ?up|chin ?up|dead hang|hanging|scapula (pull|chin)|muscle up|traction/, 'suspendu'],
  [/pulldown|seated low bar pull/, 'tirageVertical'],
  [/hip thrust/, 'hipThrust'],
  [/glute bridge|hamstring bridge|hip lift|pont/, 'pont'],
  [/\bdips?\b/, 'dips'],
  [/side plank|copenhagen/, 'coteGainage'],
  [/push ?up|pompe|burpee/, 'pompe'],
  [/plank|gainage|shoulder tap|bear (hold|crawl|plank)|plank crawl|renegade/, 'gainage'],
  [/bench press|floor press|\bfly\b|pull ?over|skull|chest press|pec hold|landmine press/, 'developpeCouche'],
  [/dead ?bug|hollow|leg raise|leg lift|crunch|sit ?up|v up|tuck sit|seated pike|seated to lying|3d breathing|legs up the wall/, 'couche'],
  [/superman|prone|swimmer|\barch\b|y raise|flying goku|scorpion/, 'ventre'],
  [/back extension|hip extension|hyperextension|reverse hyper|good morning|ql extension/, 'extensionDos'],
  [/upright row/, 'elevation'],
  [/seated.*row|cable row|machine row/, 'assis'],
  [/row/, 'rowing'],
  [/rdl|romanian|deadlift|hinge|swing|jefferson|clean|snatch|toe touch/, 'charniere'],
  [/lunge|split squat|step ?up|fente|bulgarian|cossack/, 'fente'],
  [/squat|wall sit|leg press|sissy/, 'squat'],
  [/strict press|shoulder press|overhead|push press|jerk|press sequence|wall ball/, 'developpeDebout'],
  [/leg curl|hamstring curl|leg extension|nordic|hip abduction|hip adduction|seated/, 'assis'],
  [/curl|tricep|kickback/, 'curl'],
  [/lateral raise|front raise|rear delt|reverse fly|pull apart|shoulder.*rotation|face pull|cuban/, 'elevation'],
  [/calf|tibialis|toe walk/, 'mollets'],
  [/carry|shrug|farmer|suitcase/, 'debout'],
  [/cat cow|cat camel|bird dog|quadruped|child|crawl|lizard/, 'quadrupedie'],
  [/jump|pogo|hop|bound|skip|double under|single under|jumping jack/, 'saut'],
  [/run|sprint|walk|march|sled|ankling|butt kick|carioca|high knee/, 'course'],
]

export function postureDuMouvement(nom) {
  const n = (nom || '').toLowerCase()
  const regle = REGLES.find(([motif]) => motif.test(n))
  return regle ? regle[1] : null // motif associé à null : volontairement sans posture
}
