"use strict";
/* Espace coach : séances du jeudi chiffrées (coach.enc.json), déchiffrées dans le navigateur
   avec le mot de passe coach, + schémas de terrain dessinés en SVG.
   Utilise les globales de app.js (DATA, $, esc, show). */

const COACH = { seances: null, erreur: null, ouverte: 0, mdp: "", notes: [], licences: [], licCle: "", licOuvert: false, licVue: null };
const coachStore = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} },
};

// ------------------------------------------------------------ déchiffrement (AES-GCM, clé PBKDF2-SHA256)

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function coachDechiffrer(mdp) {
  const res = await fetch("coach.enc.json?t=" + Date.now(), { cache: "no-store" });
  if (!res.ok) throw new Error("absent");
  const enc = await res.json();
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(mdp), "PBKDF2", false, ["deriveKey"]);
  const cle = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: b64(enc.sel), iterations: enc.iter, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(enc.iv) }, cle, b64(enc.data));
  return JSON.parse(new TextDecoder().decode(clair));
}

async function coachOuvrir(mdp, memoriser) {
  try {
    const contenu = await coachDechiffrer(mdp);
    COACH.seances = (contenu.seances || []).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    COACH.notes = contenu.notes_staff || [];
    COACH.licences = contenu.licences || [];
    COACH.licCle = contenu.licences_cle || "";
    COACH.licTexte = contenu.licences_texte || [];
    COACH.videos = contenu.videos || [];
    COACH.erreur = null;
    COACH.mdp = mdp;
    if (memoriser) coachStore.set("coach-mdp", mdp);
  } catch (e) {
    COACH.seances = null;
    COACH.erreur = e.message === "absent" ? "Aucune séance publiée pour l'instant." : "Mot de passe incorrect.";
    coachStore.set("coach-mdp", "");
  }
  renderCoach();
}

// ------------------------------------------------------------ schémas de terrain (SVG)

const COUL = { navy: "#0b1f4d", rouge: "#e30613", vert: "#15803d", orange: "#ff7a1a", gris: "#4b5563", bois: "#ecc995", raquette: "#dcae72", ligne: "#ffffff" };

