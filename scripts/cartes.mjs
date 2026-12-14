// Dessine les deux colonnes du profil (cartes/gauche.svg et cartes/droite.svg) à partir des données publiques de GitHub.
// Aucune dépendance. Lancé chaque jour par .github/workflows/cartes.yml
import { mkdirSync, writeFileSync } from 'node:fs'

const USER = process.env.PROFIL || process.env.GITHUB_REPOSITORY_OWNER
const TOKEN = process.env.GITHUB_TOKEN
if (!USER || !TOKEN) throw new Error('PROFIL et GITHUB_TOKEN sont nécessaires')

const entetes = { authorization: 'Bearer ' + TOKEN, 'user-agent': 'cartes-profil' }
async function api(chemin, accept = 'application/vnd.github+json') {
  const r = await fetch('https://api.github.com/' + chemin, { headers: { ...entetes, accept } })
  if (r.status === 409) return [] // dépôt vide
  if (!r.ok) throw new Error(chemin + ' : ' + r.status)
  return accept.includes('raw') ? r.text() : r.json()
}

// ---------- Données ----------
const requete = `query($u:String!){ user(login:$u){
  name login createdAt avatarUrl(size:80) followers{totalCount}
  repositories(first:100, privacy:PUBLIC, ownerAffiliations:OWNER, isFork:false, orderBy:{field:PUSHED_AT,direction:DESC}){
    nodes{ name description stargazerCount forkCount diskUsage watchers{totalCount} licenseInfo{spdxId} primaryLanguage{name}
      releases(first:1, orderBy:{field:CREATED_AT,direction:DESC}){totalCount nodes{tagName publishedAt}} } }
  contributionsCollection{ totalCommitContributions contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount weekday } } } }
}}`
const rep = await fetch('https://api.github.com/graphql', { method: 'POST', headers: entetes, body: JSON.stringify({ query: requete, variables: { u: USER } }) }).then((r) => r.json())
if (rep.errors) throw new Error(JSON.stringify(rep.errors))
const moi = rep.data.user
const depots = moi.repositories.nodes
const cal = moi.contributionsCollection.contributionCalendar
const semaines = cal.weeks.map((s) => s.contributionDays)
const jours = semaines.flat()

