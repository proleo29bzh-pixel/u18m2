"use strict";
// « Notre saison » (onglet Classement) : bilan, records, parcours, marqueurs + image à partager.
// « Coupe du Finistère » (onglet Planning) : tours, dates, horaires.
// Données : data.json → saison {parcours, marqueurs} et coupe {nom, lien, tours} (copiés depuis config/infos.json).

const nomCourt = (n) => n.replace(/\s*\(.*?\)/g, "").replace(/\b(Basket|AS|CTC)\b/g, "").replace(/\s+\d+$/, "").replace(/\s+/g, " ").trim();

function statsSaison(phase) {
  const ms = DATA.rencontres.filter((r) => r.nous && r.type === "Championnat" && phaseDe(r) === phase && isPlayed(r))
    .map((r) => ({ r, ...outcome(r), adv: nomCourt(opponent(r).nom) }));
  const s = { n: ms.length, v: 0, d: 0, pour: 0, contre: 0, adv: {}, ecart: null, record: null, mvp: {} };
  for (const m of ms) {
    s[m.code === "V" ? "v" : "d"]++;
    s.pour += m.nous; s.contre += m.eux;
    const a = (s.adv[m.adv] ??= { v: 0, d: 0 });
    a[m.code === "V" ? "v" : "d"]++;
    if (m.code === "V" && (!s.ecart || m.nous - m.eux > s.ecart.nous - s.ecart.eux)) s.ecart = m;
    if (!s.record || m.nous > s.record.nous) s.record = m;
  }
  for (const r of DATA.rencontres.filter((x) => phaseDuMatch(x) === phase)) {
    const j = r.coach?.joueur_du_match;
    if (j) s.mvp[j] = (s.mvp[j] || 0) + 1;
  }
  // marqueurs (saisis à la main dans infos.json → saison.marqueurs : { id_match: { joueur: points } })
  const marq = DATA.saison?.marqueurs || {};
  const tot = {};
  let top = null;
  for (const [id, pts] of Object.entries(marq)) {
    if (id.startsWith("_")) continue;
    const r = DATA.rencontres.find((x) => x.id === id);
    if (r && phaseDuMatch(r) !== phase) continue;
    for (const [j, p] of Object.entries(pts)) {
      tot[j] = (tot[j] || 0) + p;
      if (!top || p > top.p) top = { j, p, adv: r ? nomCourt(opponent(r).nom) : "" };
    }
  }
  s.topMatch = top;
  s.topSaison = Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return s;
}

const plur = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const bilanAdv = (a) => a.v && !a.d ? `${plur(a.v, "victoire")} sur ${a.v}` : !a.v ? `${plur(a.d, "défaite")}` : `${plur(a.v, "victoire")}, ${plur(a.d, "défaite")}`;

function saisonHtml(phase) {
  if (!DATA) return "";
  const s = statsSaison(phase);
  if (!s.n) return "";
  const parcours = phase === 1 ? DATA.saison?.parcours || [] : [];   // tournois de début de saison
  const ligne = (emoji, k, v) => `<div class="sz-l"><span class="sz-e">${emoji}</span><span class="sz-k">${k}</span><b>${v}</b></div>`;
  return `
  <h2 class="section">${phaseCourante() < 2 ? "Notre saison" : phase === 1 ? "Notre parcours" : "Notre phase " + phase}</h2>
  <div class="card saison">
    ${parcours.length ? `<div class="sz-parcours">${parcours.map((p) => `<div class="sz-p"><b>${esc(p.titre)}</b><span>${esc(p.texte)}</span></div>`).join("")}</div>` : ""}
    <div class="sz-bilan">
      <div><span class="sz-n win">${s.v}</span><span class="sz-u">victoire${s.v > 1 ? "s" : ""}</span></div>
      <div><span class="sz-n loss">${s.d}</span><span class="sz-u">défaite${s.d > 1 ? "s" : ""}</span></div>
      <div><span class="sz-n">${Math.round(s.pour / s.n)}</span><span class="sz-u">pts marqués / match</span></div>
    </div>
    ${Object.entries(s.adv).map(([a, b]) => ligne(b.v && !b.d ? "✅" : !b.v ? "❌" : "⚖️", "Contre " + esc(a), bilanAdv(b))).join("")}
    ${s.ecart ? ligne("💥", "Plus gros écart", `+${s.ecart.nous - s.ecart.eux} (${s.ecart.nous}-${s.ecart.eux} contre ${esc(s.ecart.adv)})`) : ""}
    ${s.record ? ligne("🔥", "Record de points", `${s.record.nous} pts en un match`) : ""}
    ${s.topMatch ? ligne("🎯", "Meilleur marqueur sur un match", `${esc(surnom(s.topMatch.j))} · ${s.topMatch.p} pts${s.topMatch.adv ? " contre " + esc(s.topMatch.adv) : ""}`) : ""}
    ${s.topSaison.length ? ligne("🏅", "Top marqueurs de la saison", s.topSaison.map(([j, p]) => `${esc(surnom(j))} ${p}`).join(" · ")) : ""}
    ${Object.keys(s.mvp).length ? ligne("⭐", "Joueurs du match", Object.entries(s.mvp).sort((a, b) => b[1] - a[1]).map(([j, n]) => esc(surnom(j)) + (n > 1 ? ` ×${n}` : "")).join(" · ")) : ""}
    <div class="actions"><button class="btn primary full" id="sz-partager">📤 Partager la carte</button></div>
  </div>`;
}