function schemaSVG(sc) {
  const t = sc.terrain || "demi";
  const L = t === "zone" ? sc.l : 15;
  const H = t === "zone" ? sc.h : t === "complet" ? 28 : 14;
  const S = t === "complet" ? 13 : t === "zone" ? Math.min(320 / L, 300 / H) : 22;   // pixels par mètre
  const M = 10;                                                                     // marge
  const P = (x, y) => [M + x * S, M + y * S];
  const f = (n) => n.toFixed(1);
  const W = L * S + 2 * M, Ht = H * S + 2 * M;
  let o = "";

  // --- sol et lignes
  o += `<rect x="${M}" y="${M}" width="${f(L * S)}" height="${f(H * S)}" rx="4" fill="${COUL.bois}" stroke="${COUL.ligne}" stroke-width="2.5"/>`;
  const demiTerrain = (haut) => {         // haut = true : panier en haut ; false : panier en bas (terrain complet)
    const Y = (y) => haut ? y : 28 - y;
    const [px, py] = P(5.05, haut ? 0 : 28 - 5.8);
    o += `<rect x="${f(px)}" y="${f(py)}" width="${f(4.9 * S)}" height="${f(5.8 * S)}" fill="${COUL.raquette}" stroke="${COUL.ligne}" stroke-width="2"/>`;
    const [cx, cy] = P(7.5, Y(5.8));
    o += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(1.8 * S)}" fill="none" stroke="${COUL.ligne}" stroke-width="2"/>`;
    const [ax, ay] = P(0.9, Y(2.99)), [bx, by] = P(14.1, Y(2.99));
    const [a0x, a0y] = P(0.9, Y(0)), [b0x, b0y] = P(14.1, Y(0));
    o += `<path d="M${f(a0x)} ${f(a0y)} L${f(ax)} ${f(ay)} A${f(6.75 * S)} ${f(6.75 * S)} 0 0 ${haut ? 0 : 1} ${f(bx)} ${f(by)} L${f(b0x)} ${f(b0y)}" fill="none" stroke="${COUL.ligne}" stroke-width="2"/>`;
    const [p1x, p1y] = P(6.6, Y(1.2)), [p2x] = P(8.4, 0);
    o += `<line x1="${f(p1x)}" y1="${f(p1y)}" x2="${f(p2x)}" y2="${f(p1y)}" stroke="#374151" stroke-width="3"/>`;
    const [hx, hy] = P(7.5, Y(1.575));
    o += `<circle cx="${f(hx)}" cy="${f(hy)}" r="${f(0.3 * S)}" fill="none" stroke="${COUL.orange}" stroke-width="2.5"/>`;
  };
  if (t === "demi") {
    demiTerrain(true);
    const [cx, cy] = P(7.5, 14);
    o += `<path d="M${f(cx - 1.8 * S)} ${f(cy)} A${f(1.8 * S)} ${f(1.8 * S)} 0 0 1 ${f(cx + 1.8 * S)} ${f(cy)}" fill="none" stroke="${COUL.ligne}" stroke-width="2"/>`;
  } else if (t === "complet") {
    demiTerrain(true); demiTerrain(false);
    const [lx, ly] = P(0, 14), [rx] = P(15, 0), [cx, cy] = P(7.5, 14);
    o += `<line x1="${f(lx)}" y1="${f(ly)}" x2="${f(rx)}" y2="${f(ly)}" stroke="${COUL.ligne}" stroke-width="2"/>`;
    o += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(1.8 * S)}" fill="none" stroke="${COUL.ligne}" stroke-width="2"/>`;
  } else if (sc.taille) {
    o += `<text x="${f(W - M - 6)}" y="${f(Ht - M - 6)}" text-anchor="end" class="sc-txt">${esc(sc.taille)}</text>`;
  }

  // --- pack line : ligne imaginaire à ~5 m du panier (demi-terrain, panier en haut)
  if (sc.packline && t === "demi") {
    const r = sc.packline === true ? 5 : sc.packline;
    const [g0x, g0y] = P(7.5 - r, 0), [gx, gy] = P(7.5 - r, 1.575), [dx, dy] = P(7.5 + r, 1.575), [d0x, d0y] = P(7.5 + r, 0);
    o += `<path d="M${f(g0x)} ${f(g0y)} L${f(gx)} ${f(gy)} A${f(r * S)} ${f(r * S)} 0 0 0 ${f(dx)} ${f(dy)} L${f(d0x)} ${f(d0y)}" fill="rgba(255,122,26,.13)" stroke="${COUL.orange}" stroke-width="3" stroke-dasharray="9 6"/>`;
  }

  // --- flèches
  const couleurFleche = { course: COUL.navy, passe: COUL.navy, dribble: COUL.navy, tir: COUL.rouge, rotation: COUL.gris, ensuite: COUL.gris };
  const fleche = (e) => {
    const type = e.style === "ensuite" ? "ensuite" : e.type;
    const c = e.def ? COUL.rouge : couleurFleche[type] || COUL.navy;   // def : déplacement d'un défenseur
    const [x1, y1] = P(...e.de), [x2, y2] = P(...e.a);
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;                     // normale
    const k = (e.courbe || 0) * S;
    const qx = (x1 + x2) / 2 + nx * k, qy = (y1 + y2) / 2 + ny * k;
    const pt = (u) => [(1 - u) ** 2 * x1 + 2 * (1 - u) * u * qx + u * u * x2, (1 - u) ** 2 * y1 + 2 * (1 - u) * u * qy + u * u * y2];
    let d;
    if (type === "dribble") {                                // ligne ondulée, droite sur la fin pour la pointe
      const n = Math.max(12, Math.round(len / 3)), amp = 0.17 * S, onde = 0.7 * S;
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n, [px, py] = pt(u), s = u * len;
        const w = u < 1 - 10 / len ? amp * Math.sin((2 * Math.PI * s) / onde) : 0;
        pts.push(`${f(px + nx * w)} ${f(py + ny * w)}`);
      }
      d = "M" + pts.join(" L");
    } else {
      d = `M${f(x1)} ${f(y1)} Q${f(qx)} ${f(qy)} ${f(x2)} ${f(y2)}`;
    }
    const tirets = { passe: "7 5", tir: "2 5", rotation: "9 6", ensuite: "6 6" }[type] || "";
    const epaisseur = type === "rotation" ? 3.5 : 2.2;
    const id = { [COUL.navy]: "n", [COUL.rouge]: "r", [COUL.gris]: "g" }[c];
    return `<path d="${d}" fill="none" stroke="${c}" stroke-width="${epaisseur}" stroke-linecap="round" ${tirets ? `stroke-dasharray="${tirets}"` : ""}
      marker-end="url(#fl-${id})" ${e.double ? `marker-start="url(#fl-${id}-d)"` : ""} ${type === "rotation" ? 'opacity=".75"' : ""}/>`;
  };

  // --- éléments (zones et tapis d'abord, puis flèches, puis joueurs et plots par-dessus)
  const els = sc.elements || [];
  for (const e of els.filter((x) => x.t === "zone" || x.t === "tapis")) {
    const [x, y] = P(e.x, e.y);
    if (e.t === "zone") {
      o += `<rect x="${f(x)}" y="${f(y)}" width="${f(e.l * S)}" height="${f(e.h * S)}" rx="8" fill="rgba(11,31,77,.12)" stroke="${COUL.navy}" stroke-width="2" stroke-dasharray="6 4"/>`;
      o += `<text x="${f(x + 6)}" y="${f(y + 15)}" class="sc-zone">${esc(e.label || "")}</text>`;
    } else {
      o += `<rect x="${f(x)}" y="${f(y)}" width="${f(e.l * S)}" height="${f(e.h * S)}" rx="5" fill="${COUL.gris}" opacity=".85"/>`;
      o += `<text x="${f(x + (e.l * S) / 2)}" y="${f(y + (e.h * S) / 2 + 4)}" text-anchor="middle" class="sc-tapis">${esc(e.label || "")}</text>`;
    }
  }
  for (const e of els.filter((x) => x.t === "fleche")) o += fleche(e);
  const R = Math.max(9, Math.min(12, 0.55 * S));
  for (const e of els) {
    const [x, y] = P(e.x ?? 0, e.y ?? 0);
    if (e.t === "plot") {
      const r = Math.max(6, 0.32 * S);
      o += `<path d="M${f(x)} ${f(y - r)} L${f(x + r * 0.9)} ${f(y + r * 0.6)} L${f(x - r * 0.9)} ${f(y + r * 0.6)} Z" fill="${COUL.orange}" stroke="#7c2d12" stroke-width="1.5"/>`;
    } else if (e.t === "att" || e.t === "def" || e.t === "coach") {
      const c = e.t === "att" ? COUL.navy : e.t === "def" ? COUL.rouge : COUL.vert;
      const lab = e.label || (e.t === "coach" ? "C" : "");
      o += `<g ${e.passif ? 'opacity=".55"' : ""}><circle cx="${f(x)}" cy="${f(y)}" r="${R}" fill="${c}" stroke="#fff" stroke-width="2"/>
        <text x="${f(x)}" y="${f(y + 4.5)}" text-anchor="middle" class="sc-lab">${esc(lab)}</text></g>`;
      if (e.ballon) o += `<circle cx="${f(x + R * 0.9)}" cy="${f(y + R * 0.9)}" r="${f(R * 0.5)}" fill="${COUL.orange}" stroke="#7c2d12" stroke-width="1.5"/>`;
    } else if (e.t === "texte") {
      o += `<text x="${f(x)}" y="${f(y)}" text-anchor="middle" class="sc-txt">${esc(e.txt)}</text>`;
    }
  }

  const marqueur = (id, c) => `
    <marker id="fl-${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${c}"/></marker>
    <marker id="fl-${id}-d" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${c}"/></marker>`;
  return `<svg class="schema" viewBox="0 0 ${f(W)} ${f(Ht)}" role="img" aria-label="Schéma de l'exercice">
    <defs>${marqueur("n", COUL.navy)}${marqueur("r", COUL.rouge)}${marqueur("g", COUL.gris)}</defs>${o}</svg>`;
}

