import ciqualFoods from '@/lib/data/ciqual.json'

const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const normalizedNames = ciqualFoods.map(f => norm(f.name))

// Plats et préparations : rarement ce que le sportif cherche quand il tape « poulet » ou
// « banane ». Ils passent après l'aliment de base (test personas : « Poulet au curry,
// préemballé » en 1er et le filet grillé en 7e, « Banane plantain » avant la banane).
const PREPARE = /\b(preemballee?s?|semi-conserve|sucree?s?|aromatisee?s?|enrichie?s?|prelevee?s?|aliment moyen|au|aux|a la|et|avec|sur lit)\b/g

function score(nomNorm, q) {
  // « banane, … » (l'aliment lui-même, décliné) passe avant « banane plantain » ou « banane au … »
  const base = nomNorm.startsWith(`${q},`) || nomNorm === q ? 0 : 1
  const prepare = (nomNorm.match(PREPARE) || []).length
  return base * 1000 + prepare * 100 + nomNorm.length
}

// Les mots peuvent apparaître dans un ordre différent de celui du libellé CIQUAL
// (ex. "flocons avoine" doit trouver "Flocons d'avoine") : on exige juste que chaque
// mot de la recherche apparaisse quelque part, puis on classe par pertinence.
export function rechercherCiqual(query, limite = 10) {
  const q = norm(query || '')
  if (!q) return []
  const tokens = q.split(/\s+/).filter(Boolean)
  const startsWith = [], contains = [], allTokens = []

  for (let i = 0; i < ciqualFoods.length; i++) {
    const n = normalizedNames[i]
    if (n.startsWith(q)) startsWith.push(i)
    else if (n.includes(q)) contains.push(i)
    else if (tokens.length > 1 && tokens.every(t => n.includes(t))) allTokens.push(i)
  }
  const trier = liste => liste.sort((a, b) => score(normalizedNames[a], q) - score(normalizedNames[b], q))
  return [...trier(startsWith), ...trier(contains), ...trier(allTokens)].slice(0, limite).map(i => ciqualFoods[i])
}

// Produits courants absents de CIQUAL : on propose les équivalents nutritionnels les plus
// proches (libellés exacts), annoncés comme tels au sportif. Skyr ≈ 10-11 g de protéines /100 g.
const EQUIVALENTS = {
  skyr: ['Spécialité laitière riche en protéines, nature', 'Fromage blanc, nature, 0% MG'],
  'yaourt grec': ['Yaourt à la grecque nature, au lait de brebis'],
  'flocons d avoine': ['Avoine, crue'],
  whey: ['Spécialité laitière riche en protéines, nature'],
}

export function equivalentsCiqual(query) {
  const q = norm(query || '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
  const cle = Object.keys(EQUIVALENTS).find(k => q === k || q.startsWith(`${k} `))
  return cle ? EQUIVALENTS[cle].map(nom => ciqualParNomExact(nom)).filter(Boolean) : []
}

export function ciqualParId(id) {
  return ciqualFoods.find(f => f.id === id) || null
}

// Libellé CIQUAL exact (casse et accents ignorés) : utilisé par l'import de plans, où une
// correspondance approchée changerait l'aliment sans qu'on le voie.
export function ciqualParNomExact(nom) {
  const n = norm(nom || '')
  if (!n) return null
  const i = normalizedNames.indexOf(n)
  return i >= 0 ? ciqualFoods[i] : null
}