const EXT = { js: 'JavaScript', mjs: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', cs: 'C#', html: 'HTML', css: 'CSS', py: 'Python', ps1: 'PowerShell', sh: 'Shell', md: 'Markdown', yml: 'YAML', json: 'JSON' }
const octets = {}, activite = {}, commits = []
for (const d of depots) {
  const langues = await api(`repos/${USER}/${d.name}/languages`)
  if (langues.HTML) { // les images collées dans les pages (base64) ne sont pas du code
    const arbre = await api(`repos/${USER}/${d.name}/git/trees/HEAD?recursive=1`)
    for (const f of arbre.tree.filter((x) => x.type === 'blob' && /\.html?$/i.test(x.path))) {
      const t = await api(`repos/${USER}/${d.name}/git/blobs/${f.sha}`, 'application/vnd.github.raw+json')
      for (const m of t.matchAll(/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g)) langues.HTML -= m[0].length
    }
  }
  for (const [l, n] of Object.entries(langues)) if (n > 0) octets[l] = (octets[l] || 0) + n
  for (let page = 1; page <= 10; page++) {
    const lot = await api(`repos/${USER}/${d.name}/commits?per_page=100&page=${page}`)
    for (const c of lot) if (c.author?.login === USER) commits.push({ depot: d.name, sha: c.sha, quand: new Date(c.commit.author.date) })
    if (lot.length < 100) break
  }
}
commits.sort((u, v) => v.quand - u.quand)
const heures = Array(24).fill(0), jourSem = Array(7).fill(0)
for (const c of commits) { heures[c.quand.getUTCHours()]++; jourSem[c.quand.getUTCDay()]++ } // Abidjan = UTC
for (const c of commits.slice(0, 60)) {
  const detail = await api(`repos/${USER}/${c.depot}/commits/${c.sha}`)
  for (const f of detail.files || []) { const l = EXT[f.filename.split('.').pop().toLowerCase()]; if (l) activite[l] = (activite[l] || 0) + f.additions }
}
const avatar = await fetch(moi.avatarUrl).then(async (r) => `data:${r.headers.get('content-type')};base64,` + Buffer.from(await r.arrayBuffer()).toString('base64'))

// ---------- Outils de dessin ----------
const L = 480
const x = (s) => String(s).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)
const s = (n, mot, pluriel = mot.split(' ').map((m) => m + 's').join(' ')) => `${n} ${n > 1 ? pluriel : mot}`
const somme = (f) => depots.reduce((a, d) => a + f(d), 0)
const teinte = (hex, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')
const VERTS = ['', '#9be9a8', '#40c463', '#30a14e', '#216e39']
const max = Math.max(1, ...jours.map((j) => j.contributionCount))
const niveau = (n) => (n ? Math.min(4, Math.ceil((n / max) * 4)) : 0)
const pct = (p) => (p < .01 ? '< 1' : Math.round(p * 100)) + ' %'
const couper = (t, n) => (t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t)

// Petites icônes au trait, 16 × 16
const IC = {
  horloge: '<circle cx="8" cy="8" r="6.3"/><path d="M8 4.3V8l2.5 1.6"/>',
  gens: '<circle cx="6" cy="5.2" r="2.6"/><path d="M1.4 13.6c.4-2.9 2.2-4.2 4.6-4.2s4.200 1.300 4.600 4.200M10.600 2.800a2.500 2.500 0 0 1 0 4.800M12.200 9.800c1.400.6 2.200 1.800 2.400 3.800"/>',
  depot: '<path d="M3 12.600V3.200C3 2.300 3.700 1.700 4.500 1.700H13v9.600H4.300c-.8 0-1.300.6-1.300 1.300s.5 1.600 1.300 1.600H13v-2.900M6 4.500h4"/>',
  balance: '<path d="M8 1.800v12.400M5 14.200h6M2.600 3.800h10.800M3.800 4 1.700 9.200c.9 1.300 3.300 1.300 4.200 0zM12.200 4l-2.100 5.200c.9 1.300 3.300 1.300 4.200 0z"/>',
  etiquette: '<path d="M1.900 2.800v4.700l6.700 6.700 5.600-5.600-6.700-6.700H2.800zM5 5h.01"/>',
  disque: '<ellipse cx="8" cy="3.700" rx="5.600" ry="2.100"/><path d="M2.400 3.700v8.600c0 1.200 2.500 2.100 5.600 2.100s5.600-.9 5.600-2.100V3.700M2.400 8c0 1.200 2.500 2.100 5.600 2.100s5.600-.9 5.600-2.100"/>',
  commit: '<circle cx="8" cy="8" r="3"/><path d="M.8 8H5M11 8h4.200"/>',
  etoile: '<path d="m8 1.600 2 4.100 4.500.6-3.300 3.100.8 4.500L8 11.700l-4 2.200.8-4.500L1.500 6.300 6 5.700z"/>',
  fourche: '<circle cx="4" cy="3.200" r="1.700"/><circle cx="12" cy="3.200" r="1.700"/><circle cx="8" cy="12.800" r="1.700"/><path d="M4 4.900v1.300C4 7.300 4.800 8 5.800 8h4.400c1 0 1.800-.7 1.800-1.800V4.900M8 8v3.100"/>',
  oeil: '<path d="M1 8c1.700-3 4.100-4.600 7-4.600S13.300 5 15 8c-1.700 3-4.100 4.600-7 4.600S2.700 11 1 8z"/><circle cx="8" cy="8" r="2.100"/>',
  ampoule: '<path d="M5.700 11.300C4 10.200 3.200 8.700 3.200 6.700a4.800 4.800 0 0 1 9.600 0c0 2-.8 3.500-2.500 4.600zM6.200 14.200h3.600"/>',
  agenda: '<rect x="1.900" y="3" width="12.200" height="11.200" rx="1.500"/><path d="M1.900 6.600h12.200M5 1.400v3M11 1.400v3"/>',
  flamme: '<path d="M8.300 1.500c.5 2.500 4.200 4.100 4.200 7.900A4.500 4.500 0 0 1 8 14.300a4.500 4.500 0 0 1-4.500-4.700c0-1.500.6-2.600 1.500-3.500.3 1.300.9 1.900 1.600 2.200C6.300 5.500 6.800 3.100 8.300 1.500z"/>',
  courbe: '<path d="M1.800 1.800v12.400h12.400M4.500 10.500l3-3.500 2.300 2 4-4.700"/>',
  code: '<path d="M5 4 1.300 8 5 12M11 4l3.700 4L11 12"/>',
  fusee: '<path d="M9.500 10.800 5.200 6.500C6.500 3.400 9.400 1.700 14.200 1.800c.1 4.800-1.600 7.700-4.700 9zM5.200 6.500l-3 .4-.9 2 2.800.4M9.500 10.800l-.4 3-2 .9-.4-2.800M2 14l2.200-2.200"/><circle cx="10.300" cy="5.700" r="1.100"/>',
}
const icone = (nom, px, py, cl = 'i') => `<g class="${cl}" transform="translate(${px} ${py})">${IC[nom]}</g>`
const titre = (nom, t, y) => icone(nom, 4, y - 13, 'it') + `<text class="t" x="28" y="${y}">${x(t)}</text>`
const ligne = (nom, t, px, y) => icone(nom, px, y - 12.500) + `<text class="d" x="${px + 24}" y="${y}">${x(t)}</text>`

const feuille = (H, resume, corps) => `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${H}" viewBox="0 0 ${L} ${H}" role="img" aria-label="${x(resume)}">
<style>
text{font-family:'Segoe UI',Ubuntu,'Helvetica Neue',Arial,sans-serif;fill:#57606a;font-size:14px}
.nom{font-size:21px;font-weight:700;fill:#0969da}.t{font-size:17px;fill:#0969da}.st{font-size:14px;fill:#0969da}.p{font-size:11.500px}
.i,.it{fill:none;stroke:#57606a;stroke-width:1.300;stroke-linecap:round;stroke-linejoin:round}
.v0{fill:#dfe3e8}.v0b{fill:#c8ced5}.v0c{fill:#b4bbc4}
@media (prefers-color-scheme:dark){text{fill:#9198a1}.nom,.t,.st{fill:#2f81f7}.i,.it{stroke:#9198a1}.v0{fill:#e6e9ed}.v0b{fill:#bcc3cb}.v0c{fill:#9aa2ab}}
</style>
${corps}
</svg>
`
function barres(valeurs, noms, x0, base, pas, large, haut) {
  const m = Math.max(1, ...valeurs)
  return valeurs.map((v, i) => {
    const h = v ? Math.max(large, (v / m) * haut) : 0, cx = x0 + i * pas, mil = cx + large / 2
    return (v ? `<rect x="${cx}" y="${(base - h).toFixed(1)}" width="${large}" height="${h.toFixed(1)}" rx="${large / 2}" fill="${VERTS[Math.max(1, Math.ceil((v / m) * 4))]}"/><text class="p" x="${mil}" y="${(base - h - 5).toFixed(1)}" text-anchor="middle">${v}</text>` : '') +
      `<text class="p" x="${mil}" y="${base + 16}" text-anchor="middle">${noms[i]}</text>`
  }).join('')
}

// ---------- Colonne gauche ----------
const mois = Math.max(1, Math.floor((Date.now() - new Date(moi.createdAt)) / (30.44 * 864e5)))
const age = mois < 12 ? `${mois} mois` : s(Math.floor(mois / 12), 'an')
const licences = {}
for (const d of depots) if (d.licenseInfo && d.licenseInfo.spdxId !== 'NOASSERTION') licences[d.licenseInfo.spdxId] = (licences[d.licenseInfo.spdxId] || 0) + 1
const licence = Object.entries(licences).sort((u, v) => v[1] - u[1])[0]?.[0]
const ko = somme((d) => d.diskUsage || 0)
const poids = ko >= 1e6 ? (ko / 1e6).toFixed(2).replace('.', ',') + ' Go' : ko >= 1000 ? (ko / 1000).toFixed(1).replace('.', ',') + ' Mo' : ko + ' Ko'
const actifs = new Set(commits.map((c) => c.depot)).size
const totalAct = Object.values(activite).reduce((u, v) => u + v, 0) || 1
const act = Object.entries(activite).sort((u, v) => v[1] - u[1]).slice(0, 4)
const gauche = feuille(548, `${moi.name || moi.login}, sur GitHub depuis ${age}, ${s(depots.length, 'dépôt public')}, ${s(commits.length, 'commit public')}`, `
<clipPath id="rond"><circle cx="13" cy="20" r="12"/></clipPath><image href="${avatar}" x="1" y="8" width="24" height="24" clip-path="url(#rond)"/>
<text class="nom" x="33" y="27">${x(moi.name || moi.login)}</text>
${ligne('horloge', 'Sur GitHub depuis ' + age, 4, 56)}${ligne('gens', s(moi.followers.totalCount, 'abonné'), 4, 80)}
${jours.slice(-14).map((j, i) => `<rect class="${j.contributionCount ? '' : 'v0'}" ${j.contributionCount ? `fill="${VERTS[niveau(j.contributionCount)]}"` : ''} x="${254 + i * 16}" y="45" width="12" height="12" rx="2"/>`).join('')}
${ligne('commit', 'Actif sur ' + s(actifs, 'dépôt'), 254, 80)}
${titre('depot', s(depots.length, 'dépôt public'), 114)}
${ligne('balance', licence ? 'Licence préférée : ' + licence : 'Pas de licence préférée', 4, 140)}${ligne('etiquette', s(somme((d) => d.releases.totalCount), 'version publiée', 'versions publiées'), 4, 164)}
${ligne('disque', poids + ' utilisés', 4, 188)}
${ligne('etoile', s(somme((d) => d.stargazerCount), 'étoile'), 254, 140)}${ligne('fourche', s(somme((d) => d.forkCount), 'fork'), 254, 164)}${ligne('oeil', s(somme((d) => d.watchers.totalCount), 'observateur'), 254, 188)}
${titre('ampoule', 'Habitudes de code et activité récente', 224)}
<text class="st" x="240" y="252" text-anchor="middle">Commits par heure de la journée</text>
${barres(heures, heures.map((_, i) => String(i).padStart(2, '0')), 8, 348, 19.500, 12, 66)}
<text class="st" x="118" y="398" text-anchor="middle">Commits par jour</text>
${barres([1, 2, 3, 4, 5, 6, 0].map((i) => jourSem[i]), ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'], 10, 506, 34, 12, 74)}
<text class="st" x="370" y="398" text-anchor="middle">Activité par langage</text>
${act.map(([l, n], i) => `<text class="p" x="340" y="${432 + i * 26}" text-anchor="end">${x(l)}</text><rect x="348" y="${423 + i * 26}" width="${Math.max(4, (n / totalAct) * 88).toFixed(1)}" height="10" rx="5" fill="${VERTS[Math.max(1, Math.ceil((n / totalAct) * 4))]}"/><text class="p" x="${(354 + Math.max(4, (n / totalAct) * 88)).toFixed(1)}" y="${432 + i * 26}">${pct(n / totalAct)}</text>`).join('')}`)

// ---------- Colonne droite ----------
let serie = 0
for (let i = jours.length - 1 - (jours.at(-1).contributionCount ? 0 : 1); i >= 0 && jours[i].contributionCount; i--) serie++
const debut = jours.findIndex((j) => j.contributionCount)
const parJour = debut < 0 ? 0 : cal.totalContributions / (jours.length - debut)
const a = 6.300, b = 3.600, blocs = [] // grille isométrique
semaines.forEach((sem, i) => sem.forEach((j) => {
  const n = niveau(j.contributionCount), h = n ? 8 + 40 * (j.contributionCount / max) : 1.500
  const px = 60 + i * a - j.weekday * a, py = 48 + i * b + j.weekday * b
  const c = VERTS[n], A = a * .9, B = b * .9
  const P = (...p) => p.map(([u, v]) => (px + u).toFixed(1) + ',' + (py + v).toFixed(1)).join(' ')
  const f = (cl, k) => (n ? `fill="${teinte(c, k)}"` : `class="${cl}"`)
  blocs.push([i + j.weekday, `<polygon points="${P([-A, B - h], [0, 2 * B - h], [0, 2 * B], [-A, B])}" ${f('v0b', .75)}/><polygon points="${P([0, 2 * B - h], [A, B - h], [A, B], [0, 2 * B])}" ${f('v0c', .55)}/><polygon points="${P([0, -h], [A, B - h], [0, 2 * B - h], [-A, B - h])}" ${f('v0', 1)}/>`])
}))
const tousOctets = Object.values(octets).reduce((u, v) => u + v, 0) || 1
const COUL = { 'C#': '#3fb950', HTML: '#e34c26', JavaScript: '#f1e05a', PowerShell: '#2f81f7', Python: '#3572a5', CSS: '#8957e5', TypeScript: '#3178c6', Shell: '#89e051' }
const langs = Object.entries(octets).sort((u, v) => v[1] - u[1]).slice(0, 6).map(([nom, n], i) => ({ nom, part: n / tousOctets, coul: COUL[nom] || ['#db61a2', '#d29922', '#8b949e'][i % 3] }))
const sommeParts = langs.reduce((u, l) => u + Math.max(.01, l.part), 0)
let pos = 4
const ruban = langs.map((l) => { const w = (Math.max(.01, l.part) / sommeParts) * 472; const r = `<rect x="${pos.toFixed(1)}" y="300" width="${(w + .3).toFixed(1)}" height="9" fill="${l.coul}"/>`; pos += w; return r }).join('')
const colonnes = 3
const projets = depots.filter((d) => d.name !== USER).slice(0, 3)
const derniere = depots.filter((d) => d.releases.nodes[0]?.publishedAt).sort((u, v) => v.releases.nodes[0].publishedAt.localeCompare(u.releases.nodes[0].publishedAt))[0]
const jma = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const droite = feuille(548, `${s(cal.totalContributions, 'contribution')} en un an. Langages : ${langs.map((l) => l.nom + ' ' + pct(l.part)).join(', ')}`, `
${titre('agenda', 'Calendrier des contributions', 27)}
${blocs.sort((u, v) => u[0] - v[0]).map((k) => k[1]).join('')}
${ligne('flamme', 'Série en cours : ' + s(serie, 'jour'), 254, 62)}${ligne('courbe', '≈ ' + parJour.toFixed(2).replace('.', ',') + ' contribution par jour', 254, 86)}
${ligne('commit', s(cal.totalContributions, 'contribution') + ' en un an', 4, 236)}
${titre('code', 'Langages les plus utilisés', 284)}
<clipPath id="r"><rect x="4" y="300" width="472" height="9" rx="4.500"/></clipPath><g clip-path="url(#r)">${ruban}</g>
${langs.map((l, i) => { const px = 10 + (i % colonnes) * 160, py = 330 + Math.floor(i / colonnes) * 22; return `<circle cx="${px}" cy="${py - 4.500}" r="4.500" fill="${l.coul}"/><text x="${px + 12}" y="${py}">${x(l.nom)} ${pct(l.part)}</text>` }).join('')}
${titre('depot', 'Projets récents', 384)}
${projets.map((d, i) => `<text class="st" x="28" y="${410 + i * 44}">${x(d.name)}</text><text class="p" x="472" y="${410 + i * 44}" text-anchor="end">${x(d.primaryLanguage?.name || '')}</text><text class="p" x="28" y="${427 + i * 44}">${x(couper(d.description || 'Sans description', 76))}</text>`).join('')}
${derniere ? titre('fusee', 'Dernière version', 506) + `<text x="28" y="530">${x(derniere.name)} ${x(derniere.releases.nodes[0].tagName)}, le ${jma(derniere.releases.nodes[0].publishedAt)}</text>` : ''}`)

mkdirSync('cartes', { recursive: true })
writeFileSync('cartes/gauche.svg', gauche)
writeFileSync('cartes/droite.svg', droite)
console.log('Cartes dessinées :', s(cal.totalContributions, 'contribution') + ',', s(commits.length, 'commit') + ',', langs.map((l) => l.nom).join(' '))