const LEGENDE = `<div class="legende">
  <span><i class="lg att"></i>attaquant</span><span><i class="lg def"></i>défenseur</span><span><i class="lg coach"></i>coach</span>
  <span><i class="lg plot"></i>plot</span><span><i class="lg ballon"></i>ballon</span>
  <span><i class="lg trait"></i>course</span><span><i class="lg tirets"></i>passe</span><span><i class="lg onde">∿</i>dribble</span><span><i class="lg points"></i>tir</span>
  <span><i class="lg trait" style="border-color:#e30613"></i>course défenseur</span><span><i class="lg tirets" style="border-color:#ff7a1a;border-top-width:3px"></i>pack line</span>
</div>`;

// ------------------------------------------------------------ rendu de la page

function blocExercice(titre, duree, but, schema, consignes, points, num) {
  return `<div class="card exo">
    <div class="exo-head">${num ? `<span class="exo-num">${num}</span>` : ""}<div><div class="exo-titre">${esc(titre)}</div>${duree ? `<div class="small muted">⏱ ${esc(duree)}</div>` : ""}</div></div>
    ${but ? `<p class="exo-but">🎯 ${esc(but)}</p>` : ""}
    ${schema ? schemaSVG(schema) : ""}
    ${consignes?.length ? `<ul class="puces">${consignes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
    ${points?.length ? `<div class="exo-points">${points.map((p) => `<span class="cchip">✔ ${esc(p)}</span>`).join("")}</div>` : ""}
  </div>`;
}

// ------------------------------------------------------------ étirements de fin (communs à toutes les séances)

/** Bonhomme en traits : chaque partie = liste de points [x, y] reliés ; tête = [x, y]. Cadre 160 × 120, sol à y = 110. */
function bonhomme({ tete, tete2, traits, mur, decor = [], sol = true }) {
  const ligne = (pts) => `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${COUL.navy}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<svg viewBox="0 0 160 120" class="etir-svg" role="img">
    ${sol ? `<line x1="6" y1="111" x2="154" y2="111" stroke="${COUL.gris}" stroke-width="2" opacity=".5"/>` : ""}
    ${mur ? `<line x1="${mur}" y1="10" x2="${mur}" y2="111" stroke="${COUL.gris}" stroke-width="4" opacity=".6"/>` : ""}
    ${decor.map((pts) => `<polyline points="${pts.map((q) => q.join(",")).join(" ")}" fill="none" stroke="${COUL.gris}" stroke-width="3" opacity=".7"/>`).join("")}
    ${traits.map(ligne).join("")}
    ${[tete, tete2].filter(Boolean).map((t) => `<circle cx="${t[0]}" cy="${t[1]}" r="8" fill="${COUL.orange}" stroke="${COUL.navy}" stroke-width="2.5"/>`).join("")}
  </svg>`;
}

const ETIREMENTS = [
  { nom: "Quadriceps", txt: "Debout, attrape ton pied et ramène le talon vers la fesse. Genoux serrés, bassin droit.", duree: "30 s par jambe",
    fig: { tete: [70, 20], traits: [[[70, 29], [70, 64]], [[70, 64], [71, 87], [71, 109]], [[70, 64], [72, 90], [52, 72]], [[70, 38], [54, 70]], [[70, 38], [90, 50]]] } },
  { nom: "Mollets", txt: "Mains au mur, jambe arrière tendue, talon bien au sol. Pousse doucement le mur.", duree: "30 s par jambe",
    fig: { mur: 140, tete: [118, 30], traits: [[[90, 70], [112, 38]], [[112, 40], [138, 42]], [[90, 70], [108, 86], [112, 109]], [[90, 70], [52, 109]]] } },
  { nom: "Ischios", txt: "Assis, une jambe tendue devant. Avance le buste, dos droit, vers ton pied.", duree: "30 s par jambe",
    fig: { tete: [92, 64], traits: [[[50, 106], [84, 74]], [[50, 106], [134, 106], [136, 96]], [[50, 106], [62, 88], [76, 106]], [[80, 78], [122, 98]]] } },
  { nom: "Adducteurs (papillon)", txt: "Assis, plantes de pieds collées. Pousse doucement les genoux vers le sol avec les coudes.", duree: "30 s",
    fig: { tete: [80, 50], traits: [[[80, 58], [80, 98]], [[80, 98], [44, 90], [78, 106]], [[80, 98], [116, 90], [82, 106]], [[80, 66], [56, 92]], [[80, 66], [104, 92]]] } },
  { nom: "Fessiers", txt: "Allongé sur le dos, ramène un genou vers la poitrine avec les deux mains. L'autre jambe reste tendue.", duree: "30 s par jambe",
    fig: { tete: [22, 98], traits: [[[30, 100], [88, 102]], [[88, 102], [146, 104]], [[88, 102], [70, 68], [96, 74]], [[40, 100], [68, 72]]] } },
  { nom: "Psoas (fente)", txt: "Fente avant, genou arrière au sol. Avance le bassin, buste droit.", duree: "30 s par jambe",
    fig: { tete: [80, 26], traits: [[[80, 35], [80, 72]], [[80, 72], [108, 74], [108, 109]], [[80, 72], [60, 109], [30, 109]], [[80, 44], [104, 70]]] } },
];

/** Bloc détente (pliométrie) en début de séance : peu de sauts, de qualité, jambes fraîches. */
function blocDetente(b) {
  return `<div class="card exo">
    <div class="exo-titre">${b.icone || "🦘"} ${esc(b.titre || "Détente")}${b.duree ? ` <span class="muted small">· ${esc(b.duree)}</span>` : ""}</div>
    ${b.but ? `<p style="margin:8px 0 10px">${esc(b.but)}</p>` : ""}
    ${(b.cas || []).map((c) => `<div class="note" style="margin:0 0 8px"><b>${esc(c.qui)}</b> : ${esc(c.txt)}</div>`).join("")}
    <div class="etir-grille">${(b.exos || []).map((e, i) => `${e.partie ? `<div class="etir-partie">${esc(e.partie)}</div>` : ""}<div class="etir">
      ${e.fig ? bonhomme(e.fig) : ""}
      <div class="etir-nom">${i + 1}. ${esc(e.nom)}</div>
      <div class="small">${esc(e.txt)}</div>
      <div class="etir-duree">🔁 ${esc(e.series)}</div>
    </div>`).join("")}</div>
    ${b.regles?.length ? `<div class="exo-points" style="margin-top:10px">${b.regles.map((r) => `<span class="cchip">✔ ${esc(r)}</span>`).join("")}</div>` : ""}
  </div>`;
}

/** Bouton repliable entre les séances et les notes : les mêmes étirements à chaque fin d'entraînement. */
function blocEtirements() {
  return `<details class="card etirements"><summary>🧘 Étirements de fin</summary>
    <p class="small muted" style="margin:10px 0 12px">10 minutes au calme, à la fin de chaque entraînement. On respire, on tient la position sans à-coups, on ne force jamais jusqu'à la douleur.</p>
    <div class="etir-grille">${ETIREMENTS.map((e, i) => `<div class="etir">
      ${bonhomme(e.fig)}
      <div class="etir-nom">${i + 1}. ${esc(e.nom)}</div>
      <div class="small">${esc(e.txt)}</div>
      <div class="etir-duree">⏱ ${esc(e.duree)}</div>
    </div>`).join("")}</div>
  </details>`;
}

/** Trajets des phases terminées : l'onglet Covoiturage repart à zéro, l'historique reste ici. */
function blocTrajetsPasses() {
  if (typeof historiqueTrajets !== "function") return "";
  let html = "";
  for (let n = phaseCourante() - 1; n >= 1; n--) {
    const h = historiqueTrajets(n);
    html += `<details class="card trajets-passes"><summary>📁 Trajets · ${n === 1 ? "début de saison" : "phase " + n}</summary>
      <p class="small muted" style="margin:10px 0">${h.matchs} déplacements (tournois compris). Classées dans l'ordre où les familles ont fini leurs trajets. Ils ne comptent plus dans l'onglet Covoiturage.</p>
      ${CV.charge ? h.lignes.map((l) => `<div class="tp-l"><div><b>${esc(l.nom)}</b><div class="small muted">${l.ou.length ? esc(l.ou.join(" · ")) : "aucun trajet"}</div></div><b>${l.n}</b></div>`).join("") : `<p class="small muted">Chargement…</p>`}
    </details>`;
  }
  return html;
}

/** Notes privées du staff (chiffrées avec les séances : invisibles pour les parents et les joueurs). */
function notesStaff() {
  if (!COACH.notes?.length) return "";
  // repliée par défaut, en bas de page : il faut l'ouvrir volontairement
  return `<details class="card notes-staff"><summary>📝 Notes de Léo</summary>
    ${COACH.notes.map((n) => `<div class="note-staff">
      ${n.date ? `<div class="small muted">${esc(new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(n.date + "T12:00")))}</div>` : ""}
      ${n.titre ? `<b>${esc(n.titre)}</b>` : ""}
      <div>${esc(n.texte)}</div>
    </div>`).join("")}
  </details>`;
}

// ------------------------------------------------------------ licences (fichiers chiffrés, clé dans coach.enc.json)

async function licenceOuvrir(i) {
  const l = COACH.licences[i];
  if (COACH.licVue?.url) URL.revokeObjectURL(COACH.licVue.url);
  COACH.licVue = { i, url: "", erreur: "" };
  renderCoach();
  try {
    const res = await fetch(l.f, { cache: "no-store" });
    if (!res.ok) throw new Error();
    const brut = new Uint8Array(await res.arrayBuffer());
    const cle = await crypto.subtle.importKey("raw", b64(COACH.licCle), "AES-GCM", false, ["decrypt"]);
    const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: brut.slice(0, 12) }, cle, brut.slice(12));
    COACH.licVue = { i, url: URL.createObjectURL(new Blob([clair], { type: l.type })), erreur: "" };
  } catch {
    COACH.licVue = { i, url: "", erreur: "Impossible d'ouvrir cette licence (réseau ?)." };
  }
  renderCoach();
}

// ------------------------------------------------------------ vidéos (chiffrées comme les licences)

async function videoOuvrir(i) {
  const v = COACH.videos[i];
  if (COACH.vidVue?.url) URL.revokeObjectURL(COACH.vidVue.url);
  COACH.vidVue = { i, url: "", erreur: "" };
  renderCoach();
  try {
    const res = await fetch(v.f, { cache: "no-store" });
    if (!res.ok) throw new Error();
    const brut = new Uint8Array(await res.arrayBuffer());
    const cle = await crypto.subtle.importKey("raw", b64(COACH.licCle), "AES-GCM", false, ["decrypt"]);
    const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: brut.slice(0, 12) }, cle, brut.slice(12));
    COACH.vidVue = { i, url: URL.createObjectURL(new Blob([clair], { type: "video/mp4" })), erreur: "" };
  } catch {
    COACH.vidVue = { i, url: "", erreur: "Impossible d'ouvrir cette vidéo (réseau ?)." };
  }
  renderCoach();
}

function blocVideos() {
  if (!COACH.vidOuvert) return "";
  const v = COACH.vidVue;
  return `<div class="card">
    <h3>🎬 Vidéos</h3>
    <div class="segs" style="flex-wrap:wrap">${COACH.videos.map((x, i) =>
      `<button class="seg ${v?.i === i ? "on g" : ""}" data-video="${i}">${esc(x.nom)}</button>`).join("")}</div>
    ${v ? `<div style="margin-top:12px">${v.erreur ? `<div class="note">⚠️ ${esc(v.erreur)}</div>`
      : !v.url ? `<p class="small muted">Chargement de la vidéo…</p>`
      : `<video src="${v.url}" controls playsinline autoplay style="width:100%;max-height:70vh;border-radius:10px;background:#000"></video>`}</div>` : ""}
  </div>`;
}

function blocLicences() {
  if (!COACH.licOuvert) return "";
  const v = COACH.licVue;
  const l = v ? COACH.licences[v.i] : null;
  const vue = !v ? "" : v.erreur ? `<div class="note">⚠️ ${esc(v.erreur)}</div>`
    : !v.url ? `<p class="small muted">Ouverture…</p>`
    : l.type === "application/pdf" ? `<a class="btn primary" href="${v.url}" target="_blank" rel="noopener">📄 Ouvrir la licence de ${esc(l.nom)}</a>`
    : `<a href="${v.url}" target="_blank" rel="noopener"><img src="${v.url}" alt="Licence de ${esc(l.nom)}" style="width:100%;border-radius:10px;display:block"></a>
       <p class="small muted" style="margin:6px 0 0;text-align:center">Touchez l'image pour l'agrandir</p>`;
  const fiches = COACH.licTexte || [];
  const date = (d) => d ? d.split("-").reverse().join("/") : "";
  // fiches texte (dictées par le coach) : joueurs par ordre alphabétique, staff en dernier
  const blocFiches = fiches.length ? `<div class="lic-liste">${fiches.slice().sort((a, b) => !!a.staff - !!b.staff || a.nom.localeCompare(b.nom)).map((f) => `
    <details class="lic-fiche"><summary><span>${f.staff ? "🎽" : "🏀"} ${esc(f.nom)}${f.surnom ? ` <span class="muted small">(${esc(f.surnom)})</span>` : ""}</span><b>${esc(f.numero)}</b></summary>
      <div class="lic-detail">
        ${f.type ? `<div><span class="k">Licence</span>${esc(f.type)}</div>` : ""}
        ${f.fonction ? `<div><span class="k">Fonction</span>${esc(f.fonction)}</div>` : ""}
        ${f.naissance ? `<div><span class="k">Né le</span>${date(f.naissance)}</div>` : ""}
        ${f.assurance ? `<div><span class="k">Assurance</span>Formule ${esc(f.assurance)}</div>` : ""}
        ${f.qualification ? `<div><span class="k">Qualifié le</span>${date(f.qualification)}</div>` : ""}
      </div></details>`).join("")}</div>` : "";
  return `<div class="card">
    <h3>🪪 Licences${fiches.length ? ` <span class="muted small">(${fiches.length})</span>` : ""}</h3>
    ${blocFiches}
    ${COACH.licences.length ? `<div class="segs" style="flex-wrap:wrap;margin-top:${fiches.length ? 12 : 0}px">${COACH.licences.map((x, i) =>
      `<button class="seg ${v?.i === i ? "on g" : ""}" data-licence="${i}">📎 ${esc(x.nom)}</button>`).join("")}</div>` : ""}
    ${!fiches.length && !COACH.licences.length ? `<p class="small muted" style="margin:0">Aucune licence pour l'instant.</p>` : ""}
    ${vue ? `<div style="margin-top:12px">${vue}</div>` : ""}
  </div>`;
}

function renderCoach() {
  const el = $("#view-coach");
  if (!el) return;
  if (!COACH.seances) {
    el.innerHTML = `<h2 class="section">Espace coach 🔒</h2>
      <div class="card">
        <p class="small muted" style="margin-top:0">Séances du jeudi, réservées au coach.</p>
        <div class="cvcode"><input id="coach-mdp" type="password" autocomplete="current-password" placeholder="Mot de passe coach"><button class="btn primary" id="coach-ok">Ouvrir</button></div>
        <label class="small" style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="coach-memo"> Rester connecté sur cet appareil</label>
        ${COACH.erreur ? `<div class="note">⚠️ ${esc(COACH.erreur)}</div>` : ""}
      </div>`;
    return;
  }
  const liste = COACH.seances;
  const ouvertes = COACH.ouvertes || (COACH.ouvertes = new Set());
  // une séance = un bloc repliable (la plus récente en haut) : on garde l'historique de tous les entraînements
  const blocSeance = (s, i) => {
    const dateS = s.date ? new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(s.date + "T12:00")).replace(/ 1 /, " 1er ") : "";
    return `<details class="card seance-pli" data-seance="${i}" ${ouvertes.has(i) ? "open" : ""}>
      <summary>🏀 ${esc(dateS ? dateS.charAt(0).toUpperCase() + dateS.slice(1) : "Séance")} · ${esc(s.titre || "")}</summary>
      ${s.resume ? `<p style="margin:10px 0 0">${esc(s.resume)}</p>` : ""}
      ${s.bilan ? `<div class="note" style="margin-top:10px">📋 ${esc(s.bilan)}</div>` : ""}
      ${LEGENDE}
      ${s.organisation?.length || s.plan ? `<div class="card exo"><div class="exo-titre">Organisation</div>
        ${s.plan ? schemaSVG(s.plan) : ""}${s.plan?.legende ? `<p class="small muted" style="margin:4px 0 0;text-align:center">${esc(s.plan.legende)}</p>` : ""}
        ${s.organisation?.length ? `<ul class="puces">${s.organisation.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}</div>` : ""}
      ${s.adaptations ? blocDetente(s.adaptations) : ""}
      ${s.routine ? blocDetente(s.routine) : ""}
      ${s.echauffement ? blocDetente(s.echauffement) : ""}
      ${s.detente ? blocDetente(s.detente) : ""}
      ${s.circuit ? blocDetente(s.circuit) : ""}
      ${(s.ateliers || []).map((a, k) => blocExercice(a.titre, a.duree, a.but, a.schema, a.consignes, a.points_cles, a.num)
        + (a.animation ? blocAnimation(a.animation, `s${i}a${k}`) : "")).join("")}
      ${s.bonus ? blocExercice(s.bonus.titre, s.bonus.duree, s.bonus.but, s.bonus.schema, s.bonus.consignes, s.bonus.points_cles, "+") : ""}
      ${s.animation ? blocAnimation(s.animation, "s" + i) : ""}
    </details>`;
  };

  el.innerHTML = `<h2 class="section">Espace coach</h2>
    <button class="btn ${COACH.licOuvert ? "primary" : ""}" id="coach-licences" style="width:100%;margin-bottom:12px">🪪 Licences ${COACH.licOuvert ? "▴" : "▾"}</button>
    ${COACH.videos?.length ? `<button class="btn ${COACH.vidOuvert ? "primary" : ""}" id="coach-videos" style="width:100%;margin-bottom:12px">🎬 Vidéos ${COACH.vidOuvert ? "▴" : "▾"}</button>${blocVideos()}` : ""}
    ${blocLicences()}
    <h3 class="seances-titre">Séances du jeudi</h3>
    ${liste.length ? liste.map(blocSeance).join("") : `<div class="empty">Aucune séance pour l'instant.</div>`}
    ${blocEtirements()}
    ${blocTrajetsPasses()}
    ${notesStaff()}
    <p class="foot"><a href="#" id="coach-lock">🔒 Verrouiller</a></p>`;
  for (const id in ANIMS) animPoser(id);   // la page est redessinée : on remet chaque animation où elle en était
}

// ------------------------------------------------------------ récap animé (demi-terrain, panier en haut)
/* séance.animation = { titre, packline, mouvement (s), etapes: [{ texte, ballon: "1", pause (s),
   pos: { "1": [x, y], …, "X1": [x, y], … } }] } — positions en mètres, comme les schémas.
   ballon : un joueur (attaquant ou défenseur qui prend le rebond) ou "panier" pour un tir.
   Les joueurs glissent d'une étape à la suivante ; le ballon voyage du porteur au suivant (passe). */

const ANIMS = {};
const animP = (x, y) => [10 + x * 22, 10 + y * 22];   // même échelle que schemaSVG en demi-terrain
const lisse = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

function blocAnimation(an, id) {
  if (!ANIMS[id]) ANIMS[id] = { an, t: 0, play: false };
  ANIMS[id].an = an;
  const R = 12;
  const joueurs = Object.keys(an.etapes[0].pos).map((k) => {
    const def = k.startsWith("X") || k === "D";   // défenseurs : X1, X2… ou D ; C = coach
    return `<g class="anim-j" data-j="${esc(k)}"><circle r="${R}" fill="${k === "C" ? COUL.vert : def ? COUL.rouge : COUL.navy}" stroke="#fff" stroke-width="2"/>
      <text y="4.5" text-anchor="middle" class="sc-lab">${esc(k)}</text></g>`;
  }).join("");
  const calque = `<g>${joueurs}<circle class="anim-ballon" r="6.5" fill="${COUL.orange}" stroke="#7c2d12" stroke-width="1.5"/></g>`;
  const svg = schemaSVG({ terrain: "demi", packline: an.packline, elements: (an.plots || []).map(([x, y]) => ({ t: "plot", x, y })) }).replace(/<\/svg>\s*$/, calque + "</svg>");
  return `<div class="card exo anim" data-anim="${id}">
    <div class="exo-titre">🎬 ${esc(an.titre || "Récap animé")}</div>
    ${svg}
    <div class="anim-etape small muted"></div>
    <div class="anim-texte"></div>
    <div class="anim-ctrl">
      <button class="btn primary" data-anim-play="${id}">▶️ Lecture</button>
      <button class="btn" data-anim-reset="${id}">⏮ Début</button>
    </div>
  </div>`;
}

/** Découpe le temps : pause sur l'étape k, puis glissement vers k+1. */
function animEtat(an, t) {
  const mv = an.mouvement || 1.4;
  let debut = 0;
  for (let k = 0; k < an.etapes.length; k++) {
    const pause = an.etapes[k].pause || 2.6;
    if (t < debut + pause || k === an.etapes.length - 1) return { k, u: 0, fin: k === an.etapes.length - 1 && t >= debut + pause };
    debut += pause;
    if (t < debut + mv) return { k, u: lisse((t - debut) / mv) };
    debut += mv;
  }
}

function animPoser(id) {
  const st = ANIMS[id], el = document.querySelector(`[data-anim="${id}"]`);
  if (!st || !el) return false;
  const { an } = st, { k, u, fin } = animEtat(an, st.t);
  const a = an.etapes[k], b = an.etapes[Math.min(k + 1, an.etapes.length - 1)];
  const pos = (j, e) => e.pos[j] || a.pos[j];
  const ici = (j) => { const p = pos(j, a), q = pos(j, b); return animP(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u); };
  el.querySelectorAll(".anim-j").forEach((g) => { const [x, y] = ici(g.dataset.j); g.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`); });
  // ballon : collé au porteur, ou en vol pendant une passe
  const bp = (j) => { if (j === "panier") return animP(7.5, 1.575); const [x, y] = ici(j); return [x + 10, y + 10]; };
  const [x1, y1] = bp(a.ballon), [x2, y2] = bp(b.ballon || a.ballon);
  const bal = el.querySelector(".anim-ballon");
  bal.setAttribute("cx", (x1 + (x2 - x1) * u).toFixed(1));
  bal.setAttribute("cy", (y1 + (y2 - y1) * u).toFixed(1));
  const etape = u > 0 ? k + 1 : k;
  el.querySelector(".anim-texte").textContent = an.etapes[etape].texte || "";
  el.querySelector(".anim-etape").textContent = `Étape ${etape + 1} / ${an.etapes.length}`;
  el.querySelector("[data-anim-play]").textContent = st.play ? "⏸ Pause" : fin ? "🔁 Revoir" : "▶️ Lecture";
  return !fin;
}