// ------------------------------------------------------------ image à partager (1080 × 1350)

async function imageSaison() {
  const phase = phaseVue(), s = statsSaison(phase), parcours = phase === 1 ? DATA.saison?.parcours || [] : [];
  const W = 1080, H = 1350, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  try { await document.fonts.load("40px Anton"); await document.fonts.load("800 30px Manrope"); } catch {}
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0b1f4d"); g.addColorStop(1, "#13306e");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = "#e30613"; x.fillRect(0, 0, W, 14);
  const logo = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = "icons/icon-192.png"; });
  if (logo) x.drawImage(logo, 70, 70, 120, 120);
  const t = (txt, px, py, font, col = "#fff", align = "left") => { x.font = font; x.fillStyle = col; x.textAlign = align; x.fillText(txt, px, py); };
  t("CTC ST RENAN-PLOUARZEL", 215, 115, "800 30px Manrope", "#ffb27a");
  t("U18 MASCULINS 2", 215, 175, "64px Anton");
  t("Notre saison 2026-2027", 70, 290, "800 52px Manrope");
  t("Départementale U18 · " + nomPhase(phase), 70, 340, "600 30px Manrope", "#b8c4e0");
  let y = 410;
  for (const p of parcours) {
    x.fillStyle = "rgba(255,255,255,.08)"; x.beginPath(); x.roundRect(70, y - 42, W - 140, 66, 16); x.fill();
    t(p.titre, 96, y, "800 28px Manrope", "#ffb27a");
    x.font = "800 28px Manrope"; const w = x.measureText(p.titre).width;
    t(p.texte, 96 + w + 22, y, "600 28px Manrope");
    y += 84;
  }
  y += 20;
  const cases = [[s.v, "VICTOIRES", "#4ade80"], [s.d, "DÉFAITES", "#f87171"], [Math.round(s.pour / s.n), "PTS / MATCH", "#fff"]];
  cases.forEach(([n, l, col], i) => {
    const cx = 70 + i * 320;
    x.fillStyle = "rgba(255,255,255,.08)"; x.beginPath(); x.roundRect(cx, y, 300, 190, 22); x.fill();
    t(String(n), cx + 150, y + 120, "110px Anton", col, "center");
    t(l, cx + 150, y + 166, "800 24px Manrope", "#b8c4e0", "center");
  });
  y += 260;
  const lignes = Object.entries(s.adv).map(([a, b]) => [b.v && !b.d ? "✅" : !b.v ? "❌" : "⚖️", "Contre " + a, bilanAdv(b)]);
  if (s.ecart) lignes.push(["💥", "Plus gros écart", `+${s.ecart.nous - s.ecart.eux} (${s.ecart.nous}-${s.ecart.eux})`]);
  if (s.record) lignes.push(["🔥", "Record", `${s.record.nous} pts en un match`]);
  if (s.topMatch) lignes.push(["🎯", "Meilleur match", `${surnom(s.topMatch.j)} · ${s.topMatch.p} pts`]);
  if (s.topSaison.length) lignes.push(["🏅", "Top marqueurs", s.topSaison.map(([j, p]) => `${surnom(j)} ${p}`).join(" · ")]);
  for (const [e, k, v] of lignes.slice(0, 7)) {
    if (y > H - 110) break;
    t(e, 70, y, "38px sans-serif");
    t(k, 130, y, "600 32px Manrope", "#b8c4e0");
    t(v, W - 70, y, "800 32px Manrope", "#fff", "right");
    y += 66;
  }
  t("#AllezLesGars", W / 2, H - 50, "800 28px Manrope", "#ffb27a", "center");
  return new Promise((ok) => c.toBlob(ok, "image/png"));
}

async function partagerSaison() {
  const b = $("#sz-partager");
  b.disabled = true; b.textContent = "Préparation…";
  try {
    const blob = await imageSaison();
    const f = new File([blob], "u18m2-notre-saison.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [f] })) {
      await navigator.share({ files: [f], title: "U18M2 · Notre saison" }).catch(() => {});
    } else {
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: f.name });
      document.body.appendChild(a); a.click(); a.remove();
    }
  } finally {
    b.disabled = false; b.textContent = "📤 Partager la carte";
  }
}
document.addEventListener("click", (e) => { if (e.target.closest("#sz-partager")) partagerSaison(); });

// ------------------------------------------------------------ Coupe du Finistère (Planning)

function coupeHtml() {
  const c = DATA?.coupe;
  if (!c?.tours?.length) return "";
  return `
  <div class="card coupe">
    <h3>🏆 ${esc(c.nom || "Coupe du Finistère")}</h3>
    ${c.tours.map((tr) => `
      <div class="row">
        <div class="ico">${tr.etat === "ok" ? "✅" : tr.etat === "elimine" ? "❌" : "🏀"}</div>
        <div>
          <div class="k">${esc(tr.tour)}${tr.date ? " · " + esc(dateCourte(tr.date)) : ""}${tr.heure ? " · " + esc(tr.heure.replace(":", "h")) : ""}</div>
          <div class="v">${esc(tr.texte)}</div>
        </div>
      </div>`).join("")}
    ${c.lien ? `<div class="actions"><a class="btn full" href="${esc(c.lien)}" target="_blank" rel="noopener">${icon.link} Voir sur le site de la FFBB</a></div>` : ""}
  </div>`;
}