function animBoucle(id) {
  const st = ANIMS[id];
  if (!st?.play) return;
  st.t = (performance.now() - st.t0) / 1000;
  const continuer = animPoser(id);
  if (!continuer) { st.play = false; animPoser(id); return; }
  requestAnimationFrame(() => animBoucle(id));
}

// ------------------------------------------------------------ événements

document.addEventListener("click", async (e) => {
  const ap = e.target.closest("[data-anim-play]"), ar = e.target.closest("[data-anim-reset]");
  if (ap || ar) {
    const id = (ap || ar).dataset.animPlay || (ap || ar).dataset.animReset, st = ANIMS[id];
    if (ar) { st.play = false; st.t = 0; return animPoser(id); }
    if (st.play) { st.play = false; return animPoser(id); }
    if (animEtat(st.an, st.t).fin) st.t = 0;          // « Revoir » : on repart du début
    st.play = true; st.t0 = performance.now() - st.t * 1000;
    return animBoucle(id);
  }
  if (e.target.id === "coach-ok") {
    const mdp = $("#coach-mdp").value;
    if (!mdp) return;
    e.target.disabled = true; e.target.textContent = "…";
    return coachOuvrir(mdp, $("#coach-memo").checked);
  }
  if (e.target.id === "coach-licences") { COACH.licOuvert = !COACH.licOuvert; return renderCoach(); }
  if (e.target.id === "coach-videos") { COACH.vidOuvert = !COACH.vidOuvert; return renderCoach(); }
  const vb = e.target.closest("[data-video]");
  if (vb) return videoOuvrir(+vb.dataset.video);
  const lb = e.target.closest("[data-licence]");
  if (lb) return licenceOuvrir(+lb.dataset.licence);
  if (e.target.id === "coach-lock") {
    e.preventDefault();
    if (COACH.licVue?.url) URL.revokeObjectURL(COACH.licVue.url);
    COACH.seances = null; COACH.erreur = null; COACH.mdp = ""; coachStore.set("coach-mdp", "");
    COACH.licences = []; COACH.licCle = ""; COACH.licTexte = []; COACH.licOuvert = false; COACH.licVue = null;
    if (COACH.vidVue?.url) URL.revokeObjectURL(COACH.vidVue.url);
    COACH.videos = []; COACH.vidOuvert = false; COACH.vidVue = null;
    return renderCoach();
  }
  const sb = e.target.closest("[data-coach-seance]");
  if (sb) { COACH.ouverte = Number(sb.dataset.coachSeance); renderCoach(); window.scrollTo({ top: 0 }); }
});
document.addEventListener("toggle", (e) => {
  const d = e.target.closest?.("[data-seance]");
  if (!d) return;
  const i = Number(d.dataset.seance);
  COACH.ouvertes = COACH.ouvertes || new Set();
  d.open ? COACH.ouvertes.add(i) : COACH.ouvertes.delete(i);
}, true);
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.id === "coach-mdp") $("#coach-ok").click();
});

// session mémorisée sur cet appareil
if (coachStore.get("coach-mdp")) coachOuvrir(coachStore.get("coach-mdp"), true);
