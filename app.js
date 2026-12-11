/* app.js — SPA légère, sans framework, 100% locale.
   Vues : Accueil / Agenda / Clients / Fiche client / Réglages
   Toute la donnée passe par DB (db.js → IndexedDB). */

const APP_VERSION = "1.57.0"; // Bumper ce numéro (et CACHE_NAME dans sw.js) à chaque mise à jour livrée.

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const JOURS_COURT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MOIS_COURT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

const state = {
  view: "accueil",
  weekStart: startOfWeek(new Date()),
  clientId: null,
  clientSearch: "",
  clientFilter: "all",
  agendaSearch: "",
};

// ---------- Utilitaires date ----------
function startOfDay(d) {
  const date = new Date(d);
  date.setHours(0, 0, 0, 0);
  return date;
}
function startOfWeek(d) {
  const date = startOfDay(d);
  const day = (date.getDay() + 6) % 7; // lundi = 0
  date.setDate(date.getDate() - day);
  return date;
}
function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}
function isSameDay(a, b) { return toISO(a) === toISO(b); }
function toISO(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function fmtShort(d) { return `${d.getDate()} ${MOIS_COURT[d.getMonth()]}`; }
function fmtDateFR(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MOIS_COURT[m - 1]} ${y}`;
}
function fmtDateTimeFR(iso) {
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR")} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}
function periodLabel(p) { return p === "matin" ? "Matin" : p === "apres-midi" ? "Après-midi" : ""; }
function clientFullName(c) {
  if (!c) return "";
  return c.prenom ? `${c.prenom} ${c.nom}` : c.nom;
}
function clientBadge(c) {
  return (c && c.pastilleBleue) ? '<span class="badge-bleue" title="Client marqué"></span>' : "";
}
function clientInitials(c) {
  if (!c) return "?";
  const a = (c.prenom || c.nom || "?")[0] || "?";
  const b = c.prenom ? (c.nom || "?")[0] : (c.nom || "??")[1] || "?";
  return (a + b).toUpperCase();
}
function nouveauClientLabel(c) {
  if (!c) return "—";
  if (c.nouveauClient === "oui") return "Oui";
  if (c.nouveauClient === "non") return "Non";
  return "—";
}
function fmtDateFullFR(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return `${JOURS[(date.getDay() + 6) % 7]} ${d} ${MOIS[m - 1]} ${y}`;
}

// ---------- Rendu racine ----------
const root = document.getElementById("view-root");
const btnBack = document.getElementById("btn-back");

// ---------- Navigation / historique navigateur ----------
function historySnapshot() {
  return { view: state.view, clientId: state.clientId };
}
function navigate(view, clientId = null) {
  state.view = view;
  state.clientId = clientId;
  history.pushState(historySnapshot(), "", "#" + view);
  render();
}

let exitAllowed = false;
window.addEventListener("popstate", (e) => {
  if (!sheet.hidden) {
    closeSheet();
    history.pushState(historySnapshot(), "", location.hash || "#" + state.view);
    return;
  }
  if (state.view === "accueil" && !exitAllowed) {
    history.pushState(historySnapshot(), "", "#accueil");
    askExitConfirm();
    return;
  }
  exitAllowed = false;
  if (e.state) {
    state.view = e.state.view;
    state.clientId = e.state.clientId || null;
  } else {
    state.view = "accueil";
    state.clientId = null;
  }
  render();
});

function askExitConfirm() {
  openSheet(`
    <h2>Quitter l'application ?</h2>
    <p style="color:var(--smoke);font-size:14px;margin:-6px 0 4px;">Tu es sur l'écran d'accueil.</p>
    <div class="sheet-actions">
      <button class="btn-secondary" id="stay-btn">Rester</button>
      <button class="btn-danger" id="exit-btn">Quitter</button>
    </div>
  `);
  document.getElementById("stay-btn").onclick = () => closeSheet();
  document.getElementById("exit-btn").onclick = () => {
    closeSheet();
    exitAllowed = true;
    window.close();
    history.back();
  };
}

async function render() {
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === state.view || (state.view === "fiche" && b.dataset.view === "clients") || (state.view.startsWith("reglages") && b.dataset.view === "reglages"));
  });
  btnBack.hidden = state.view === "accueil";
  btnBack.onclick = () => history.back();
  const topbar = document.getElementById("topbar");
  if (topbar) topbar.classList.toggle("topbar-compact", state.view !== "accueil");
  root.classList.toggle("view-agenda", state.view === "agenda");

  if (state.view === "accueil") await renderAccueil();
  else if (state.view === "agenda") await renderAgenda();
  else if (state.view === "clients") await renderClients();
  else if (state.view === "fiche") await renderFiche();
  else if (state.view === "reglages") await renderReglages();
  else if (state.view === "reglages-general") await renderReglagesGeneral();
  else if (state.view === "reglages-articles") await renderReglagesArticles();
  else if (state.view === "reglages-marques") await renderReglagesMarques();
  else if (state.view === "import") await renderImport();

  root.scrollTop = 0;
}

// ---------- Vue Accueil ----------
async function renderAccueil() {
  const rdvs = await DB.listRendezvous();
  const todayISO = toISO(new Date());
  const upcoming = rdvs.filter((r) => r.date >= todayISO && r.statut !== "honore").length;

  const byYear = {};
  rdvs.forEach((r) => {
    const y = r.date.slice(0, 4);
    if (!byYear[y]) byYear[y] = { honores: 0, restants: 0 };
    if (r.statut === "honore") byYear[y].honores++;
    else byYear[y].restants++;
  });
  const years = Object.keys(byYear).sort();
  const yearBreakdown = years
    .map((y) => {
      const { honores, restants } = byYear[y];
      const parts = [];
      if (honores > 0) parts.push(`${honores} honoré${honores > 1 ? "s" : ""}`);
      parts.push(`${restants} restant${restants > 1 ? "s" : ""}`);
      return `${y} : ${parts.join(", ")}`;
    })
    .join(" · ");

  const ps = await piecesSummary();
  const piecesUrgent = ps.late + ps.receptionne;
  const piecesSub = ps.total === 0 ? "Aucune pièce en cours"
    : [ps.aCommander && `${ps.aCommander} à commander`, ps.commande && `${ps.commande} commandée${ps.commande > 1 ? "s" : ""}`, ps.receptionne && `${ps.receptionne} à livrer`].filter(Boolean).join(" · ");
  const piecesBtn = `
      <button class="home-btn ${piecesUrgent ? "pieces-alert" : ""}" data-nav="pieces">
        <span class="hb-icon"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M3 7l9-4 9 4v10l-9 4-9-4V7zm9-1.8L6.2 7.8 12 10.4l5.8-2.6L12 5.2zM5 9.4v6.3l6 2.7v-6.3L5 9.4zm14 0l-6 2.7v6.3l6-2.7V9.4z"/></svg></span>
        <span class="hb-text">
          <span class="hb-title">Pièces à commander ${ps.total ? `<span class="hb-badge">${ps.total}</span>` : ""}</span>
          <span class="hb-sub">${piecesSub}</span>
        </span>
        <svg class="hb-chev" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>`;

  root.innerHTML = `
    <p class="home-greeting">${upcoming > 0 ? `${upcoming} rendez-vous à venir` : "Aucun rendez-vous planifié pour l'instant"}</p>
    ${yearBreakdown ? `<p class="home-greeting-sub">${yearBreakdown}</p>` : ""}
    <div class="home-buttons">
      <button class="home-btn accent" data-nav="agenda">
        <span class="hb-icon"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zM5 9h14v11H5V9z"/></svg></span>
        <span class="hb-text">
          <span class="hb-title">Agenda</span>
          <span class="hb-sub">Voir les prochains rendez-vous</span>
        </span>
        <svg class="hb-chev" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="home-btn" data-nav="rdv-new">
        <span class="hb-icon"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg></span>
        <span class="hb-text">
          <span class="hb-title">Nouveau rendez-vous</span>
          <span class="hb-sub">Planifier une intervention</span>
        </span>
        <svg class="hb-chev" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      ${piecesBtn}
      <button class="home-btn" data-nav="clients">
        <span class="hb-icon"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-4.4 0-8 2.2-8 5v3h16v-3c0-2.8-3.6-5-8-5z"/></svg></span>
        <span class="hb-text">
          <span class="hb-title">Clients</span>
          <span class="hb-sub">Rechercher une fiche</span>
        </span>
        <svg class="hb-chev" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="home-btn" data-nav="recap-honores">
        <span class="hb-icon"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M4 4h16v12H7l-3 3V4zm2 3h12v2H6V7zm0 4h8v2H6v-2z"/></svg></span>
        <span class="hb-text">
          <span class="hb-title">Récapitulatif RDV honorés</span>
          <span class="hb-sub">Envoyer le résumé de la semaine</span>
        </span>
        <svg class="hb-chev" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="home-btn" data-nav="devis">
        <span class="hb-icon"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M6 2h9l5 5v15H6V2zm8 1.5V8h4.5L14 3.5zM8 12h8v2H8v-2zm0 4h8v2H8v-2z"/></svg></span>
        <span class="hb-text">
          <span class="hb-title">Demande de devis</span>
          <span class="hb-sub">Envoyer les éléments d'un devis</span>
        </span>
        <svg class="hb-chev" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="home-btn" data-nav="reglages">
        <span class="hb-icon"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3h-4l-.3 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1L11 21h4l.3-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4-2-1.6zM13 15.5A3.5 3.5 0 1 1 13 8.5a3.5 3.5 0 0 1 0 7z"/></svg></span>
        <span class="hb-text">
          <span class="hb-title">Réglages</span>
          <span class="hb-sub">Version, sauvegarde, point de départ</span>
        </span>
        <svg class="hb-chev" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
    </div>
  `;

  root.querySelector('[data-nav="agenda"]').onclick = () => navigate("agenda");
  root.querySelector('[data-nav="pieces"]').onclick = () => openPiecesSheet();
  root.querySelector('[data-nav="clients"]').onclick = () => navigate("clients");
  root.querySelector('[data-nav="reglages"]').onclick = () => navigate("reglages");
  root.querySelector('[data-nav="rdv-new"]').onclick = () => openRdvForm();
  root.querySelector('[data-nav="recap-honores"]').onclick = () => openRecapHonores();
  root.querySelector('[data-nav="devis"]').onclick = () => openDevisForm();
}

// ---------- Pièces à commander ----------
// Stockées dans le paramètre "commandes" : liste de
// { id, nom, clientId, rdvId|null, delaiJours|null, statut, creeLe, commandeLe, receptionneLe, livreLe }
// statut : "a_commander" | "commande" | "receptionne" | "livre"
const PIECE_DELAIS = [
  { jours: 7, label: "1 semaine" },
  { jours: 14, label: "2 semaines" },
  { jours: 21, label: "3 semaines" },
  { jours: 30, label: "1 mois" },
  { jours: 60, label: "2 mois" },
];
const PIECE_STATUTS = [
  { key: "a_commander", label: "À commander", next: "commande", nextLabel: "Marquer « Commandé »" },
  { key: "commande", label: "Commandé", next: "receptionne", nextLabel: "Marquer « Réceptionné »" },
  { key: "receptionne", label: "Réceptionné", next: "livre", nextLabel: "Marquer « Livré »" },
  { key: "livre", label: "Livré", next: null, nextLabel: "" },
];
async function loadCommandes() {
  let list = await DB.getParam("commandes", []);
  // Migration unique : pièces saisies en v1.54.0 directement dans les RDV.
  if (!(await DB.getParam("commandesMigrated", false))) {
    for (const r of await DB.listRendezvous()) {
      if (!r.pieces || !r.pieces.length) continue;
      for (const p of r.pieces) {
        list.push({ id: p.id || uid(), nom: p.nom, clientId: r.clientId, rdvId: r.id, delaiJours: p.delaiJours ?? null,
          statut: p.confirmee ? "commande" : "a_commander", creeLe: toISO(new Date()), commandeLe: p.confirmeeLe || null });
      }
      delete r.pieces;
      await DB.saveRendezvous(r);
    }
    await DB.setParam("commandes", list);
    await DB.setParam("commandesMigrated", true);
  }
  return list;
}
async function saveCommandes(list) { await DB.setParam("commandes", list); }

// Date limite de commande : seulement pour une pièce liée à un RDV à venir avec un délai.
function pieceDueISO(c, rdvMap) {
  const r = c.rdvId && rdvMap[c.rdvId];
  if (!r || r.statut === "honore" || c.delaiJours == null) return null;
  const [y, m, d] = r.date.split("-").map(Number);
  return toISO(addDays(new Date(y, m - 1, d), -c.delaiJours));
}
// Résumé pour l'accueil : nombre de pièces en cours et d'actions urgentes.
async function piecesSummary() {
  const list = (await loadCommandes()).filter((c) => c.statut !== "livre");
  const rdvMap = Object.fromEntries((await DB.listRendezvous()).map((r) => [r.id, r]));
  const todayISO = toISO(new Date());
  const count = (k) => list.filter((c) => c.statut === k).length;
  const late = list.filter((c) => c.statut === "a_commander" && pieceDueISO(c, rdvMap) && pieceDueISO(c, rdvMap) <= todayISO).length;
  return { total: list.length, aCommander: count("a_commander"), commande: count("commande"), receptionne: count("receptionne"), late };
}

// Éditeur de pièces réutilisable (prise de RDV, RDV honoré).
function createPiecesEditor(container, addBtn, initial, withDelay) {
  let pieces = initial.map((p) => ({ ...p }));
  function render() {
    container.innerHTML = pieces.map((p, i) => {
      const preset = PIECE_DELAIS.some((d) => d.jours === p.delaiJours);
      const st = PIECE_STATUTS.find((x) => x.key === p.statut);
      return `
      <div class="piece-row" data-idx="${i}">
        <input type="text" class="piece-nom" value="${escapeAttr(p.nom)}" placeholder="Ex : joint de porte, bougie…" />
        ${withDelay ? `<div class="piece-line2">
          <select class="piece-delai">
            ${PIECE_DELAIS.map((d) => `<option value="${d.jours}" ${p.delaiJours === d.jours ? "selected" : ""}>Commander ${d.label} avant</option>`).join("")}
            <option value="custom" ${preset ? "" : "selected"}>Autre délai (jours)…</option>
          </select>
          <input type="text" inputmode="numeric" class="piece-jours" value="${preset ? "" : escapeAttr(String(p.delaiJours ?? ""))}" placeholder="jours" ${preset ? "hidden" : ""} />
          <button type="button" class="ma-remove piece-remove" aria-label="Retirer">✕</button>
        </div>` : `<div class="piece-line2"><span style="flex:1"></span><button type="button" class="ma-remove piece-remove" aria-label="Retirer">✕</button></div>`}
        ${p.statut && p.statut !== "a_commander" ? `<div class="piece-ok">${st ? st.label : ""}</div>` : ""}
      </div>`;
    }).join("");
    container.querySelectorAll(".piece-row").forEach((row) => {
      const i = parseInt(row.dataset.idx, 10);
      row.querySelector(".piece-nom").oninput = (e) => { pieces[i].nom = e.target.value; };
      row.querySelector(".piece-remove").onclick = () => { pieces.splice(i, 1); render(); };
      const sel = row.querySelector(".piece-delai");
      if (sel) {
        const jours = row.querySelector(".piece-jours");
        sel.onchange = () => {
          if (sel.value === "custom") { jours.hidden = false; jours.focus(); }
          else { jours.hidden = true; pieces[i].delaiJours = parseInt(sel.value, 10); }
        };
        jours.oninput = () => { const n = parseInt(jours.value, 10); if (n >= 0) pieces[i].delaiJours = n; };
      }
    });
  }
  addBtn.onclick = () => {
    pieces.push({ id: uid(), nom: "", delaiJours: withDelay ? 14 : null, statut: "a_commander", isNew: true });
    render();
  };
  render();
  return { getList: () => pieces.filter((p) => p.nom.trim()).map((p) => ({ ...p, nom: p.nom.trim() })) };
}
// Enregistre les pièces d'un RDV (ajouts, modifications, suppressions de ce RDV uniquement).
async function savePiecesForRdv(rdv, edited, withDelay) {
  const all = await loadCommandes();
  const others = all.filter((c) => c.rdvId !== rdv.id);
  const oldMap = Object.fromEntries(all.filter((c) => c.rdvId === rdv.id).map((c) => [c.id, c]));
  const mine = edited.map((p) => {
    const old = oldMap[p.id];
    if (old) return { ...old, nom: p.nom, delaiJours: withDelay ? p.delaiJours : old.delaiJours };
    return { id: p.id, nom: p.nom, clientId: rdv.clientId, rdvId: rdv.id, delaiJours: withDelay ? p.delaiJours : null,
      statut: "a_commander", creeLe: toISO(new Date()) };
  });
  await saveCommandes([...others, ...mine]);
}

// ---------- Livraison de pièces pendant une tournée ----------
async function listLivraisonsForDate(iso) {
  return (await loadCommandes()).filter((c) => c.statut === "receptionne" && c.livraisonDate === iso);
}
function renderLivraisonChip(l, clientMap) {
  const c = clientMap[l.clientId];
  const addr = c ? c.adresse : "";
  return `<button class="rdv-chip liv-chip" data-liv-chip="${l.id}">
    <div class="chip-top-row"><span class="type-badge type-badge-livraison">📦 À livrer</span></div>
    <span class="chip-name">${clientBadge(c)}${escapeHtml(c ? clientFullName(c) : "Client")}</span>
    <span class="chip-addr">${escapeHtml(l.nom)}</span>
    ${addr ? `<span class="chip-addr">📍 ${escapeHtml(addr)}</span>` : ""}
  </button>`;
}
async function openLivraisonDetail(id) {
  const all = await loadCommandes();
  const l = all.find((x) => x.id === id);
  if (!l) return;
  const c = await DB.getClient(l.clientId);
  const mm = c ? [c.marque, c.modele].filter(Boolean).join(" ") : "";
  openSheet(`
    <h2>📦 Livraison de pièce</h2>
    <div class="info-block">
      <div style="font-weight:700;font-size:16px;">${escapeHtml(l.nom)}</div>
      <div style="font-weight:600;margin-top:3px;">${escapeHtml(clientFullName(c) || "Client")}</div>
      <div class="near-hint">Poêle : ${mm ? escapeHtml(mm) : "non renseigné"}</div>
      ${c && c.adresse ? `<div class="near-hint">${escapeHtml(c.adresse)}</div>` : ""}
      <div class="near-hint" style="margin-top:4px;">Prévue le ${fmtDateFR(l.livraisonDate)} ${l.livraisonPeriode === "matin" ? "matin" : "après-midi"}</div>
    </div>
    <button class="btn-primary" id="lv-done" style="width:100%;margin-bottom:8px;">Marquer « Livré » ✓</button>
    ${c && c.telephone ? `<a class="btn-secondary" href="tel:${c.telephone.replace(/\s+/g, "")}" style="display:block;text-align:center;text-decoration:none;margin-bottom:8px;">📞 Appeler</a>` : ""}
    <button class="btn-secondary" id="lv-move" style="width:100%;margin-bottom:8px;">Changer le jour</button>
    <button class="btn-secondary" id="lv-unplan" style="width:100%;margin-bottom:8px;">Retirer de l'agenda (garder « Réceptionné »)</button>
    <div class="sheet-actions"><button class="btn-secondary" id="lv-close" style="width:100%;">Fermer</button></div>
  `);
  document.getElementById("lv-close").onclick = closeSheet;
  document.getElementById("lv-done").onclick = async () => {
    l.statut = "livre"; l.livreLe = toISO(new Date());
    await saveCommandes(all); closeSheet(); toast("Pièce livrée ✓"); refreshAgendaBody();
  };
  document.getElementById("lv-unplan").onclick = async () => {
    l.livraisonDate = null; l.livraisonPeriode = null; l.livraisonOrdre = null;
    await saveCommandes(all); closeSheet(); toast("Livraison retirée de l'agenda"); refreshAgendaBody();
  };
  document.getElementById("lv-move").onclick = () => openLivraisonPlanner(l.id, () => refreshAgendaBody());
}

// Propose les prochaines demi-journées de tournée proches du client, ou un jour au choix.
async function openLivraisonPlanner(id, onDone) {
  const all = await loadCommandes();
  const l = all.find((x) => x.id === id);
  if (!l) return;
  const c = await DB.getClient(l.clientId);
  const clients = await DB.listClients();
  const cmap = Object.fromEntries(clients.map((x) => [x.id, x]));
  const rdvs = (await DB.listRendezvous()).filter((r) => r.statut !== "honore");
  const todayISO = toISO(new Date());
  const horizon = toISO(addDays(new Date(), 60));
  let radius = 10;

  function propositions() {
    if (!c || c.lat == null) return [];
    const groups = {};
    for (const r of rdvs) {
      if (r.date < todayISO || r.date > horizon) continue;
      const rc = cmap[r.clientId];
      if (!rc || rc.lat == null) continue;
      const per = r.periode === "matin" ? "matin" : "apres-midi";
      const key = r.date + "|" + per;
      const d = haversineKm(c.lat, c.lon, rc.lat, rc.lon);
      const g = (groups[key] ||= { date: r.date, per, n: 0, min: Infinity, nearest: "" });
      g.n++;
      if (d < g.min) { g.min = d; g.nearest = clientFullName(rc); }
    }
    return Object.values(groups).filter((g) => g.min <= radius).sort((a, b) => a.date.localeCompare(b.date) || a.per.localeCompare(b.per));
  }

  function draw() {
    const props = propositions();
    openSheet(`
      <h2>Planifier la livraison</h2>
      <p class="near-hint" style="margin:-4px 0 8px;">${escapeHtml(l.nom)} — ${escapeHtml(clientFullName(c) || "Client")}${c && c.adresse ? "<br>" + escapeHtml(c.adresse) : ""}</p>
      ${c && c.lat != null ? `
        <label style="font-size:13px;font-weight:600;">Tournées à moins de</label>
        <div class="pill-choice pill-4" id="lp-radius" style="margin:6px 0 10px;">
          ${[5, 10, 15, 25].map((k) => `<button type="button" data-km="${k}" class="${radius === k ? "active period-active" : ""}">${k} km</button>`).join("")}
        </div>
        ${props.length ? props.map((g, i) => `
          <button type="button" class="choice-tile lp-pick" data-i="${i}" style="margin-bottom:6px;">
            <span>${fmtDateFullFR(g.date)} — ${g.per === "matin" ? "matin" : "après-midi"}<span class="sub">${g.n} RDV · le plus proche : ${escapeHtml(g.nearest)} (${g.min.toFixed(1)} km)</span></span>
          </button>`).join("") : `<p class="near-hint">Aucune tournée à venir dans ce rayon (60 prochains jours).</p>`}
      ` : `<p class="near-hint">Adresse du client non géocodée : choisis un jour manuellement.</p>`}
      <div class="info-block" style="margin-top:10px;">
        <h3>Un autre jour</h3>
        <div class="form-row"><input type="date" id="lp-date" value="${todayISO}" /></div>
        <div class="pill-choice" id="lp-per" style="margin-bottom:8px;">
          <button type="button" data-val="matin" class="active period-active">Matin</button>
          <button type="button" data-val="apres-midi">Après-midi</button>
        </div>
        <button class="btn-primary" id="lp-manual" style="width:100%;">Planifier ce jour</button>
      </div>
      <div class="sheet-actions"><button class="btn-secondary" id="lp-cancel" style="width:100%;">Annuler</button></div>
    `);
    document.querySelectorAll("#lp-radius button").forEach((b) => { b.onclick = () => { radius = parseInt(b.dataset.km, 10); draw(); }; });
    document.querySelectorAll(".lp-pick").forEach((b) => { b.onclick = () => assign(props[parseInt(b.dataset.i, 10)].date, props[parseInt(b.dataset.i, 10)].per); });
    let per = "matin";
    document.querySelectorAll("#lp-per button").forEach((b) => {
      b.onclick = () => { per = b.dataset.val; document.querySelectorAll("#lp-per button").forEach((x) => x.classList.remove("active", "period-active")); b.classList.add("active", "period-active"); };
    });
    document.getElementById("lp-manual").onclick = () => {
      const d = document.getElementById("lp-date").value;
      if (!d) { toast("Choisis une date"); return; }
      assign(d, per);
    };
    document.getElementById("lp-cancel").onclick = () => { closeSheet(); if (onDone) onDone(); };
  }
  async function assign(date, per) {
    l.livraisonDate = date; l.livraisonPeriode = per; l.livraisonOrdre = null;
    await saveCommandes(all);
    closeSheet();
    toast(`Livraison planifiée : ${fmtDateFR(date)} ${per === "matin" ? "matin" : "après-midi"}`);
    if (onDone) onDone();
  }
  draw();
}

let piecesFilter = "a_commander";
async function openPiecesSheet() {
  const list = await loadCommandes();
  const clients = await DB.listClients();
  const cmap = Object.fromEntries(clients.map((c) => [c.id, c]));
  const rdvMap = Object.fromEntries((await DB.listRendezvous()).map((r) => [r.id, r]));
  const todayISO = toISO(new Date());
  const counts = Object.fromEntries(PIECE_STATUTS.map((s) => [s.key, list.filter((c) => c.statut === s.key).length]));
  const shown = list.filter((c) => c.statut === piecesFilter).sort((a, b) => {
    const da = pieceDueISO(a, rdvMap) || "9999", db = pieceDueISO(b, rdvMap) || "9999";
    return da.localeCompare(db) || (a.creeLe || "").localeCompare(b.creeLe || "");
  });
  const st = PIECE_STATUTS.find((s) => s.key === piecesFilter);

  const rows = shown.map((c) => {
    const cl = cmap[c.clientId];
    const due = pieceDueISO(c, rdvMap);
    const rdv = c.rdvId && rdvMap[c.rdvId];
    const late = c.statut === "a_commander" && due && due <= todayISO;
    let tag = "";
    if (c.statut === "a_commander" && due) tag = late ? `<span class="piece-tag late">${due < todayISO ? "En retard — à commander avant le " : "À commander aujourd'hui ("}${fmtDateFR(due)}${due < todayISO ? "" : ")"}</span>` : `<span class="piece-tag">À commander avant le ${fmtDateFR(due)}</span>`;
    else if (c.statut === "receptionne") tag = c.livraisonDate
      ? `<span class="piece-tag ${c.livraisonDate < todayISO ? "late" : ""}">📦 Livraison prévue le ${fmtDateFR(c.livraisonDate)} ${c.livraisonPeriode === "matin" ? "matin" : "après-midi"}${c.livraisonDate < todayISO ? " (dépassée)" : ""}</span>`
      : `<span class="piece-tag late">À livrer — non planifiée</span>`;
    const mm = cl ? [cl.marque, cl.modele].filter(Boolean).join(" ") : "";
    const hist = [c.commandeLe && `commandé le ${fmtDateFR(c.commandeLe)}`, c.receptionneLe && `réceptionné le ${fmtDateFR(c.receptionneLe)}`, c.livreLe && `livré le ${fmtDateFR(c.livreLe)}`].filter(Boolean).join(" · ");
    const prev = PIECE_STATUTS[PIECE_STATUTS.findIndex((x) => x.key === c.statut) - 1];
    return `
      <div class="info-block piece-item ${late || c.statut === "receptionne" ? "is-late" : ""}">
        <div style="font-weight:700;font-size:16px;">${escapeHtml(c.nom)}</div>
        <div style="margin:3px 0;font-weight:600;">${escapeHtml(clientFullName(cl) || "Client")}</div>
        <div class="near-hint" style="margin:0 0 2px;">Poêle : ${mm ? escapeHtml(mm) : "marque / modèle non renseignés"}</div>
        ${cl && cl.adresse ? `<div class="near-hint" style="margin:0 0 2px;">${escapeHtml(cl.adresse)}</div>` : ""}
        ${rdv ? `<div class="near-hint" style="margin:0 0 4px;">RDV ${rdv.statut === "honore" ? "honoré" : "prévu"} le ${fmtDateFR(rdv.date)}</div>` : `<div class="near-hint" style="margin:0 0 4px;">Sans rendez-vous associé</div>`}
        ${tag}
        ${hist ? `<div class="near-hint" style="margin-top:4px;">${hist}</div>` : ""}
        <div style="display:flex;gap:6px;margin-top:8px;">
          ${c.statut === "receptionne" ? `<button class="btn-secondary piece-plan" data-id="${c.id}" style="flex:1;">📅 ${c.livraisonDate ? "Replanifier" : "Planifier"}</button>` : ""}
          ${prev ? `<button class="btn-secondary piece-prev" data-id="${c.id}" style="flex:0 0 auto;">↩︎</button>` : ""}
          ${cl && cl.telephone ? `<a class="btn-secondary" href="tel:${cl.telephone.replace(/\s+/g, "")}" style="flex:0 0 auto;text-align:center;text-decoration:none;">📞</a>` : ""}
          ${st.next ? `<button class="btn-primary piece-next" data-id="${c.id}" style="flex:1;">${PIECE_STATUTS.find((x) => x.key === st.next).label === "Livré" ? "Marquer « Livré »" : st.nextLabel}</button>` : ""}
          <button class="btn-danger piece-del" data-id="${c.id}" style="flex:0 0 auto;" aria-label="Supprimer">🗑</button>
        </div>
      </div>`;
  }).join("");

  openSheet(`
    <h2>Pièces à commander</h2>
    <div class="pill-choice pill-4" id="pieces-tabs" style="margin-bottom:10px;">
      ${PIECE_STATUTS.map((s) => `<button type="button" data-val="${s.key}" class="${piecesFilter === s.key ? "active period-active" : ""}">${s.label}${counts[s.key] ? ` (${counts[s.key]})` : ""}</button>`).join("")}
    </div>
    ${shown.length ? rows : `<p class="near-hint">Rien dans « ${st.label} ».</p>`}
    <button class="btn-primary" id="piece-add-btn" style="width:100%;margin-top:6px;">+ Ajouter une pièce</button>
    <div class="sheet-actions"><button class="btn-secondary" id="ok-btn" style="width:100%;">Fermer</button></div>
  `);
  document.getElementById("ok-btn").onclick = () => { closeSheet(); if (state.view === "accueil") render(); };
  document.querySelectorAll("#pieces-tabs button").forEach((b) => { b.onclick = () => { piecesFilter = b.dataset.val; openPiecesSheet(); }; });
  document.getElementById("piece-add-btn").onclick = () => openPieceAddSheet();

  const changeStatus = async (id, dir) => {
    const all = await loadCommandes();
    const c = all.find((x) => x.id === id);
    if (!c) return;
    const i = PIECE_STATUTS.findIndex((x) => x.key === c.statut);
    const target = PIECE_STATUTS[i + dir];
    if (!target) return;
    c.statut = target.key;
    const today = toISO(new Date());
    if (dir > 0) { if (target.key === "commande") c.commandeLe = today; if (target.key === "receptionne") c.receptionneLe = today; if (target.key === "livre") c.livreLe = today; }
    await saveCommandes(all);
    toast(`Pièce : ${target.label}`);
    piecesFilter = target.key;
    openPiecesSheet();
  };
  document.querySelectorAll(".piece-next").forEach((b) => { b.onclick = () => changeStatus(b.dataset.id, 1); });
  document.querySelectorAll(".piece-plan").forEach((b) => { b.onclick = () => openLivraisonPlanner(b.dataset.id, () => openPiecesSheet()); });
  document.querySelectorAll(".piece-prev").forEach((b) => { b.onclick = () => changeStatus(b.dataset.id, -1); });
  document.querySelectorAll(".piece-del").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("Supprimer cette pièce de la liste ?")) return;
      await saveCommandes((await loadCommandes()).filter((x) => x.id !== b.dataset.id));
      openPiecesSheet();
    };
  });
}

// Ajout manuel (appel téléphonique, etc.) : choix de la fiche client + nom de la pièce.
async function openPieceAddSheet() {
  const clients = await DB.listClients();
  let selected = null;
  openSheet(`
    <h2>Ajouter une pièce</h2>
    <div class="form-row"><label>Pièce</label><input type="text" id="pa-nom" placeholder="Ex : joint de porte, bougie…" /></div>
    <div class="form-row">
      <label>Client concerné</label>
      <div id="pa-selected" class="client-picker-selected"></div>
      <input type="text" id="pa-search" placeholder="Rechercher un client…" />
      <div id="pa-results" class="client-picker-results"></div>
    </div>
    <div class="sheet-actions">
      <button class="btn-secondary" id="pa-cancel">Annuler</button>
      <button class="btn-primary" id="pa-save">Ajouter</button>
    </div>
  `);
  const resEl = document.getElementById("pa-results");
  const selEl = document.getElementById("pa-selected");
  function showSelected() {
    if (!selected) { selEl.innerHTML = ""; return; }
    const mm = [selected.marque, selected.modele].filter(Boolean).join(" ");
    selEl.innerHTML = `<div class="info-block" style="margin:6px 0;"><strong>${escapeHtml(clientFullName(selected))}</strong><div class="near-hint">${mm ? escapeHtml(mm) : "Marque / modèle non renseignés"}${selected.adresse ? " — " + escapeHtml(selected.adresse) : ""}</div></div>`;
  }
  document.getElementById("pa-search").oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (!q) { resEl.innerHTML = ""; return; }
    const found = clients.filter((c) => (clientFullName(c) || "").toLowerCase().includes(q) || (c.adresse || "").toLowerCase().includes(q)).slice(0, 8);
    resEl.innerHTML = found.map((c) => `<button type="button" class="client-result" data-id="${c.id}">${escapeHtml(clientFullName(c))}<span class="sub"> ${escapeHtml(c.adresse || "")}</span></button>`).join("") || `<p class="near-hint">Aucun client trouvé.</p>`;
    resEl.querySelectorAll("[data-id]").forEach((b) => {
      b.onclick = () => { selected = clients.find((c) => c.id === b.dataset.id); resEl.innerHTML = ""; e.target.value = ""; showSelected(); };
    });
  };
  document.getElementById("pa-cancel").onclick = () => openPiecesSheet();
  document.getElementById("pa-save").onclick = async () => {
    const nom = document.getElementById("pa-nom").value.trim();
    if (!nom) { toast("Indique la pièce à commander"); return; }
    if (!selected) { toast("Sélectionne le client concerné"); return; }
    const all = await loadCommandes();
    all.push({ id: uid(), nom, clientId: selected.id, rdvId: null, delaiJours: null, statut: "a_commander", creeLe: toISO(new Date()) });
    await saveCommandes(all);
    piecesFilter = "a_commander";
    toast("Pièce ajoutée");
    openPiecesSheet();
  };
}

// ---------- Récapitulatif RDV honorés (facturation) ----------
async function buildRecapData(startISO, endISO) {
  const rdvs = (await DB.listRendezvous())
    .filter((r) => r.statut === "honore" && r.date >= startISO && r.date <= endISO)
    .sort((a, b) => a.date.localeCompare(b.date));
  const clients = await DB.listClients();
  const cmap = Object.fromEntries(clients.map((c) => [c.id, c]));

  const nouveaux = [];
  const habituels = [];
  for (const r of rdvs) {
    const c = cmap[r.clientId];
    if (c && c.pastilleBleue) continue; // clients "pastille bleue" exclus du récapitulatif
    const entry = {
      nomLigne: recapNameLine(c),
      adresse: (c && c.adresse) || r.adresse || "",
      telephone: [(c && c.telephone) || "", (c && c.telephone2) || ""].filter(Boolean).join(" / "),
      email: (c && c.email) || "",
      marque: (c && c.marque) || "",
      modele: (c && c.modele) || "",
      raison: r.type === "entretien" ? "Entretien" : "Dépannage",
      montant: r.montant || null,
      paiement: r.paiement || null,
      compteRendu: r.compteRenduHonore || "", // repli pour les RDV honorés avant l'ajout du formulaire structuré
    };
    // Utilise le statut figé sur le rendez-vous au moment où il a été honoré (fiable
    // même si la fiche client est passée à "existant" depuis). Pour les rendez-vous
    // honorés avant l'ajout de ce figeage, on retombe sur l'état actuel de la fiche.
    const etaitNouveau = r.etaitNouveauClient != null ? r.etaitNouveauClient : (c && c.nouveauClient === "oui");
    if (etaitNouveau) nouveaux.push(entry);
    else habituels.push(entry);
  }
  return { nouveaux, habituels };
}

function recapNameLine(c) {
  if (!c) return "Client supprimé";
  const nomMaj = (c.nom || "").toUpperCase();
  return c.prenom ? `${nomMaj}, ${c.prenom}` : nomMaj;
}

function formatRecapEntry(e) {
  const paiementLines = e.paiement ? formatPaiementLines(e.paiement) : (e.compteRendu ? [e.compteRendu] : ["⚠️ Paiement non renseigné"]);
  const montantLines = e.montant ? formatMontantLines(e.montant) : [];
  const lines = [
    `${e.nomLigne} :`,
    e.adresse || "(adresse non renseignée)",
    `Téléphone : ${e.telephone || "—"}`,
    `E-mail : ${e.email || "—"}`,
    `Raison : ${e.raison}`,
    `Marque : ${e.marque || "—"}`,
    `Modèle : ${e.modele || "—"}`,
    ...montantLines,
    ...paiementLines,
  ];
  return lines.join("\n");
}

function currentRecapRange() {
  const today = new Date();
  const monday = startOfWeek(today);
  const friday = addDays(monday, 4);
  const todayISO = toISO(today);
  const fridayISO = toISO(friday);
  const endISO = todayISO <= fridayISO ? todayISO : fridayISO;
  return { startISO: toISO(monday), endISO };
}

async function openRecapHonores() {
  const recapEmail = await DB.getParam("recapEmail", "");
  if (!recapEmail) {
    toast("Renseigne d'abord une adresse e-mail dans Réglages");
    navigate("reglages");
    return;
  }

  const todayISO = toISO(new Date());
  const weekStart = toISO(startOfWeek(new Date()));
  const weekEnd = toISO(addDays(startOfWeek(new Date()), 4));
  let choice = "semaine";
  openSheet(`
    <h2>Récapitulatif — période</h2>
    <div class="pill-choice pill-3" id="rc-choice" style="margin-bottom:12px;">
      <button type="button" data-val="jour">Aujourd'hui</button>
      <button type="button" data-val="semaine" class="active period-active">Toute la semaine</button>
      <button type="button" data-val="periode">Période</button>
    </div>
    <p class="near-hint" id="rc-hint" style="margin:0 0 10px;"></p>
    <div id="rc-custom" hidden>
      <div class="form-row-2">
        <div class="form-row"><label>Du</label><input type="date" id="rc-from" value="${weekStart}" /></div>
        <div class="form-row"><label>Au</label><input type="date" id="rc-to" value="${todayISO}" /></div>
      </div>
    </div>
    <div class="sheet-actions">
      <button class="btn-secondary" id="rc-cancel">Annuler</button>
      <button class="btn-primary" id="rc-go">Préparer l'e-mail</button>
    </div>
  `);
  const hint = document.getElementById("rc-hint");
  function refreshHint() {
    document.getElementById("rc-custom").hidden = choice !== "periode";
    hint.textContent = choice === "jour" ? `Interventions honorées du ${fmtDateFullFR(todayISO)}.`
      : choice === "semaine" ? `Interventions honorées du ${fmtDateFullFR(weekStart)} au ${fmtDateFullFR(weekEnd)}.` : "Choisis la première et la dernière date.";
  }
  refreshHint();
  document.querySelectorAll("#rc-choice button").forEach((b) => {
    b.onclick = () => {
      choice = b.dataset.val;
      document.querySelectorAll("#rc-choice button").forEach((x) => x.classList.remove("active", "period-active"));
      b.classList.add("active", "period-active");
      refreshHint();
    };
  });
  document.getElementById("rc-cancel").onclick = closeSheet;
  document.getElementById("rc-go").onclick = async () => {
    let startISO, endISO;
    if (choice === "jour") startISO = endISO = todayISO;
    else if (choice === "semaine") { startISO = weekStart; endISO = weekEnd; }
    else {
      startISO = document.getElementById("rc-from").value;
      endISO = document.getElementById("rc-to").value;
      if (!startISO || !endISO) { toast("Choisis les deux dates"); return; }
      if (startISO > endISO) { toast("La date de début doit précéder la date de fin"); return; }
    }
    closeSheet();
    await sendRecapEmail(recapEmail, startISO, endISO);
  };
}

async function sendRecapEmail(recapEmail, startISO, endISO) {
  const { nouveaux, habituels } = await buildRecapData(startISO, endISO);

  if (nouveaux.length === 0 && habituels.length === 0) {
    toast("Aucun rendez-vous honoré sur cette période");
    return;
  }

  const sameDay = startISO === endISO;
  const periodeTxt = sameDay ? `du ${fmtDateFullFR(startISO)}` : `du ${fmtDateFullFR(startISO)} au ${fmtDateFullFR(endISO)}`;
  let body = `Bonjour,\n\nVoici le récapitulatif des interventions honorées ${periodeTxt}.\n\n`;
  if (nouveaux.length) {
    body += "Nouveaux clients :\n\n" + nouveaux.map((e) => formatRecapEntry(e)).join("\n\n") + "\n\n";
  }
  if (habituels.length) {
    body += "Clients existants :\n\n" + habituels.map((e) => formatRecapEntry(e)).join("\n\n") + "\n\n";
  }
  body += "Merci,";

  const subject = sameDay ? `Récapitulatif interventions — ${fmtDateFR(startISO)}` : `Récapitulatif interventions — du ${fmtDateFR(startISO)} au ${fmtDateFR(endISO)}`;
  window.location.href = `mailto:${recapEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

async function maybeFridayReminder() {
  const today = new Date();
  if (today.getDay() !== 5) return; // 5 = vendredi
  const todayISO = toISO(today);
  const lastShown = await DB.getParam("lastFridayReminderDate", null);
  if (lastShown === todayISO) return;
  await DB.setParam("lastFridayReminderDate", todayISO);
  toast("N'oublie pas d'envoyer le récapitulatif des RDV honorés aujourd'hui !");
}

async function maybeStaleCalendarWarning() {
  const connected = await isCalendarConnected();
  if (!connected) return;
  const lastSync = await DB.getParam("lastCalendarSyncAt", null);
  const stale = !lastSync || Date.now() - new Date(lastSync).getTime() > 48 * 60 * 60 * 1000;
  if (!stale) return;
  const todayISO = toISO(new Date());
  const lastShown = await DB.getParam("lastStaleCalendarWarningDate", null);
  if (lastShown === todayISO) return;
  await DB.setParam("lastStaleCalendarWarningDate", todayISO);
  toast("⚠️ Google Agenda pas synchronisé depuis plus de 48h — vérifie ta connexion dans Réglages.");
}

// ---------- Vue Agenda (colonnes semaine, façon Google Agenda) ----------
async function renderAgenda() {
  root.innerHTML = `
    <input type="text" class="search-bar" id="agenda-search" placeholder="Rechercher un client dans l'agenda…" value="${escapeHtml(state.agendaSearch)}" />
    <div id="calendar-sync-status"></div>
    <div id="agenda-body"></div>
  `;
  const input = document.getElementById("agenda-search");
  input.oninput = () => { state.agendaSearch = input.value; refreshAgendaBody(); };
  await renderCalendarSyncStatusLine();
  await refreshAgendaBody();
}

function fmtRelativeTime(iso) {
  if (!iso) return "jamais";
  const diffMs = Date.now() - new Date(iso).getTime();
  const h = Math.floor(diffMs / (60 * 60 * 1000));
  if (h < 1) return "à l'instant";
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  return `il y a ${d} j`;
}

async function renderCalendarSyncStatusLine() {
  const el = document.getElementById("calendar-sync-status");
  if (!el) return;
  const connected = await isCalendarConnected();
  if (!connected) { el.innerHTML = ""; return; }
  const lastSync = await DB.getParam("lastCalendarSyncAt", null);
  const stale = !lastSync || Date.now() - new Date(lastSync).getTime() > 48 * 60 * 60 * 1000;
  el.innerHTML = `
    <button type="button" id="agenda-resync-btn" class="link-btn" style="margin:-6px 0 12px;font-size:11.5px;${stale ? "color:var(--danger);" : ""}">
      ${stale ? "⚠️" : "🔄"} Agenda perso synchronisé ${fmtRelativeTime(lastSync)} — appuyer pour resynchroniser
    </button>
  `;
  document.getElementById("agenda-resync-btn").onclick = async () => {
    toast("Synchronisation en cours…");
    const r = await runCalendarSync();
    toast(r.ok ? "Synchronisation réussie ✓" : "Échec : " + r.error);
    await renderCalendarSyncStatusLine();
    await refreshAgendaBody();
  };
}

// Change de semaine avec une petite animation de glissement (le contenu actuel sort
// d'un côté, le nouveau entre de l'autre), utilisée par le swipe et par les flèches.
// Vacances scolaires zone B (académie de Normandie) — dates officielles publiées par le
// ministère de l'Éducation nationale (arrêtés du 22 octobre 2025 et précédents).
// À mettre à jour manuellement quand de nouvelles années scolaires sont publiées.
const ZONE_B_HOLIDAYS = [
  { name: "Toussaint", start: "2025-10-18", end: "2025-11-03" },
  { name: "Noël", start: "2025-12-20", end: "2026-01-05" },
  { name: "Hiver", start: "2026-02-14", end: "2026-03-02" },
  { name: "Printemps", start: "2026-04-11", end: "2026-04-27" },
  { name: "Été", start: "2026-07-04", end: "2026-09-01" },
  { name: "Toussaint", start: "2026-10-17", end: "2026-11-02" },
  { name: "Noël", start: "2026-12-19", end: "2027-01-04" },
  { name: "Hiver", start: "2027-02-20", end: "2027-03-08" },
  { name: "Printemps", start: "2027-04-17", end: "2027-05-03" },
  { name: "Été", start: "2027-07-03", end: "2027-09-01" },
];
function getZoneBHoliday(iso) {
  const h = ZONE_B_HOLIDAYS.find((h) => iso >= h.start && iso <= h.end);
  return h ? h.name : null;
}

function changeWeek(days) {
  const body = document.getElementById("agenda-body");
  if (!body) { state.weekStart = addDays(state.weekStart, days); refreshAgendaBody(); return; }
  const dir = days > 0 ? "left" : "right";
  body.classList.add(`agenda-slide-out-${dir}`);
  setTimeout(() => {
    state.weekStart = addDays(state.weekStart, days);
    body.classList.remove(`agenda-slide-out-${dir}`);
    refreshAgendaBody().then(() => {
      body.classList.add(`agenda-slide-in-${dir}`);
      setTimeout(() => body.classList.remove(`agenda-slide-in-${dir}`), 220);
    });
  }, 140);
}

async function refreshAgendaBody() {
  const container = document.getElementById("agenda-body");
  if (!container) return;

  if (state.agendaSearch.trim()) {
    container.innerHTML = await renderAgendaSearchHtml(state.agendaSearch.trim());
    container.querySelectorAll("[data-goto-date]").forEach((el) => {
      el.onclick = () => {
        state.weekStart = startOfWeek(new Date(el.dataset.gotoDate));
        state.agendaSearch = "";
        const input = document.getElementById("agenda-search");
        if (input) input.value = "";
        refreshAgendaBody();
      };
    });
    return;
  }

  const days = Array.from({ length: 5 }, (_, i) => addDays(state.weekStart, i));
  const startISO = toISO(days[0]), endISO = toISO(days[days.length - 1]);
  const weekRdvs = await DB.listRendezvousRange(startISO, endISO);
  const byDate = {};
  weekRdvs.forEach((r) => { (byDate[r.date] ||= []).push(r); });

  const clients = await DB.listClients();
  const clientMap = Object.fromEntries(clients.map((c) => [c.id, c]));
  const today = new Date();
  const domicile = await getDomicileCoords();
  const weekLivs = (await loadCommandes()).filter((c) => c.statut === "receptionne" && c.livraisonDate && c.livraisonDate >= startISO && c.livraisonDate <= endISO);

  let html = `
    <div class="week-nav">
      <button id="week-prev" aria-label="Semaine précédente">
        <svg viewBox="0 0 24 24" width="18" height="18"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M15 6l-6 6 6 6"/></svg>
      </button>
      <button id="week-today" class="week-label">${fmtShort(days[0])} – ${fmtShort(days[days.length - 1])}</button>
      <button id="week-next" aria-label="Semaine suivante">
        <svg viewBox="0 0 24 24" width="18" height="18"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 6l6 6-6 6"/></svg>
      </button>
      <span class="week-jump-wrap">
        <button id="week-jump-btn" class="week-jump-btn" aria-label="Aller à une date">
          <svg viewBox="0 0 24 24" width="17" height="17"><path fill="currentColor" d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zM5 9h14v11H5V9z"/></svg>
        </button>
        <input type="date" id="week-jump-input" class="week-jump-input" value="${toISO(days[0])}" />
      </span>
    </div>
    <div class="week-grid">
  `;

  for (const d of days) {
    const iso = toISO(d);
    const isToday = isSameDay(d, today);
    const livsDay = weekLivs.filter((l) => l.livraisonDate === iso);
    const items = [...(byDate[iso] || []), ...livsDay.map((l) => ({ _liv: l, id: "liv:" + l.id, clientId: l.clientId, periode: l.livraisonPeriode, ordre: l.livraisonOrdre ?? Infinity }))]
      .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
    const pendingCount = items.filter((r) => r.statut !== "honore").length;
    const calEvents = await getCalendarEventsForDate(iso);
    const holiday = getZoneBHoliday(iso);
    const customEvents = await getCustomEventsForDate(iso);
    const matinItems = items.filter((r) => r.periode === "matin");
    const apremItems = items.filter((r) => r.periode === "apres-midi");
    const autresItems = items.filter((r) => r.periode !== "matin" && r.periode !== "apres-midi");

    html += `<div class="day-col ${isToday ? "is-today" : ""}">
      <div class="day-col-head">
        <div class="dow">${JOURS_COURT[(d.getDay() + 6) % 7]}</div>
        <div class="dnum">${d.getDate()}</div>
      </div>
      ${holiday ? `<div class="holiday-chip">🏖️ ${escapeHtml(holiday)}</div>` : ""}
      ${calEvents.map((ev) => `<div class="cal-chip">📅 ${ev.time ? escapeHtml(ev.time) + " · " : ""}${escapeHtml(ev.title)}</div>`).join("")}
      ${customEvents.map((ev) => `<div class="cal-chip cal-chip-custom" data-custom-event="${ev.id}" data-custom-title="${escapeAttr(ev.title)}">📌 ${ev.periode ? `<strong>${ev.periode === "matin" ? "Matin" : "Après-midi"}</strong> · ` : ""}${escapeHtml(ev.title)}</div>`).join("")}
      ${pendingCount >= 2 ? `<button class="day-col-optimize" data-optimize="${iso}" title="Optimiser les trajets">
        <svg viewBox="0 0 24 24" width="13" height="13"><path fill="currentColor" d="M12 2c1 3-1 4-1 6 0 1.2 1 2 2 2 1.3 0 2-1 2-2.2 1.6 1.4 3 3.7 3 6.2a6 6 0 0 1-12 0c0-2.6 1.1-4.3 2.3-6C9.2 6.3 10.5 4.4 12 2Z"/></svg>
      </button>` : ""}
      ${matinItems.length ? `<div class="day-period-label">Matin</div>${matinItems.map((r) => r._liv ? renderLivraisonChip(r._liv, clientMap) : renderRdvChip(r, clientMap, domicile)).join("")}` : ""}
      ${apremItems.length ? `<div class="day-period-label">Après-midi</div>${apremItems.map((r) => r._liv ? renderLivraisonChip(r._liv, clientMap) : renderRdvChip(r, clientMap, domicile)).join("")}` : ""}
      ${autresItems.length ? `<div class="day-period-label">Non précisé</div>${autresItems.map((r) => r._liv ? renderLivraisonChip(r._liv, clientMap) : renderRdvChip(r, clientMap, domicile)).join("")}` : ""}
      <button class="day-col-add" data-add="${iso}">+</button>
    </div>`;
  }

  html += `</div>`;
  container.innerHTML = html;

  document.getElementById("week-prev").onclick = () => changeWeek(-7);
  document.getElementById("week-next").onclick = () => changeWeek(7);
  document.getElementById("week-today").onclick = () => { state.weekStart = startOfWeek(new Date()); refreshAgendaBody(); };
  const jumpInput = document.getElementById("week-jump-input");
  document.getElementById("week-jump-btn").onclick = () => { jumpInput.showPicker ? jumpInput.showPicker() : jumpInput.focus(); };
  jumpInput.onchange = () => {
    if (!jumpInput.value) return;
    state.weekStart = startOfWeek(new Date(jumpInput.value));
    refreshAgendaBody();
  };

  container.querySelectorAll("[data-rdv-chip]").forEach((el) => {
    el.onclick = () => openRdvDetail(el.dataset.rdvChip);
  });
  container.querySelectorAll("[data-liv-chip]").forEach((el) => {
    el.onclick = () => openLivraisonDetail(el.dataset.livChip);
  });
  container.querySelectorAll("[data-optimize]").forEach((el) => {
    el.onclick = () => optimizeDay(el.dataset.optimize);
  });
  container.querySelectorAll("[data-add]").forEach((el) => {
    el.onclick = () => openRdvForm({ date: el.dataset.add });
  });
  container.querySelectorAll("[data-custom-event]").forEach((el) => {
    el.onclick = () => confirmDeleteCustomEvent(el.dataset.customEvent, el.dataset.customTitle);
  });
}

function renderRdvChip(r, clientMap, domicile) {
  const c = clientMap[r.clientId];
  const name = c ? clientFullName(c) : "Client supprimé";
  const addr = c ? c.adresse : (r.adresse || "");
  const honore = r.statut === "honore";
  const hasComment = c && c.commentaires;

  let distClass = "";
  if (!honore && domicile && c && c.lat != null) {
    const d = haversineKm(domicile.lat, domicile.lon, c.lat, c.lon);
    distClass = d <= 10 ? "dist-green" : d <= 15 ? "dist-orange" : "dist-red";
  }
  const chipClass = honore ? "is-honore" : distClass;
  const typeBadgeClass = r.type === "entretien" ? "type-badge-entretien" : "type-badge-depannage";
  const typeBadgeLabel = r.type === "entretien" ? "Entretien" : "Dépannage";

  return `<button class="rdv-chip ${chipClass}" data-rdv-chip="${r.id}" data-client-id="${r.clientId || ""}">
    <div class="chip-top-row">
      <span class="type-badge ${typeBadgeClass}">${typeBadgeLabel}</span>
      ${honore ? '<span class="chip-period">✓</span>' : ""}
    </div>
    <span class="chip-name">${hasComment ? '<span title="Commentaire client">⚠️</span> ' : ""}${clientBadge(c)}${escapeHtml(name)}</span>
    ${addr ? `<span class="chip-addr">📍 ${escapeHtml(addr)}</span>` : ""}
  </button>`;
}

async function renderAgendaSearchHtml(query) {
  const todayISO = toISO(new Date());
  const q = normalizeForMatch(query);
  const all = (await DB.listRendezvous()).filter((r) => r.date >= todayISO);
  const clients = await DB.listClients();
  const cmap = Object.fromEntries(clients.map((c) => [c.id, c]));

  const matches = all
    .map((r) => ({ r, c: cmap[r.clientId] }))
    .filter((x) => x.c && normalizeForMatch(clientFullName(x.c)).includes(q))
    .sort((a, b) => a.r.date.localeCompare(b.r.date));

  if (matches.length === 0) {
    return `<div class="empty-state"><span class="emoji">🔍</span>Aucun rendez-vous à venir pour ce client.</div>`;
  }
  return matches.map(({ r, c }) => `
    <button class="near-item-block" data-goto-date="${r.date}">
      <span class="nib-date">${fmtDateFR(r.date)}</span>
      <span class="nib-name">${clientBadge(c)}${escapeHtml(clientFullName(c))}</span>
      <span class="nib-addr">📍 ${escapeHtml(c.adresse || "")}</span>
    </button>
  `).join("");
}

// ---------- Optimisation de trajet ----------
async function getDomicileAdresse() {
  return DB.getParam("domicileAdresse", "");
}
async function getDomicileCoords() {
  const addr = await getDomicileAdresse();
  if (!addr) return null;
  const cached = await DB.getParam("domicileCoords", null);
  if (cached && cached.lat != null && cached.forAddress === addr) return cached;
  const coords = await geocodeAddress(addr);
  if (!coords) return null;
  const toStore = { ...coords, forAddress: addr };
  await DB.setParam("domicileCoords", toStore);
  return toStore;
}

function getCurrentPosition() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });
}

async function optimizeDay(dateISO) {
  const domicileAdresse = await getDomicileAdresse();
  openSheet(`
    <h2>Point de départ</h2>
    <p style="color:var(--smoke);font-size:13px;margin:-6px 0 14px;">D'où pars-tu pour cette tournée ? Les périodes Matin et Après-midi sont calculées séparément, puis tu reviens au domicile entre les deux (et à la fin).</p>
    <button class="choice-tile" id="opt-domicile">
      <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 3l9 8h-3v9h-5v-6H11v6H6v-9H3z"/></svg>
      <span>Domicile<span class="sub">${domicileAdresse || "Non configurée — appuie ici pour la renseigner dans Réglages"}</span></span>
    </button>
    <button class="choice-tile" id="opt-gps">
      <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 2a1 1 0 0 1 1 1v1.06A8 8 0 0 1 20 12a1 1 0 1 1 0 2 8 8 0 0 1-7 6.94V22a1 1 0 1 1-2 0v-1.06A8 8 0 0 1 4 14a1 1 0 1 1 0-2 8 8 0 0 1 7-6.94V3a1 1 0 0 1 1-1zm0 5.5A4.5 4.5 0 1 0 12 16a4.5 4.5 0 0 0 0-8.5zm0 2.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></svg>
      <span>Ma position actuelle<span class="sub">Géolocaliser le téléphone maintenant</span></span>
    </button>
    <button class="choice-tile" id="opt-none">
      <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-4.4 0-8 2.2-8 5v3h16v-3c0-2.8-3.6-5-8-5z"/></svg>
      <span>Sans point de départ<span class="sub">Commencer par le client le plus proche</span></span>
    </button>
  `);

  document.getElementById("opt-domicile").onclick = async () => {
    if (!domicileAdresse) { closeSheet(); toast("Renseigne d'abord l'adresse du domicile dans Réglages"); navigate("reglages"); return; }
    closeSheet();
    toast("Localisation du domicile…");
    const coords = await getDomicileCoords();
    if (!coords) { toast("Géocodage du domicile impossible (hors ligne ?)"); return; }
    optimizeBothPeriods(dateISO, coords);
  };
  document.getElementById("opt-gps").onclick = async () => {
    closeSheet();
    toast("Localisation en cours…");
    const coords = await getCurrentPosition();
    if (!coords) { toast("Localisation indisponible"); return; }
    optimizeBothPeriods(dateISO, coords);
  };
  document.getElementById("opt-none").onclick = () => { closeSheet(); optimizeBothPeriods(dateISO, null); };
}

// Demande (facultative) d'un premier/dernier client pour UNE période donnée.
// Renvoie une Promise résolue avec {forceFirst, forceLast}, ou null si annulé.
function askOrderConstraints(label, rdvs) {
  return new Promise(async (resolve) => {
    const clients = await DB.listClients();
    const cmap = Object.fromEntries(clients.map((c) => [c.id, c]));
    const options = rdvs.map((r) => ({ id: r.id, name: clientFullName(cmap[r.clientId]) || "Client" }));
    const optionsHtml = options.map((o) => `<option value="${o.id}">${escapeHtml(o.name)}</option>`).join("");

    openSheet(`
      <h2>Ordre — ${escapeHtml(label)}</h2>
      <p style="color:var(--smoke);font-size:13px;margin:-6px 0 14px;">Facultatif : impose un client en premier et/ou en dernier pour cette période — le reste sera optimisé automatiquement. Si tu choisis un premier client, le trajet démarre directement chez lui (pas de détour par le point de départ).</p>
      <div class="form-row">
        <label>Premier client</label>
        <select id="f-force-first" style="width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font-size:15px;background:var(--surface);color:var(--ink);">
          <option value="">Aucun (laisser optimiser)</option>
          ${optionsHtml}
        </select>
      </div>
      <div class="form-row">
        <label>Dernier client</label>
        <select id="f-force-last" style="width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font-size:15px;background:var(--surface);color:var(--ink);">
          <option value="">Aucun (laisser optimiser)</option>
          ${optionsHtml}
        </select>
      </div>
      <div class="sheet-actions">
        <button class="btn-secondary" id="cancel-btn">Annuler</button>
        <button class="btn-primary" id="go-btn">Continuer</button>
      </div>
    `);
    document.getElementById("cancel-btn").onclick = () => { closeSheet(); resolve(null); };
    document.getElementById("go-btn").onclick = () => {
      const forceFirst = document.getElementById("f-force-first").value || null;
      const forceLast = document.getElementById("f-force-last").value || null;
      if (forceFirst && forceFirst === forceLast) { toast("Choisis deux clients différents pour le premier et le dernier"); return; }
      closeSheet();
      resolve({ forceFirst, forceLast });
    };
  });
}

// Calcule et enregistre l'ordre optimisé pour un lot de rendez-vous (une période).
async function computeOptimizedRoute(rdvs, depart, forceFirstId, forceLastId) {
  const clients = await DB.listClients();
  const cmap = Object.fromEntries(clients.map((c) => [c.id, c]));
  const points = [];
  let missing = 0;
  for (const r of rdvs) {
    const c = cmap[r.clientId];
    if (c && c.lat != null) points.push({ id: r.id, lat: c.lat, lon: c.lon, name: clientFullName(c), badge: (r._liv ? "📦 Livraison — " : "") + clientBadge(c) });
    else missing++;
  }
  if (points.length < 2) return { error: "Pas assez de clients géocodés sur cette période (minimum 2).", missing };

  const result = await optimizeTripConstrained(points, depart, true, forceFirstId, forceLastId);
  for (const rdvId of result.order) {
    const r = rdvs.find((x) => x.id === rdvId);
    if (r) r.ordre = result.order.indexOf(rdvId);
  }
  const livs = rdvs.filter((r) => r._liv && r.ordre != null && points.some((p) => p.id === r.id));
  for (const r of rdvs) if (!r._liv && r.ordre != null && points.some((p) => p.id === r.id)) await DB.saveRendezvous(r);
  if (livs.length) {
    const all = await loadCommandes();
    for (const r of livs) { const c = all.find((x) => x.id === r._liv.id); if (c) c.livraisonOrdre = r.ordre; }
    await saveCommandes(all);
  }

  const names = result.order.map((id) => points.find((p) => p.id === id)).filter(Boolean).map((p) => `${p.badge}${escapeHtml(p.name)}`);
  return { names, missing, distanceKm: result.distanceKm, durationMin: result.durationMin, estimated: result.estimated, startsAtClient: !!forceFirstId };
}

// Orchestre l'optimisation Matin puis Après-midi séparément, puis affiche le résultat combiné.
async function optimizeBothPeriods(dateISO, depart) {
  const allRdvs = (await DB.listRendezvous()).filter((r) => r.date === dateISO && r.statut !== "honore");
  // Les livraisons de pièces planifiées ce jour-là sont des arrêts comme les autres.
  for (const l of await listLivraisonsForDate(dateISO)) {
    allRdvs.push({ id: "liv:" + l.id, clientId: l.clientId, periode: l.livraisonPeriode, ordre: l.livraisonOrdre, _liv: l });
  }
  const groups = [
    { key: "matin", label: "Matin", rdvs: allRdvs.filter((r) => r.periode === "matin") },
    { key: "apres-midi", label: "Après-midi", rdvs: allRdvs.filter((r) => r.periode !== "matin") },
  ].filter((g) => g.rdvs.length >= 2);

  if (groups.length === 0) {
    toast("Il faut au moins 2 rendez-vous géocodés sur une même période (matin ou après-midi) pour optimiser");
    return;
  }

  const outcomes = [];
  for (const g of groups) {
    const constraints = await askOrderConstraints(g.label, g.rdvs);
    if (constraints === null) return; // annulé en cours de route
    const outcome = await computeOptimizedRoute(g.rdvs, depart, constraints.forceFirst, constraints.forceLast);
    outcomes.push({ label: g.label, ...outcome });
  }

  const sections = outcomes.map((o) => {
    if (o.error) return `<div class="info-block"><h3>${escapeHtml(o.label)}</h3><p class="near-hint">${escapeHtml(o.error)}</p></div>`;
    const steps = (o.startsAtClient || !depart) ? o.names : ["Départ", ...o.names];
    return `
      <div class="info-block">
        <h3>${escapeHtml(o.label)}</h3>
        ${o.missing > 0 ? `<p style="color:var(--smoke);font-size:12px;margin:0 0 8px;">${o.missing} client(s) non géocodé(s) ignoré(s).</p>` : ""}
        ${o.estimated ? `<p style="color:var(--ember);font-size:12px;margin:0 0 8px;">⚠️ Calcul routier indisponible — estimation à vol d'oiseau.</p>` : ""}
        <div class="near-list">${steps.map((n, i) => `<div class="near-item"><span>${i + 1}. ${n}</span></div>`).join("")}</div>
        <div class="info-row" style="margin-top:8px;"><span class="k">Distance</span><span class="v">${o.distanceKm.toFixed(1)} km</span></div>
        ${o.durationMin != null ? `<div class="info-row"><span class="k">Durée estimée</span><span class="v">${Math.round(o.durationMin)} min</span></div>` : ""}
        <p style="color:var(--smoke);font-size:11.5px;margin:6px 0 0;">Ordre choisi pour le trajet le plus rapide (temps de route), retour au départ inclus. La distance est celle de ce trajet.</p>
      </div>
    `;
  }).join("");

  openSheet(`
    <h2>Trajets optimisés</h2>
    ${sections}
    <div class="sheet-actions"><button class="btn-primary" id="ok-btn" style="width:100%;">OK</button></div>
  `);
  document.getElementById("ok-btn").onclick = () => { closeSheet(); refreshAgendaBody(); };
}

// ---------- Vue Clients ----------
async function getFilteredClients() {
  let clients = await DB.searchClients(state.clientSearch);
  if (state.clientFilter === "imported") clients = clients.filter((c) => c.source === "import");
  else if (state.clientFilter === "nogeo") clients = clients.filter((c) => c.adresse && c.lat == null);
  return clients;
}

async function renderClients() {
  const allClients = await DB.listClients();
  const importedCount = allClients.filter((c) => c.source === "import").length;
  const nogeoCount = allClients.filter((c) => c.adresse && c.lat == null).length;
  const clients = await getFilteredClients();

  let html = `<h2 class="view-heading">Clients</h2>`;
  if (importedCount > 0 || nogeoCount > 0) {
    html += `
      <div class="pill-choice" id="client-filter-tabs" style="margin-bottom:10px;">
        <button type="button" data-val="all" class="${state.clientFilter === "all" ? "active period-active" : ""}">Tous</button>
        ${importedCount > 0 ? `<button type="button" data-val="imported" class="${state.clientFilter === "imported" ? "active period-active" : ""}">Importés (${importedCount})</button>` : ""}
        ${nogeoCount > 0 ? `<button type="button" data-val="nogeo" class="${state.clientFilter === "nogeo" ? "active period-active" : ""}">Non géocodés (${nogeoCount})</button>` : ""}
      </div>
    `;
    if (state.clientFilter === "imported") {
      html += `<button class="btn-danger" id="delete-all-imported-btn" style="width:100%;margin-bottom:10px;">Supprimer tous les clients importés (${importedCount})</button>`;
    }
  }
  html += `<input type="text" class="search-bar" id="client-search" placeholder="Rechercher un client (nom, adresse, téléphone)" value="${escapeHtml(state.clientSearch)}" />`;

  if (clients.length === 0) {
    html += `<div class="empty-state"><span class="emoji">🔍</span>${state.clientSearch ? "Aucun client trouvé." : (state.clientFilter === "imported" ? "Aucun client importé pour l'instant." : state.clientFilter === "nogeo" ? "Tous les clients sont géocodés 🎉" : "Aucun client pour l'instant.<br>Ajoute ton premier client avec le bouton +.")}</div>`;
  } else {
    html += clients.map((c) => clientRowHtml(c)).join("");
  }

  root.innerHTML = html;
  const filterTabs = document.getElementById("client-filter-tabs");
  if (filterTabs) {
    filterTabs.querySelectorAll("button").forEach((b) => {
      b.onclick = () => { state.clientFilter = b.dataset.val; renderClients(); };
    });
  }
  const deleteAllBtn = document.getElementById("delete-all-imported-btn");
  if (deleteAllBtn) deleteAllBtn.onclick = () => confirmDeleteAllImported(importedCount);
  const input = document.getElementById("client-search");
  input.oninput = () => { state.clientSearch = input.value; renderClientsListOnly(); };
  root.querySelectorAll("[data-client]").forEach((el) => {
    el.onclick = () => navigate("fiche", el.dataset.client);
  });
}

async function confirmDeleteAllImported(count) {
  openSheet(`
    <h2>Supprimer les ${count} clients importés ?</h2>
    <p style="color:var(--smoke);font-size:14px;">Cette action supprime définitivement toutes les fiches encore marquées "Client importé" (jamais modifiées depuis leur création), ainsi que leur éventuel historique. Les clients déjà vérifiés et modifiés ne sont pas concernés.</p>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn">Annuler</button>
      <button class="btn-danger" id="confirm-btn">Supprimer</button>
    </div>
  `);
  document.getElementById("cancel-btn").onclick = closeSheet;
  document.getElementById("confirm-btn").onclick = async () => {
    const toDelete = (await DB.listClients()).filter((c) => c.source === "import");
    for (const c of toDelete) {
      const hist = await DB.listInterventionsForClient(c.id);
      for (const h of hist) await DB.deleteIntervention(h.id);
      await DB.deleteClient(c.id);
    }
    closeSheet();
    toast(`${toDelete.length} client(s) importé(s) supprimé(s)`);
    state.clientFilter = "all";
    render();
  };
}

function clientRowHtml(c) {
  return `<button class="client-row" data-client="${c.id}">
    <span class="client-avatar">${initials(c)}</span>
    <span>
      <span class="cname">${clientBadge(c)}${escapeHtml(clientFullName(c))} ${c.lat != null ? '<span class="geo-dot geo-dot-ok" title="Adresse géocodée"></span>' : (c.adresse ? '<span class="geo-dot geo-dot-missing" title="Adresse non géocodée"></span>' : "")}</span>
      <span class="caddr">${escapeHtml(c.adresse || "Adresse non renseignée")}</span>
    </span>
    <span class="chevron">
      <svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </span>
  </button>`;
}

async function renderClientsListOnly() {
  const clients = await getFilteredClients();
  const container = document.createElement("div");
  if (clients.length === 0) {
    container.innerHTML = `<div class="empty-state"><span class="emoji">🔍</span>${state.clientSearch ? "Aucun client trouvé." : "Aucun client pour l'instant."}</div>`;
  } else {
    container.innerHTML = clients.map((c) => clientRowHtml(c)).join("");
  }
  root.querySelectorAll(".client-row, .empty-state").forEach((n) => n.remove());
  root.append(...container.childNodes);
  root.querySelectorAll("[data-client]").forEach((el) => {
    el.onclick = () => navigate("fiche", el.dataset.client);
  });
}

function initials(c) { return clientInitials(c); }

// ---------- Fiche client ----------
async function renderFiche() {
  const c = await DB.getClient(state.clientId);
  if (!c) { state.view = "clients"; return render(); }

  const historique = await DB.listInterventionsForClient(c.id);
  const todayISO = toISO(new Date());
  const upcomingRdv = (await DB.listRendezvous()).filter((r) => r.clientId === c.id && r.date >= todayISO).sort((a, b) => a.date.localeCompare(b.date));

  const wazeUrl = c.adresse ? `https://waze.com/ul?q=${encodeURIComponent(c.adresse)}&navigate=yes` : null;
  const telHref = c.telephone ? `tel:${c.telephone.replace(/\s+/g, "")}` : null;
  const smsBody = encodeURIComponent("Bonjour, ETS Gallay, je suis en route pour notre rendez-vous. À tout de suite.");
  const smsHref = c.telephone ? `sms:${c.telephone.replace(/\s+/g, "")}?body=${smsBody}` : null;

  root.innerHTML = `
    <div class="fiche-head">
      <p class="fname">${clientBadge(c)}${escapeHtml(clientFullName(c))}</p>
      <p class="faddr">${escapeHtml(c.adresse || "Adresse non renseignée")}</p>
      ${c.adresse ? (c.lat != null
        ? `<p class="geo-status geo-ok">📍 Adresse localisée <a href="https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lon}&zoom=17" target="_blank" rel="noopener" class="link-btn" style="text-decoration:underline;">Voir sur la carte</a></p>`
        : '<p class="geo-status geo-pending">⚠️ Adresse pas encore géocodée <button class="link-btn" id="retry-geo-btn">Réessayer</button></p>') : ""}
    </div>

    <div class="quick-actions">
      <a class="qa-btn" href="${wazeUrl || "#"}" ${wazeUrl ? "" : 'aria-disabled="true"'}>
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 2C6.5 2 2 5.8 2 10.5c0 2.4 1.2 4.6 3.2 6.1-.2.9-.7 2-1.4 2.8-.2.2 0 .6.3.6 1.4-.1 3-.6 4-1.2 1.2.4 2.5.6 3.9.6 5.5 0 10-3.8 10-8.9S17.5 2 12 2z"/></svg>
        Waze
      </a>
      <a class="qa-btn" href="${telHref || "#"}" ${telHref ? "" : 'aria-disabled="true"'}>
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M6.6 10.8c1.4 2.7 3.6 4.9 6.3 6.3l2.1-2.1c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.5.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.5.1.4 0 .8-.2 1L6.6 10.8z"/></svg>
        Appeler
      </a>
      <a class="qa-btn" href="${smsHref || "#"}" ${smsHref ? "" : 'aria-disabled="true"'}>
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M4 4h16v12H7l-3 3V4z"/></svg>
        SMS
      </a>
      <button class="qa-btn" id="qa-rdv">
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zM5 9h14v11H5V9z"/></svg>
        RDV
      </button>
    </div>

    <div class="info-block">
      <h3>Installation</h3>
      <div class="info-row"><span class="k">Marque</span><span class="v">${escapeHtml(c.marque || "—")}</span></div>
      <div class="info-row"><span class="k">Modèle</span><span class="v">${escapeHtml(c.modele || "—")}</span></div>
      ${c.infosComplementaires ? `<div class="info-row"><span class="k">Infos</span><span class="v">${escapeHtml(c.infosComplementaires)}</span></div>` : ""}
    </div>

    <div class="info-block">
      <h3>Coordonnées</h3>
      <div class="info-row"><span class="k">Téléphone</span><span class="v">${c.telephone ? `<a href="tel:${c.telephone.replace(/\s+/g, "")}" style="color:inherit;text-decoration:underline;">${escapeHtml(c.telephone)}</a>` : "—"}</span></div>
      ${c.telephone2 ? `<div class="info-row"><span class="k">Téléphone secondaire</span><span class="v"><a href="tel:${c.telephone2.replace(/\s+/g, "")}" style="color:inherit;text-decoration:underline;">${escapeHtml(c.telephone2)}</a></span></div>` : ""}
      ${c.email ? `<div class="info-row"><span class="k">E-mail</span><span class="v">${escapeHtml(c.email)}</span></div>` : ""}
      <div class="info-row"><span class="k">Nouveau client</span><span class="v">${nouveauClientLabel(c)}</span></div>
    </div>

    ${c.commentaires ? `<div class="info-block"><h3>Commentaires</h3><p class="comment-text">${escapeHtml(c.commentaires)}</p></div>` : ""}

    <div class="info-block">
      <h3>Photos</h3>
      <div id="client-photos-grid">${photoGridHtml(c.photos, true)}</div>
      <input type="file" accept="image/*" capture="environment" id="client-photo-camera-input" hidden />
      <input type="file" accept="image/*" multiple id="client-photo-input" hidden />
      <div class="sheet-actions" style="margin-top:8px;">
        <button class="btn-secondary" id="client-photo-camera-btn">📷 Prendre une photo</button>
        <button class="btn-secondary" id="client-photo-add-btn">🖼️ Choisir dans la galerie</button>
      </div>
    </div>

    <div class="info-block">
      <h3>Rendez-vous à venir</h3>
      ${upcomingRdv.length === 0 ? '<p style="color:var(--smoke);font-size:13.5px;margin:4px 0;">Aucun rendez-vous planifié.</p>' :
        upcomingRdv.map((r) => `
          <button class="hist-item rdv-upcoming-item" data-rdv-upcoming="${r.id}" style="width:100%;text-align:left;background:none;border:none;color:inherit;">
            <div class="hist-top">
              <span class="hist-type ${r.type === "entretien" ? "type-entretien" : "type-depannage"}">${r.type === "entretien" ? "Entretien" : "Dépannage"}</span>
              <span class="hist-date">${fmtDateFR(r.date)}${periodLabel(r.periode) ? " · " + periodLabel(r.periode) : ""}</span>
            </div>
          </button>`).join("")}
    </div>

    <div class="info-block">
      <h3>Historique des interventions</h3>
      <div id="hist-list">
        ${historique.length === 0 ? '<p style="color:var(--smoke);font-size:13.5px;margin:4px 0;">Aucune intervention enregistrée.</p>' :
          historique.map((h) => `
            <div class="hist-item">
              <div class="hist-top">
                <span class="hist-type ${h.type === "entretien" ? "type-entretien" : "type-depannage"}">${h.type === "entretien" ? "Entretien" : "Dépannage"}</span>
                <span class="hist-date">${fmtDateFR(h.date)}</span>
              </div>
              ${h.compteRendu ? `<p class="hist-desc">${escapeHtml(h.compteRendu)}</p>` : ""}
              ${h.description ? `<p class="hist-desc" style="color:var(--smoke);font-size:12px;">💳 ${escapeHtml(h.description)}</p>` : ""}
              ${photoGridHtml(h.photos, false)}
              <div class="hist-actions">
                <button class="link-btn" data-edit-hist="${h.id}">Modifier</button>
                <button class="link-btn" data-del-hist="${h.id}">Supprimer</button>
              </div>
            </div>`).join("")}
      </div>
    </div>

    <button class="btn-secondary" id="share-client-btn" style="width:100%;margin-bottom:10px;">Partager la fiche</button>

    <div class="sheet-actions" style="margin-bottom:16px;">
      <button class="btn-secondary" id="edit-client-btn">Modifier la fiche</button>
      <button class="btn-danger" id="del-client-btn">Supprimer</button>
    </div>
  `;

  document.getElementById("qa-rdv").onclick = () => openRdvForm({ clientId: c.id });
  document.getElementById("share-client-btn").onclick = () => openClientShare(c, historique);
  document.getElementById("edit-client-btn").onclick = () => openClientForm(c);
  document.getElementById("del-client-btn").onclick = () => confirmDeleteClient(c);

  async function handleClientPhotoFiles(files) {
    const newPhotos = await resizeImageFilesToDataURLs(files);
    if (newPhotos.length === 0) return;
    const fresh = await DB.getClient(c.id);
    if (fresh) {
      fresh.photos = [...(fresh.photos || []), ...newPhotos];
      await DB.saveClient(fresh);
      toast("Photo ajoutée ✓");
      render();
    }
  }
  document.getElementById("client-photo-camera-btn").onclick = () => document.getElementById("client-photo-camera-input").click();
  document.getElementById("client-photo-camera-input").onchange = (e) => handleClientPhotoFiles(e.target.files);
  document.getElementById("client-photo-add-btn").onclick = () => document.getElementById("client-photo-input").click();
  document.getElementById("client-photo-input").onchange = (e) => handleClientPhotoFiles(e.target.files);
  // La suppression se fait uniquement depuis la photo agrandie (voir visionneuse).
  photoDeleters["client-photos-grid"] = async (idx) => {
    const fresh = await DB.getClient(c.id);
    if (fresh) {
      fresh.photos = (fresh.photos || []).filter((_, i) => i !== idx);
      await DB.saveClient(fresh);
      render();
    }
  };

  const retryBtn = document.getElementById("retry-geo-btn");
  if (retryBtn) {
    retryBtn.onclick = async (e) => {
      e.preventDefault();
      toast("Nouvelle tentative de géocodage…");
      const coords = await geocodeAddress(c.adresse);
      const fresh = await DB.getClient(c.id);
      if (fresh) {
        if (coords) { fresh.lat = coords.lat; fresh.lon = coords.lon; fresh.geocodeStatus = "ok"; toast("Adresse localisée ✓"); }
        else { fresh.geocodeStatus = "pending"; toast("Toujours impossible à géocoder"); }
        await DB.saveClient(fresh);
      }
      render();
    };
  }

  root.querySelectorAll("[data-rdv-upcoming]").forEach((el) => {
    el.onclick = () => openRdvDetail(el.dataset.rdvUpcoming);
  });
  root.querySelectorAll("[data-edit-hist]").forEach((el) => {
    el.onclick = async () => {
      const item = historique.find((h) => h.id === el.dataset.editHist);
      openInterventionForm(c, item);
    };
  });
  root.querySelectorAll("[data-del-hist]").forEach((el) => {
    el.onclick = async () => {
      await DB.deleteIntervention(el.dataset.delHist);
      toast("Intervention supprimée");
      render();
    };
  });
}

// ---------- Partage d'une fiche client (SMS / e-mail / partage natif) ----------
function buildClientShareText(c, historique) {
  const lines = [`Fiche client — ${clientFullName(c)}`, ""];
  if (c.adresse) lines.push(`Adresse : ${c.adresse}`);
  if (c.telephone) lines.push(`Téléphone : ${c.telephone}`);
  if (c.telephone2) lines.push(`Téléphone secondaire : ${c.telephone2}`);
  if (c.email) lines.push(`E-mail : ${c.email}`);
  lines.push(`Nouveau client : ${nouveauClientLabel(c)}`);

  if (c.marque || c.modele || c.infosComplementaires) {
    lines.push("", "Installation");
    if (c.marque) lines.push(`Marque : ${c.marque}`);
    if (c.modele) lines.push(`Modèle : ${c.modele}`);
    if (c.infosComplementaires) lines.push(`Infos : ${c.infosComplementaires}`);
  }

  if (c.commentaires) lines.push("", "Commentaires", c.commentaires);

  lines.push("", "Historique des interventions");
  if (!historique || historique.length === 0) {
    lines.push("Aucune intervention enregistrée.");
  } else {
    historique.forEach((h) => {
      const typeLabel = h.type === "entretien" ? "Entretien" : "Dépannage";
      lines.push(`- ${fmtDateFR(h.date)} — ${typeLabel}${h.compteRendu ? " : " + h.compteRendu : (h.description ? " : " + h.description : "")}`);
    });
  }
  return lines.join("\n");
}

function collectClientPhotos(c, historique) {
  const photos = [];
  const safeName = clientFullName(c).replace(/[^\wÀ-ÿ-]+/g, "-");
  (c.photos || []).forEach((src, i) => photos.push({ src, name: `${safeName}-${i + 1}.jpg` }));
  (historique || []).forEach((h) => {
    (h.photos || []).forEach((src, i) => photos.push({ src, name: `${safeName}-${h.date}-${i + 1}.jpg` }));
  });
  return photos;
}

async function dataUrlToFile(dataUrl, filename) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || "image/jpeg" });
}

async function openClientShare(c, historique) {
  const text = buildClientShareText(c, historique);
  const photos = collectClientPhotos(c, historique);
  const canNativeShare = typeof navigator.share === "function";

  openSheet(`
    <h2>Partager la fiche</h2>
    <p class="near-hint" style="margin:0 0 14px;">Coordonnées, installation, commentaires et historique complet${photos.length ? ` (+ ${photos.length} photo${photos.length > 1 ? "s" : ""})` : ""}.</p>
    ${canNativeShare ? `<button class="btn-primary" id="share-native-btn" style="width:100%;margin-bottom:12px;">Partager${photos.length ? " (avec les photos)" : ""}</button>` : ""}
    <div class="sheet-actions" style="margin-top:0;">
      <button class="btn-secondary" id="share-sms-btn">Par SMS</button>
      <button class="btn-secondary" id="share-email-btn">Par e-mail</button>
    </div>
    ${photos.length ? '<p class="near-hint" style="margin-top:12px;">Par SMS ou e-mail classique, seul le texte part — les photos ne peuvent pas être jointes de cette façon (limite du téléphone). Utilise "Partager" ci-dessus pour les inclure.</p>' : ""}
  `);

  const nativeBtn = document.getElementById("share-native-btn");
  if (nativeBtn) {
    nativeBtn.onclick = async () => {
      try {
        const shareData = { title: `Fiche client — ${clientFullName(c)}`, text };
        if (photos.length) {
          const files = await Promise.all(photos.map((p) => dataUrlToFile(p.src, p.name)));
          if (navigator.canShare && navigator.canShare({ files })) shareData.files = files;
        }
        await navigator.share(shareData);
        closeSheet();
      } catch (e) {
        if (e.name !== "AbortError") toast("Partage impossible : " + e.message);
      }
    };
  }
  document.getElementById("share-sms-btn").onclick = () => {
    window.location.href = `sms:?body=${encodeURIComponent(text)}`;
    closeSheet();
  };
  document.getElementById("share-email-btn").onclick = () => {
    window.location.href = `mailto:?subject=${encodeURIComponent("Fiche client — " + clientFullName(c))}&body=${encodeURIComponent(text)}`;
    closeSheet();
  };
}

// ---------- Comparatif des marques installées ----------
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}
function normalizeBrand(s) {
  return normalizeForMatch(s).replace(/[^a-z0-9]/g, "");
}

// Regroupe les marques dont l'orthographe se ressemble (ex : "Extraflamme" / "Extraflame" /
// "EXTRA FLAMME") sous une seule entrée, sans liste de marques prédéfinie à maintenir.
// Regroupe aussi explicitement quelques marques sœurs connues (même groupe industriel).
const BRAND_GROUP_ALIASES = {
  nordica: "nordicaextraflame",
  extraflame: "nordicaextraflame",
  devillepegase: "deville",
};
const BRAND_GROUP_LABELS = {
  nordicaextraflame: "NORDICA / EXTRAFLAME",
  deville: "DEVILLE",
};

async function computeBrandStats() {
  const clients = await DB.listClients();
  const counts = new Map();
  clients.forEach((c) => {
    const raw = (c.marque || "").trim();
    if (!raw) return;
    let norm = normalizeBrand(raw);
    if (!norm) return;
    if (BRAND_GROUP_ALIASES[norm]) norm = BRAND_GROUP_ALIASES[norm];
    if (!counts.has(norm)) counts.set(norm, { count: 0, labels: new Map() });
    const entry = counts.get(norm);
    entry.count++;
    entry.labels.set(raw, (entry.labels.get(raw) || 0) + 1);
  });

  const entries = Array.from(counts.entries()).sort((a, b) => b[1].count - a[1].count);
  const clusters = [];
  entries.forEach(([norm, data]) => {
    let target = null;
    for (const cl of clusters) {
      const threshold = Math.max(1, Math.floor(Math.max(cl.key.length, norm.length) * 0.25));
      if (levenshtein(cl.key, norm) <= threshold) { target = cl; break; }
    }
    if (target) {
      target.count += data.count;
      data.labels.forEach((c, label) => target.labels.set(label, (target.labels.get(label) || 0) + c));
    } else {
      clusters.push({ key: norm, count: data.count, labels: new Map(data.labels) });
    }
  });

  const results = clusters.map((cl) => {
    const rawLabels = Array.from(cl.labels.keys());
    if (BRAND_GROUP_LABELS[cl.key]) return { label: BRAND_GROUP_LABELS[cl.key], count: cl.count, rawLabels };
    let bestLabel = "", bestCount = -1;
    cl.labels.forEach((c, label) => { if (c > bestCount) { bestCount = c; bestLabel = label; } });
    return { label: bestLabel.toUpperCase(), count: cl.count, rawLabels };
  }).sort((a, b) => b.count - a.count);

  const total = results.reduce((s, r) => s + r.count, 0);
  return { results, total };
}

async function openBrandClientsList(label, rawLabels) {
  const clients = await DB.listClients();
  const set = new Set(rawLabels);
  const matches = clients
    .filter((c) => set.has((c.marque || "").trim()))
    .sort((a, b) => clientFullName(a).localeCompare(clientFullName(b)));

  openSheet(`
    <h2>${escapeHtml(label)}</h2>
    <p class="near-hint" style="margin:-6px 0 14px;">${matches.length} client${matches.length > 1 ? "s" : ""}</p>
    ${matches.length === 0 ? '<p class="near-hint">Aucun client trouvé.</p>' : matches.map((c) => `
      <button type="button" class="client-picker-item" data-cid="${c.id}">
        <span class="cpi-name">${clientBadge(c)}${escapeHtml(clientFullName(c))}</span>
        ${c.adresse ? `<span class="cpi-detail">📍 ${escapeHtml(c.adresse)}</span>` : ""}
      </button>
    `).join("")}
  `);
  sheetContent.querySelectorAll("[data-cid]").forEach((el) => {
    el.onclick = () => { closeSheet(); navigate("fiche", el.dataset.cid); };
  });
}

async function renderBrandStats() {
  const el = document.getElementById("brand-stats");
  if (!el) return;
  const { results, total } = await computeBrandStats();
  if (total === 0) {
    el.innerHTML = '<p class="near-hint">Aucune marque renseignée pour l\'instant sur les fiches clients.</p>';
    return;
  }
  el.innerHTML = results.map((r, i) => {
    const pct = ((r.count / total) * 100).toFixed(1);
    return `
      <button type="button" class="brand-stat-row" data-idx="${i}" style="display:block;width:100%;text-align:left;background:none;border:none;padding:0;margin-bottom:11px;cursor:pointer;">
        <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px;color:var(--ink);">
          <span>${escapeHtml(r.label)}</span>
          <span style="color:var(--smoke);font-family:var(--font-mono);">${r.count} · ${pct}%</span>
        </div>
        <div style="background:var(--surface-2);border-radius:6px;height:10px;overflow:hidden;">
          <div style="background:var(--ember);height:100%;width:${pct}%;"></div>
        </div>
      </button>
    `;
  }).join("");
  el.querySelectorAll(".brand-stat-row").forEach((btn) => {
    const r = results[parseInt(btn.dataset.idx, 10)];
    btn.onclick = () => openBrandClientsList(r.label, r.rawLabels);
  });
}

// ---------- Réglages ----------
async function renderReglages() {
  root.innerHTML = `
    <h2 class="view-heading">Réglages</h2>
    <button class="home-btn" data-nav="reglages-general">
      <span class="hb-icon"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3h-4l-.3 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1L11 21h4l.3-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4-2-1.6zM13 15.5A3.5 3.5 0 1 1 13 8.5a3.5 3.5 0 0 1 0 7z"/></svg></span>
      <span class="hb-text">
        <span class="hb-title">Général</span>
        <span class="hb-sub">Apparence, domicile, sauvegarde, e-mail...</span>
      </span>
      <svg class="hb-chev" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <button class="home-btn" data-nav="reglages-articles">
      <span class="hb-icon"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M6 2h9l5 5v15H6V2zm8 1.5V8h4.5L14 3.5zM8 12h8v2H8v-2zm0 4h8v2H8v-2z"/></svg></span>
      <span class="hb-text">
        <span class="hb-title">Articles et consommables</span>
        <span class="hb-sub">Liste des pièces et leur prix HT</span>
      </span>
      <svg class="hb-chev" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <button class="home-btn" data-nav="reglages-marques">
      <span class="hb-icon"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg></span>
      <span class="hb-text">
        <span class="hb-title">Marques installées</span>
        <span class="hb-sub">Comparatif des marques posées chez les clients</span>
      </span>
      <svg class="hb-chev" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
  `;
  root.querySelector('[data-nav="reglages-general"]').onclick = () => navigate("reglages-general");
  root.querySelector('[data-nav="reglages-articles"]').onclick = () => navigate("reglages-articles");
  root.querySelector('[data-nav="reglages-marques"]').onclick = () => navigate("reglages-marques");
}

async function renderReglagesGeneral() {
  const clientsSansGeo = (await DB.listClients()).filter((c) => c.adresse && c.lat == null).length;
  const recapEmail = await DB.getParam("recapEmail", "");
  const currentTheme = await DB.getParam("theme", "light");
  const domicileAdresseVal = await getDomicileAdresse();
  const devisTelVal = await DB.getParam("devisTelephone", "");

  root.innerHTML = `
    <h2 class="view-heading">Général</h2>

    <div class="info-block">
      <h3>Apparence</h3>
      <div class="pill-choice" id="f-theme">
        <button type="button" data-val="light" class="${currentTheme === "light" ? "active period-active" : ""}">☀️ Clair</button>
        <button type="button" data-val="dark" class="${currentTheme === "dark" ? "active period-active" : ""}">🌙 Sombre</button>
      </div>
    </div>

    <div class="info-block">
      <h3>À propos</h3>
      <div class="info-row"><span class="k">Version de l'application</span><span class="v">${APP_VERSION}</span></div>
      <button class="btn-secondary" id="force-update-btn" style="width:100%;margin-top:10px;">Forcer la mise à jour</button>
      <p class="near-hint" style="margin:6px 0 0;">Recharge la dernière version depuis Internet. Les clients et rendez-vous ne sont pas touchés.</p>
    </div>

    <div class="info-block">
      <h3>Géocodage</h3>
      <p style="font-size:13.5px;color:var(--smoke);margin:0 0 12px;">
        ${clientsSansGeo > 0 ? `${clientsSansGeo} adresse(s) client en attente de géocodage.` : "Toutes les adresses connues sont géocodées."}
      </p>
      <button class="btn-secondary" id="geocode-all-btn" style="width:100%;" ${clientsSansGeo === 0 ? "disabled" : ""}>Géocoder les adresses en attente</button>
    </div>

    <div class="info-block">
      <h3>Récapitulatif RDV honorés</h3>
      <div class="form-row" style="margin-bottom:8px;">
        <label for="recap-email-input">Adresse e-mail du destinataire</label>
        <input type="email" id="recap-email-input" value="${escapeHtml(recapEmail)}" placeholder="exemple@email.com" />
      </div>
      <button class="btn-primary" id="save-recap-email" style="width:100%;">Enregistrer</button>
    </div>

    <div class="info-block">
      <h3>Adresse du domicile</h3>
      <p style="font-size:12.5px;color:var(--smoke);margin:0 0 10px;">Utilisée comme point de départ/retour pour le calcul des trajets optimisés.</p>
      <div class="form-row" style="margin-bottom:8px;">
        <label for="domicile-input">Adresse</label>
        <input type="text" id="domicile-input" value="${escapeHtml(domicileAdresseVal)}" placeholder="Ex : 12 rue des Fleurs, 68000 Colmar" />
      </div>
      <button class="btn-primary" id="save-domicile" style="width:100%;">Enregistrer</button>
    </div>

    <div class="info-block">
      <h3>Demande de devis</h3>
      <p style="font-size:12.5px;color:var(--smoke);margin:0 0 10px;">Numéro de téléphone destinataire des SMS envoyés depuis "Demande de devis".</p>
      <div class="form-row" style="margin-bottom:8px;">
        <label for="devis-tel-input">Téléphone</label>
        <input type="tel" id="devis-tel-input" value="${escapeHtml(devisTelVal)}" placeholder="Ex : 0612345678" />
      </div>
      <button class="btn-primary" id="save-devis-tel" style="width:100%;">Enregistrer</button>
    </div>

    <div class="info-block">
      <h3>Sauvegarde (Google Drive)</h3>
      <div id="drive-status"></div>
    </div>

    <div class="info-block">
      <h3>Ajouter un fichier à Drive</h3>
      <input type="file" accept="application/json" id="local-import-file" hidden />
      <button class="btn-secondary" id="local-import-btn" style="width:100%;">Choisir un fichier</button>
    </div>

    <div class="info-block">
      <h3>Google Agenda (lecture seule)</h3>
      <div id="calendar-status"></div>
    </div>
  `;

  document.getElementById("save-domicile").onclick = async () => {
    const val = document.getElementById("domicile-input").value.trim();
    await DB.setParam("domicileAdresse", val);
    await DB.setParam("domicileCoords", null); // force un re-géocodage avec la nouvelle adresse
    toast("Adresse du domicile enregistrée");
  };

  document.getElementById("save-devis-tel").onclick = async () => {
    await DB.setParam("devisTelephone", document.getElementById("devis-tel-input").value.trim());
    toast("Numéro enregistré");
  };

  document.querySelectorAll("#f-theme button").forEach((b) => {
    b.onclick = async () => {
      document.querySelectorAll("#f-theme button").forEach((x) => x.classList.remove("active", "period-active"));
      b.classList.add("active", "period-active");
      await DB.setParam("theme", b.dataset.val);
      applyTheme(b.dataset.val);
    };
  });

  document.getElementById("save-recap-email").onclick = async () => {
    await DB.setParam("recapEmail", document.getElementById("recap-email-input").value.trim());
    toast("Adresse enregistrée");
  };

  document.getElementById("geocode-all-btn").onclick = async () => {
    const clients = (await DB.listClients()).filter((c) => c.adresse && c.lat == null);
    let done = 0;
    toast(`Géocodage en cours… (0/${clients.length})`);
    for (const c of clients) {
      const coords = await geocodeAddress(c.adresse);
      const fresh = await DB.getClient(c.id);
      if (fresh) {
        if (coords) { fresh.lat = coords.lat; fresh.lon = coords.lon; fresh.geocodeStatus = "ok"; }
        else { fresh.geocodeStatus = "pending"; }
        await DB.saveClient(fresh);
      }
      done++;
      toast(`Géocodage en cours… (${done}/${clients.length})`);
    }
    toast("Géocodage terminé ✓");
    if (state.view === "reglages-general") render();
  };

  await renderDriveStatus();
  await renderCalendarStatus();

  const localImportInput = document.getElementById("local-import-file");
  document.getElementById("local-import-btn").onclick = () => localImportInput.click();
  localImportInput.onchange = async () => {
    const file = localImportInput.files[0];
    if (!file) return;
    localImportInput.value = ""; // permet de resélectionner le même fichier plus tard si besoin

    const connected = await isDriveConnected();
    if (!connected) {
      toast("Connecte d'abord Google Drive ci-dessus");
      return;
    }
    try {
      const text = await file.text();
      JSON.parse(text); // vérifie que c'est bien un JSON valide avant l'envoi
      toast("Envoi vers Drive…");
      await driveUploadBackup(text);
      toast("Envoyé sur Drive ✓ — choisis-le pour l'importer");
      openBackupPicker();
    } catch (e) {
      toast("Échec : " + e.message);
    }
  };
  const fu = document.getElementById("force-update-btn");
  if (fu) fu.onclick = forceAppUpdate;
}

// ---------- Réglages : Articles et consommables ----------
async function renderReglagesArticles() {
  const articles = await DB.getParam("articlesConsommables", []);
  root.innerHTML = `
    <h2 class="view-heading">Articles et consommables</h2>
    <p style="font-size:12.5px;color:var(--smoke);margin:-8px 0 14px;">Tous les prix sont HORS TAXES. Cette liste sert à choisir rapidement des consommables au moment de "RDV honoré".</p>
    <div id="articles-list"></div>
    <button class="btn-primary" id="add-article-btn" style="width:100%;margin-top:6px;">+ Ajouter un article</button>
  `;

  function renderList() {
    const el = document.getElementById("articles-list");
    if (articles.length === 0) {
      el.innerHTML = `<div class="empty-state"><span class="emoji">📦</span>Aucun article pour l'instant.</div>`;
      return;
    }
    el.innerHTML = articles.map((a, i) => `
      <div class="info-block" data-idx="${i}" style="margin-bottom:8px;">
        <div class="form-row-2">
          <div class="form-row" style="margin-bottom:8px;"><label>Nom</label><input type="text" class="art-nom" value="${escapeAttr(a.nom)}" /></div>
          <div class="form-row" style="margin-bottom:8px;"><label>Prix (€ HT)</label><input type="text" inputmode="decimal" class="art-prix" value="${escapeAttr(String(a.prixHT))}" /></div>
        </div>
        <button type="button" class="link-btn art-remove" style="color:var(--danger);">Supprimer</button>
      </div>
    `).join("");
    el.querySelectorAll("[data-idx]").forEach((row) => {
      const idx = parseInt(row.dataset.idx, 10);
      row.querySelector(".art-nom").onchange = async (e) => {
        articles[idx].nom = e.target.value.trim();
        await DB.setParam("articlesConsommables", articles);
      };
      row.querySelector(".art-prix").onchange = async (e) => {
        articles[idx].prixHT = e.target.value.trim();
        await DB.setParam("articlesConsommables", articles);
      };
      row.querySelector(".art-remove").onclick = async () => {
        articles.splice(idx, 1);
        await DB.setParam("articlesConsommables", articles);
        renderList();
      };
    });
  }
  renderList();

  document.getElementById("add-article-btn").onclick = async () => {
    articles.push({ id: uid(), nom: "", prixHT: "0" });
    await DB.setParam("articlesConsommables", articles);
    renderList();
  };
}

// ---------- Réglages : Marques installées ----------
async function renderReglagesMarques() {
  root.innerHTML = `
    <h2 class="view-heading">Marques installées</h2>
    <p style="font-size:12.5px;color:var(--smoke);margin:-8px 0 14px;">Part de chaque marque parmi les fiches clients. Les orthographes proches (ex : "Extraflamme"/"Extraflame") sont regroupées automatiquement. Touche une marque pour voir les clients concernés.</p>
    <div id="brand-stats"></div>
  `;
  await renderBrandStats();
}

async function buildBackupPayload() {
  return {
    clients: await DB.listClients(),
    rendezvous: await DB.listRendezvous(),
    interventions: (await Promise.all((await DB.listClients()).map((c) => DB.listInterventionsForClient(c.id)))).flat(),
    commandes: await loadCommandes(),
    exportedAt: new Date().toISOString(),
  };
}

// ---------- Sauvegarde cloud (Google Drive) ----------
const CLOUD_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

async function runCloudBackup() {
  const data = await buildBackupPayload();
  try {
    await driveUploadBackup(JSON.stringify(data, null, 2));
    await DB.setParam("lastCloudBackupAt", new Date().toISOString());
    await DB.setParam("lastCloudError", null);
    driveCleanupOldBackups().catch(() => {}); // best-effort, ne doit jamais faire échouer la sauvegarde
    return { ok: true };
  } catch (e) {
    const msg = /interaction_required|access_denied|invalid_grant/.test(e.message)
      ? "Reconnexion nécessaire (accès expiré ou révoqué)"
      : (!navigator.onLine ? "Pas de connexion Internet" : e.message);
    await DB.setParam("lastCloudError", { message: msg, at: new Date().toISOString() });
    return { ok: false, error: msg };
  }
}

async function runCloudImport(fileId) {
  try {
    const text = await driveDownloadBackupById(fileId);
    const data = JSON.parse(text);
    for (const c of data.clients || []) await DB.saveClient(c);
    for (const r of data.rendezvous || []) await DB.saveRendezvous(r);
    for (const i of data.interventions || []) await DB.saveIntervention(i);
    if (data.commandes) {
      const cur = await loadCommandes();
      const ids = new Set(cur.map((c) => c.id));
      await saveCommandes([...cur, ...data.commandes.filter((c) => !ids.has(c.id))]);
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function fmtDriveBackupLabel(f) {
  // Le nom du fichier contient déjà la date/heure (ex: ...-2026-08-22_18h42.json) —
  // on s'en sert directement plutôt que de refaire confiance à createdTime (fuseau Drive).
  const m = f.name.match(/(\d{4})-(\d{2})-(\d{2})_(\d{2})h(\d{2})/);
  if (m) {
    const [, y, mo, d, h, mi] = m;
    return `${d} ${MOIS_COURT[parseInt(mo, 10) - 1]} ${y} à ${h}h${mi}`;
  }
  return f.createdTime ? fmtDateTimeFR(f.createdTime) : f.name;
}

// L'indicateur "connecté" peut, dans de rares cas, ne pas survivre à une fermeture
// complète de l'appli (particularité connue des PWA Android autour des écrans de
// connexion Google, qui basculent brièvement l'appli en arrière-plan). On se base
// donc aussi sur une preuve indirecte — une synchronisation déjà réussie — pour ne
// pas perdre le statut "connecté" même si l'indicateur lui-même a été perdu.
async function isDriveConnected() {
  const flag = await DB.getParam("driveConnected", false);
  if (flag) return true;
  const last = await DB.getParam("lastCloudBackupAt", null);
  return !!last;
}
async function isCalendarConnected() {
  const flag = await DB.getParam("calendarConnected", false);
  if (flag) return true;
  const last = await DB.getParam("lastCalendarSyncAt", null);
  return !!last;
}

async function maybeAutoCloudBackup() {
  const connected = await isDriveConnected();
  if (!connected) return;
  await DB.setParam("driveConnected", true); // auto-réparation si l'indicateur avait été perdu
  const last = await DB.getParam("lastCloudBackupAt", null);
  if (last && Date.now() - new Date(last).getTime() < CLOUD_BACKUP_INTERVAL_MS) return;
  await runCloudBackup();
  if (state.view === "reglages-general") renderDriveStatus();
}

// ---------- Google Agenda (lecture seule) ----------
const CALENDAR_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const CALENDAR_SYNC_HORIZON_DAYS = 90;

async function runCalendarSync() {
  try {
    const now = new Date();
    const future = addDays(now, CALENDAR_SYNC_HORIZON_DAYS);
    const events = await calendarFetchEvents(now.toISOString(), future.toISOString());
    // Seuls les événements marqués "RDV"/"rdv" par ton père sont repris — le reste de
    // son agenda personnel (médecin, famille, etc.) n'est pas importé dans l'appli.
    const rdvEvents = events.filter((e) => /rdv/i.test(`${e.title} ${e.description || ""}`));
    const byDate = {};
    rdvEvents.forEach((e) => { (byDate[e.date] ||= []).push({ time: e.time, title: e.title }); });
    await DB.setParam("calendarEventsCache", byDate);
    await DB.setParam("lastCalendarSyncAt", new Date().toISOString());
    await DB.setParam("lastCalendarError", null);
    return { ok: true };
  } catch (e) {
    const msg = /interaction_required|access_denied|invalid_grant/.test(e.message)
      ? "Reconnexion nécessaire (accès expiré ou révoqué)"
      : (!navigator.onLine ? "Pas de connexion Internet" : e.message);
    await DB.setParam("lastCalendarError", { message: msg, at: new Date().toISOString() });
    return { ok: false, error: msg };
  }
}

async function maybeAutoCalendarSync() {
  const connected = await isCalendarConnected();
  if (!connected) return;
  await DB.setParam("calendarConnected", true); // auto-réparation si l'indicateur avait été perdu
  const last = await DB.getParam("lastCalendarSyncAt", null);
  if (last && Date.now() - new Date(last).getTime() < CALENDAR_SYNC_INTERVAL_MS) return;
  await runCalendarSync();
  if (state.view === "reglages-general") renderCalendarStatus();
}

async function getCalendarEventsForDate(dateISO) {
  const cache = await DB.getParam("calendarEventsCache", {});
  return cache[dateISO] || [];
}

async function renderCalendarStatus() {
  const el = document.getElementById("calendar-status");
  if (!el) return;
  const connected = await isCalendarConnected();
  const lastSync = await DB.getParam("lastCalendarSyncAt", null);
  const lastError = await DB.getParam("lastCalendarError", null);

  if (connected) await DB.setParam("calendarConnected", true); // auto-réparation

  if (!connected) {
    el.innerHTML = `
      <p style="font-size:13.5px;color:var(--smoke);margin:0 0 12px;">Affiche dans l'appli, en lecture seule, les événements de ton Google Agenda dont le titre ou la description contient "RDV" — pour éviter les doubles réservations sans reprendre tout ton agenda personnel.</p>
      <button class="btn-primary" id="cal-connect-btn" style="width:100%;">Connecter Google Agenda</button>
    `;
    document.getElementById("cal-connect-btn").onclick = async () => {
      try {
        toast("Connexion à Google…");
        await calendarConnect();
        await DB.setParam("calendarConnected", true);
        toast("Connecté ✓ — synchronisation en cours…");
        const r = await runCalendarSync();
        toast(r.ok ? "Synchronisation réussie ✓" : "Échec : " + r.error);
        renderCalendarStatus();
      } catch (e) {
        toast("Connexion impossible : " + e.message);
      }
    };
    return;
  }

  el.innerHTML = `
    <p class="geo-status geo-ok" style="margin:0 0 4px;">✓ Connecté à Google Agenda</p>
    <div class="info-row"><span class="k">Dernière synchronisation</span><span class="v">${lastSync ? fmtDateTimeFR(lastSync) : "Jamais"}</span></div>
    ${lastError ? `<p class="geo-status geo-pending" style="margin:6px 0 0;">⚠️ Dernier échec : ${escapeHtml(lastError.message)} (${fmtDateTimeFR(lastError.at)})</p>` : ""}
    <div class="sheet-actions" style="margin-top:10px;">
      <button class="btn-secondary" id="cal-sync-btn">Synchroniser maintenant</button>
    </div>
    <button class="btn-secondary" id="cal-import-btn" style="width:100%;margin-top:10px;">Importer les clients depuis l'historique (2024–2027)</button>
    <button class="btn-danger" id="cal-disconnect-btn" style="width:100%;margin-top:10px;">Déconnecter</button>
  `;
  document.getElementById("cal-sync-btn").onclick = async () => {
    toast("Synchronisation en cours…");
    const r = await runCalendarSync();
    toast(r.ok ? "Synchronisation réussie ✓" : "Échec : " + r.error);
    renderCalendarStatus();
  };
  document.getElementById("cal-import-btn").onclick = () => navigate("import");
  document.getElementById("cal-disconnect-btn").onclick = async () => {
    calendarDisconnect();
    await DB.setParam("calendarConnected", false);
    toast("Déconnecté de Google Agenda");
    renderCalendarStatus();
  };
}

// ---------- Import de clients depuis l'historique Google Agenda ----------
const IMPORT_RANGE_START = "2024-01-01T00:00:00Z";
const IMPORT_RANGE_END = "2028-01-01T00:00:00Z"; // couvre 2024 à 2027 inclus

// Mots-clés d'événements personnels/non-clients à exclure de l'import (rendez-vous
// médicaux, loisirs, administratif...). Comparaison insensible aux accents et à la casse.
const IMPORT_EXCLUDED_KEYWORDS = [
  "anniversaire", "cardiologue", "docteur", "coiffeur", "coiffeuse", "comptabilite",
  "comportementaliste", "vacance", "examen", "sport", "revision",
  "reunion", "rdv", "petel", "kine",
];

function normalizeForMatch(str) {
  return (str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function isExcludedCalendarEvent(text) {
  const norm = normalizeForMatch(text);
  return IMPORT_EXCLUDED_KEYWORDS.some((kw) => norm.includes(kw));
}

function extractCandidateFromEvent(ev) {
  const title = (ev.summary || "").trim();
  const desc = (ev.description || "").trim();
  const full = `${title}\n${desc}`;
  if (!title) return null;
  if (isExcludedCalendarEvent(full)) return null;

  const phoneMatch = full.match(/0[1-9](?:[\s.-]?\d{2}){4}/);
  const emailMatch = full.match(/[\w.+-]+@[\w-]+\.[a-zA-Z]{2,}/);
  const postalMatch = full.match(/\b\d{5}\b/);
  let adresse = "";
  if (postalMatch) {
    const idx = postalMatch.index;
    const start = Math.max(0, idx - 60);
    const end = Math.min(full.length, idx + 30);
    adresse = full.slice(start, end).replace(/\s+/g, " ").trim();
  }

  const startDate = (ev.start && (ev.start.date || (ev.start.dateTime || "").slice(0, 10))) || "";

  return {
    nom: title,
    telephone: phoneMatch ? phoneMatch[0].trim() : "",
    email: emailMatch ? emailMatch[0].trim() : "",
    adresse,
    date: startDate,
  };
}

async function runCalendarImportScan(onProgress) {
  const rawEvents = await calendarFetchEventsRaw(IMPORT_RANGE_START, IMPORT_RANGE_END, onProgress);
  const candidatesMap = new Map();

  for (const ev of rawEvents) {
    const c = extractCandidateFromEvent(ev);
    if (!c) continue;
    const key = c.telephone ? c.telephone.replace(/\D/g, "") : c.nom.toLowerCase();
    if (!candidatesMap.has(key)) {
      candidatesMap.set(key, { ...c, key, occurrences: c.date ? [c.date] : [] });
    } else {
      const existing = candidatesMap.get(key);
      if (c.date) existing.occurrences.push(c.date);
      if (!existing.telephone && c.telephone) existing.telephone = c.telephone;
      if (!existing.email && c.email) existing.email = c.email;
      if (!existing.adresse && c.adresse) existing.adresse = c.adresse;
    }
  }

  const excludedKeys = new Set((await DB.getParam("importExcludedKeys", [])) || []);

  const candidates = Array.from(candidatesMap.values())
    .filter((c) => !excludedKeys.has(c.key))
    .map((c, i) => ({
      id: "cand_" + i + "_" + Math.random().toString(36).slice(2, 8),
      key: c.key,
      nom: c.nom,
      telephone: c.telephone,
      email: c.email,
      adresse: c.adresse,
      occurrences: c.occurrences.sort(),
    }));

  await DB.setParam("importCandidates", candidates);
  await DB.setParam("importScanAt", new Date().toISOString());
  return candidates;
}

async function excludeImportCandidatePermanently(key) {
  if (!key) return;
  const current = (await DB.getParam("importExcludedKeys", [])) || [];
  if (!current.includes(key)) {
    current.push(key);
    await DB.setParam("importExcludedKeys", current);
  }
}

function findLikelyDuplicateClient(candidate, clients) {
  const candPhone = (candidate.telephone || "").replace(/\D/g, "");
  for (const c of clients) {
    const cPhone = (c.telephone || "").replace(/\D/g, "");
    if (candPhone && cPhone && candPhone === cPhone) return c;
    if (clientFullName(c).trim().toLowerCase() === candidate.nom.trim().toLowerCase()) return c;
  }
  return null;
}

async function renderImport() {
  const candidates = await DB.getParam("importCandidates", null);
  const scanAt = await DB.getParam("importScanAt", null);

  if (!candidates) {
    root.innerHTML = `
      <h2 class="view-heading">Import depuis Google Agenda</h2>
      <div class="info-block">
        <p style="font-size:13.5px;color:var(--ink-dim);margin:0 0 14px;">Récupère tous les événements de 2024 à 2027 depuis le Google Agenda déjà connecté, et propose de créer une fiche client pour chaque personne détectée — après vérification, rien n'est créé automatiquement.</p>
        <button class="btn-primary" id="scan-btn" style="width:100%;">Analyser 2024–2027</button>
      </div>
    `;
    document.getElementById("scan-btn").onclick = async () => {
      toast("Récupération des événements…");
      try {
        const found = await runCalendarImportScan((n) => toast(`Récupération en cours… (${n} événements)`));
        toast(`Analyse terminée — ${found.length} personnes détectées`);
        render();
      } catch (e) {
        toast("Échec : " + e.message);
      }
    };
    return;
  }

  const clients = await DB.listClients();
  let html = `
    <h2 class="view-heading">Import depuis Google Agenda</h2>
    <p style="font-size:12.5px;color:var(--smoke);margin:-10px 0 14px;">Analyse du ${scanAt ? fmtDateTimeFR(scanAt) : ""} — ${candidates.length} personne(s) détectée(s). Vérifie et corrige avant de créer les fiches. Tu peux traiter les fiches une par une, ou en cocher plusieurs pour les créer d'un coup.</p>
    <div class="sheet-actions" style="margin-bottom:14px;">
      <button class="btn-secondary" id="rescan-btn">Relancer l'analyse</button>
    </div>
    <div class="sheet-actions" style="margin-bottom:14px;">
      <button class="btn-secondary" id="select-all-btn">Tout cocher</button>
      <button class="btn-secondary" id="deselect-all-btn">Tout décocher</button>
    </div>
    <div id="import-list"></div>
    <button class="btn-primary" id="create-selected-btn" style="width:100%;margin:14px 0 30px;">Créer les fiches cochées</button>
  `;
  root.innerHTML = html;

  const listEl = document.getElementById("import-list");
  listEl.innerHTML = candidates.map((c) => {
    const dup = findLikelyDuplicateClient(c, clients);
    const period = c.occurrences.length ? `${fmtDateFR(c.occurrences[0])} → ${fmtDateFR(c.occurrences[c.occurrences.length - 1])}` : "";
    return `
      <div class="info-block" data-cand-id="${c.id}" data-cand-key="${escapeAttr(c.key)}" style="margin-top:8px;">
        ${dup ? `<p class="geo-status geo-pending" style="margin:0 0 8px;">⚠️ Client existant probable : ${escapeHtml(clientFullName(dup))}</p>` : ""}
        <div class="form-row-2">
          <div class="form-row" style="margin-bottom:8px;"><label>Nom</label><input type="text" class="cand-nom" value="${escapeAttr(c.nom)}" /></div>
          <div class="form-row" style="margin-bottom:8px;"><label>Téléphone</label><input type="text" class="cand-tel" value="${escapeAttr(c.telephone)}" /></div>
        </div>
        <div class="form-row" style="margin-bottom:8px;"><label>Adresse</label><input type="text" class="cand-adresse" value="${escapeAttr(c.adresse)}" /></div>
        <p class="near-hint" style="margin:0 0 8px;">Vu ${c.occurrences.length} fois${period ? " · " + period : ""}</p>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;">
            <input type="checkbox" class="cand-select" ${dup ? "" : "checked"} />
            Sélectionner
          </label>
          <div style="display:flex;gap:14px;align-items:center;">
            <button type="button" class="link-btn cand-dismiss">Ignorer</button>
            <button type="button" class="link-btn cand-delete" style="color:var(--danger);">Supprimer</button>
            <button type="button" class="btn-secondary cand-create-one" style="padding:8px 14px;">Créer cette fiche</button>
          </div>
        </div>
      </div>
    `;
  }).join("");

  async function createFromRow(row) {
    const nom = row.querySelector(".cand-nom").value.trim();
    if (!nom) { toast("Le nom est requis"); return false; }
    const client = {
      nom,
      prenom: "",
      telephone: row.querySelector(".cand-tel").value.trim(),
      adresse: row.querySelector(".cand-adresse").value.trim(),
      nouveauClient: "non",
      source: "import",
    };
    const saved = await DB.saveClient(client);
    if (client.adresse) {
      geocodeAddress(client.adresse).then(async (coords) => {
        if (!coords) return;
        const fresh = await DB.getClient(saved.id);
        if (fresh) { fresh.lat = coords.lat; fresh.lon = coords.lon; fresh.geocodeStatus = "ok"; await DB.saveClient(fresh); }
      });
    }
    // Une fois créée, cette personne ne doit plus jamais réapparaître dans une future analyse.
    await excludeImportCandidatePermanently(row.dataset.candKey);
    return true;
  }

  async function removeCandidateFromStorage(candId) {
    const current = (await DB.getParam("importCandidates", [])) || [];
    await DB.setParam("importCandidates", current.filter((x) => x.id !== candId));
  }

  listEl.querySelectorAll("[data-cand-id]").forEach((row) => {
    const candId = row.dataset.candId;
    const candKey = row.dataset.candKey;
    row.querySelector(".cand-dismiss").onclick = async () => {
      await removeCandidateFromStorage(candId);
      row.remove();
    };
    row.querySelector(".cand-delete").onclick = async () => {
      await removeCandidateFromStorage(candId);
      await excludeImportCandidatePermanently(candKey);
      toast("Ne réapparaîtra plus lors des prochaines analyses");
      row.remove();
    };
    row.querySelector(".cand-create-one").onclick = async () => {
      const ok = await createFromRow(row);
      if (!ok) return;
      await removeCandidateFromStorage(candId);
      toast("Fiche créée ✓");
      row.remove();
    };
  });

  document.getElementById("select-all-btn").onclick = () => {
    listEl.querySelectorAll(".cand-select").forEach((cb) => { cb.checked = true; });
  };
  document.getElementById("deselect-all-btn").onclick = () => {
    listEl.querySelectorAll(".cand-select").forEach((cb) => { cb.checked = false; });
  };

  document.getElementById("rescan-btn").onclick = async () => {
    toast("Nouvelle analyse en cours…");
    try {
      const found = await runCalendarImportScan((n) => toast(`Récupération en cours… (${n} événements)`));
      toast(`Analyse terminée — ${found.length} personnes détectées`);
      render();
    } catch (e) {
      toast("Échec : " + e.message);
    }
  };

  document.getElementById("create-selected-btn").onclick = async () => {
    const rows = Array.from(listEl.querySelectorAll("[data-cand-id]"));
    let created = 0;
    for (const row of rows) {
      const checkbox = row.querySelector(".cand-select");
      if (!checkbox.checked) continue;
      const ok = await createFromRow(row);
      if (ok) { created++; await removeCandidateFromStorage(row.dataset.candId); }
    }
    toast(`${created} fiche(s) créée(s) ✓`);
    navigate("clients");
  };
}

async function renderDriveStatus() {
  const el = document.getElementById("drive-status");
  if (!el) return;
  const connected = await isDriveConnected();
  const lastBackup = await DB.getParam("lastCloudBackupAt", null);
  const lastError = await DB.getParam("lastCloudError", null);

  if (connected) await DB.setParam("driveConnected", true); // auto-réparation

  if (!connected) {
    el.innerHTML = `
      <p style="font-size:13.5px;color:var(--smoke);margin:0 0 12px;">Connecte un compte Google Drive dédié pour que tes données soient sauvegardées automatiquement chaque jour, à l'abri d'une casse ou d'un vol du téléphone.</p>
      <button class="btn-primary" id="drive-connect-btn" style="width:100%;">Connecter Google Drive</button>
    `;
    document.getElementById("drive-connect-btn").onclick = async () => {
      try {
        toast("Connexion à Google…");
        await driveConnect();
        await DB.setParam("driveConnected", true);
        toast("Connecté ✓ — première sauvegarde en cours…");
        const r = await runCloudBackup();
        toast(r.ok ? "Sauvegarde Drive réussie ✓" : "Échec de la sauvegarde : " + r.error);
        renderDriveStatus();
      } catch (e) {
        toast("Connexion impossible : " + e.message);
      }
    };
    return;
  }

  el.innerHTML = `
    <p class="geo-status geo-ok" style="margin:0 0 4px;">✓ Connecté à Google Drive</p>
    <div class="info-row"><span class="k">Dernière sauvegarde</span><span class="v">${lastBackup ? fmtDateTimeFR(lastBackup) : "Jamais"}</span></div>
    ${lastError ? `<p class="geo-status geo-pending" style="margin:6px 0 0;">⚠️ Dernier échec : ${escapeHtml(lastError.message)} (${fmtDateTimeFR(lastError.at)})</p>` : ""}
    <div class="sheet-actions" style="margin-top:10px;">
      <button class="btn-secondary" id="drive-backup-btn">Exporter vers Drive</button>
      <button class="btn-secondary" id="drive-import-btn">Importer depuis Drive</button>
    </div>
    <button class="btn-danger" id="drive-disconnect-btn" style="width:100%;margin-top:10px;">Déconnecter</button>
  `;
  document.getElementById("drive-backup-btn").onclick = async () => {
    toast("Sauvegarde en cours…");
    const r = await runCloudBackup();
    toast(r.ok ? "Sauvegarde Drive réussie ✓" : "Échec de la sauvegarde : " + r.error);
    renderDriveStatus();
  };
  document.getElementById("drive-import-btn").onclick = () => openBackupPicker();
  document.getElementById("drive-disconnect-btn").onclick = async () => {
    driveDisconnect();
    await DB.setParam("driveConnected", false);
    toast("Déconnecté de Google Drive");
    renderDriveStatus();
  };
}

async function openBackupPicker() {
  openSheet(`<h2>Choisir une sauvegarde</h2><p class="near-hint">Chargement des sauvegardes disponibles…</p>`);
  let files;
  try {
    files = await driveListBackups();
  } catch (e) {
    openSheet(`
      <h2>Erreur</h2>
      <p style="color:var(--smoke);font-size:14px;">${escapeHtml(e.message)}</p>
      <div class="sheet-actions"><button class="btn-primary" id="ok-btn" style="width:100%;">OK</button></div>
    `);
    document.getElementById("ok-btn").onclick = closeSheet;
    return;
  }
  if (files.length === 0) {
    openSheet(`
      <h2>Aucune sauvegarde trouvée</h2>
      <p style="color:var(--smoke);font-size:14px;">Aucune sauvegarde n'existe encore sur ce compte Drive.</p>
      <div class="sheet-actions"><button class="btn-primary" id="ok-btn" style="width:100%;">OK</button></div>
    `);
    document.getElementById("ok-btn").onclick = closeSheet;
    return;
  }
  openSheet(`
    <h2>Choisir une sauvegarde</h2>
    <p class="near-hint" style="margin:0 0 8px;">Sélectionne la date à restaurer.</p>
    <div class="near-list">
      ${files.map((f) => `<button type="button" class="near-item near-item-btn" data-file-id="${f.id}"><span>${fmtDriveBackupLabel(f)}</span></button>`).join("")}
    </div>
  `);
  document.querySelectorAll("[data-file-id]").forEach((el) => {
    el.onclick = () => confirmCloudImport(el.dataset.fileId, el.textContent.trim());
  });
}

async function confirmCloudImport(fileId, label) {
  openSheet(`
    <h2>Importer cette sauvegarde</h2>
    <p style="color:var(--smoke);font-size:14px;margin:-6px 0 14px;">${escapeHtml(label || "")}</p>
    <button class="choice-tile" id="opt-merge">
      <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg>
      <span>Ajouter à mes données actuelles<span class="sub">Complète et met à jour, ne supprime rien</span></span>
    </button>
    <button class="choice-tile" id="opt-snapshot">
      <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 5V2L8 6l4 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>
      <span>Restaurer comme instantané<span class="sub">Remplace tout : efface d'abord toutes les données actuelles</span></span>
    </button>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn" style="width:100%;">Annuler</button>
    </div>
  `);
  document.getElementById("cancel-btn").onclick = closeSheet;

  document.getElementById("opt-merge").onclick = async () => {
    closeSheet();
    toast("Import en cours…");
    const r = await runCloudImport(fileId);
    toast(r.ok ? "Import terminé ✓" : "Échec de l'import : " + r.error);
    render();
  };

  document.getElementById("opt-snapshot").onclick = () => confirmSnapshotRestore(fileId, label);
}

async function confirmSnapshotRestore(fileId, label) {
  openSheet(`
    <h2>⚠️ Remplacer toutes les données ?</h2>
    <p style="color:var(--smoke);font-size:14px;margin:-6px 0 4px;">${escapeHtml(label || "")}</p>
    <p style="color:var(--danger);font-size:14px;">Tous les clients, rendez-vous et interventions actuellement dans l'appli seront définitivement supprimés, puis remplacés uniquement par le contenu de cette sauvegarde. Cette action est irréversible (sauf à réimporter une sauvegarde plus récente ensuite).</p>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn">Annuler</button>
      <button class="btn-danger" id="confirm-btn">Tout remplacer</button>
    </div>
  `);
  document.getElementById("cancel-btn").onclick = closeSheet;
  document.getElementById("confirm-btn").onclick = async () => {
    closeSheet();
    toast("Suppression des données actuelles…");
    await DB.clearClients();
    await DB.clearRendezvous();
    await DB.clearInterventions();
    await DB.setParam("commandes", []);
    await DB.setParam("commandesMigrated", true);
    toast("Restauration en cours…");
    const r = await runCloudImport(fileId);
    toast(r.ok ? "Instantané restauré ✓" : "Échec de la restauration : " + r.error);
    render();
  };
}

// ---------- Sheet générique ----------
const sheetBackdrop = document.getElementById("sheet-backdrop");
const sheet = document.getElementById("sheet");
const sheetContent = document.getElementById("sheet-content");

function openSheet(html) {
  sheetContent.innerHTML = html;
  sheet.hidden = false;
  sheetBackdrop.hidden = false;
}
function closeSheet() {
  sheet.hidden = true;
  sheetBackdrop.hidden = true;
  sheetContent.innerHTML = "";
}
sheetBackdrop.onclick = closeSheet;

// ---------- Visionneuse photo plein écran (avec pincer-zoomer réel) ----------
const photoLightbox = document.getElementById("photo-lightbox");
const lightboxImg = document.getElementById("lightbox-img");
const lightboxScroll = document.querySelector(".lightbox-scroll");

let lbScale = 1, lbPanX = 0, lbPanY = 0;
let lbStartDist = 0, lbStartScale = 1;
let lbStartTouchX = 0, lbStartTouchY = 0;
let lbLastTapTime = 0;

function lbApplyTransform() {
  lightboxImg.style.transform = `translate(${lbPanX}px, ${lbPanY}px) scale(${lbScale})`;
}
function lbResetZoom() {
  lbScale = 1; lbPanX = 0; lbPanY = 0;
  lbApplyTransform();
}
function lbDist(t0, t1) {
  return Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
}

const photoDeleters = {};   // id de la grille -> fonction(idx) de suppression
let lbDeleteFn = null;
const lbDeleteBtn = document.getElementById("lightbox-delete-btn");
const lbConfirm = document.getElementById("lightbox-confirm");
function openPhotoLightbox(src, onDelete) {
  lightboxImg.src = src;
  lbResetZoom();
  lbDeleteFn = onDelete || null;
  lbDeleteBtn.hidden = !lbDeleteFn;
  lbConfirm.hidden = true;
  photoLightbox.hidden = false;
}
lbDeleteBtn.onclick = () => { lbConfirm.hidden = false; };
document.getElementById("lightbox-confirm-no").onclick = () => { lbConfirm.hidden = true; };
document.getElementById("lightbox-confirm-yes").onclick = async () => {
  const fn = lbDeleteFn;
  closePhotoLightbox();
  if (fn) { await fn(); toast("Photo supprimée"); }
};
function closePhotoLightbox() {
  lbConfirm.hidden = true;
  lbDeleteFn = null;
  photoLightbox.hidden = true;
  lightboxImg.src = "";
  lbResetZoom();
}
document.getElementById("lightbox-close-btn").onclick = closePhotoLightbox;
photoLightbox.addEventListener("click", (e) => { if (e.target === photoLightbox) closePhotoLightbox(); });
// Écoute déléguée : fonctionne pour toutes les vignettes (fiche client, RDV honoré,
// historique d'intervention) sans avoir à câbler chaque emplacement séparément.
document.addEventListener("click", (e) => {
  const img = e.target.closest(".photo-thumb img");
  if (!img) return;
  const grid = img.closest("[id$='-photos-grid']");
  const thumb = img.closest(".photo-thumb");
  const del = grid && photoDeleters[grid.id];
  const idx = parseInt(thumb.dataset.idx, 10);
  openPhotoLightbox(img.src, del && !isNaN(idx) ? () => del(idx) : null);
});

lightboxScroll.addEventListener("touchstart", (e) => {
  if (e.touches.length === 2) {
    lbStartDist = lbDist(e.touches[0], e.touches[1]);
    lbStartScale = lbScale;
  } else if (e.touches.length === 1) {
    lbStartTouchX = e.touches[0].clientX - lbPanX;
    lbStartTouchY = e.touches[0].clientY - lbPanY;
  }
}, { passive: true });

lightboxScroll.addEventListener("touchmove", (e) => {
  if (e.touches.length === 2) {
    e.preventDefault();
    const newDist = lbDist(e.touches[0], e.touches[1]);
    lbScale = Math.min(5, Math.max(1, lbStartScale * (newDist / lbStartDist)));
    lbApplyTransform();
  } else if (e.touches.length === 1 && lbScale > 1) {
    e.preventDefault();
    lbPanX = e.touches[0].clientX - lbStartTouchX;
    lbPanY = e.touches[0].clientY - lbStartTouchY;
    lbApplyTransform();
  }
}, { passive: false });

lightboxScroll.addEventListener("touchend", (e) => {
  if (e.touches.length > 0) return;
  if (lbScale <= 1.02) { lbResetZoom(); }
  if (e.changedTouches.length === 1) {
    const now = Date.now();
    if (now - lbLastTapTime < 300) {
      // Double-tap : zoom rapide avant/arrière
      if (lbScale > 1) { lbResetZoom(); } else { lbScale = 2.5; lbApplyTransform(); }
    }
    lbLastTapTime = now;
  }
}, { passive: true });

// Glissement horizontal sur toute la vue Agenda pour changer de semaine (écouté une
// seule fois sur le conteneur principal, qui couvre toujours toute la hauteur visible
// — contrairement au contenu de l'agenda qui peut être court certaines semaines).
(() => {
  let touchStartX = 0, touchStartY = 0;
  root.addEventListener("touchstart", (e) => {
    if (state.view !== "agenda") return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  root.addEventListener("touchend", (e) => {
    if (state.view !== "agenda" || state.agendaSearch.trim()) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    changeWeek(dx < 0 ? 7 : -7);
  }, { passive: true });
})();

// ---------- FAB : choix rapide ----------
document.getElementById("fab-add").onclick = () => {
  openSheet(`
    <h2>Ajouter</h2>
    <button class="choice-tile" id="choice-client">
      <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-4.4 0-8 2.2-8 5v3h16v-3c0-2.8-3.6-5-8-5z"/></svg>
      <span>Nouveau client<span class="sub">Créer une fiche client</span></span>
    </button>
    <button class="choice-tile" id="choice-rdv">
      <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zM5 9h14v11H5V9z"/></svg>
      <span>Nouveau rendez-vous<span class="sub">Ajouter un RDV à l'agenda</span></span>
    </button>
    <button class="choice-tile" id="choice-intervention">
      <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M13.5 2.5l-9 9 3 3 9-9-3-3zM4 13l-1 4 4-1-3-3z"/></svg>
      <span>Nouvelle intervention<span class="sub">Ajouter à l'historique d'un client</span></span>
    </button>
    <button class="choice-tile" id="choice-event">
      <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zM5 9h14v11H5V9zm2 2h5v5H7v-5z"/></svg>
      <span>Ajouter un événement à l'agenda<span class="sub">Repère personnel, comme un jour férié</span></span>
    </button>
  `);
  document.getElementById("choice-client").onclick = () => openClientForm();
  document.getElementById("choice-rdv").onclick = () => openRdvForm();
  document.getElementById("choice-intervention").onclick = () => openInterventionClientPicker();
  document.getElementById("choice-event").onclick = () => openCustomEventForm();
};

// ---------- Événements personnels de l'agenda (repères, hors Google Agenda) ----------
async function getCustomEvents() {
  return (await DB.getParam("customEvents", [])) || [];
}
async function getCustomEventsForDate(iso) {
  return (await getCustomEvents()).filter((e) => {
    const start = e.startDate || e.date;
    const end = e.endDate || start;
    return iso >= start && iso <= end;
  });
}
function openCustomEventForm() {
  const today = toISO(new Date());
  openSheet(`
    <h2>Ajouter un événement</h2>
    <p style="color:var(--smoke);font-size:13px;margin:-6px 0 14px;">Un repère personnel affiché dans l'agenda, comme les événements Google Agenda ou les vacances scolaires (jamais synchronisé nulle part).</p>
    <div class="form-row-2">
      <div class="form-row"><label>Du</label><input type="date" id="f-event-start" value="${today}" /></div>
      <div class="form-row"><label>Au (facultatif)</label><input type="date" id="f-event-end" /></div>
    </div>
    <div class="form-row">
      <label>Moment</label>
      <div class="pill-choice pill-3" id="f-event-periode">
        <button type="button" data-val="" class="active period-active">Toute la journée</button>
        <button type="button" data-val="matin">Matin</button>
        <button type="button" data-val="apres-midi">Après-midi</button>
      </div>
    </div>
    <div class="form-row"><label>Titre</label><input type="text" id="f-event-title" placeholder="Ex : Anniversaire, Congés, Salon..." /></div>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn">Annuler</button>
      <button class="btn-primary" id="save-btn">Ajouter</button>
    </div>
  `);
  let selEventPeriode = "";
  document.querySelectorAll("#f-event-periode button").forEach((b) => {
    b.onclick = () => {
      selEventPeriode = b.dataset.val;
      document.querySelectorAll("#f-event-periode button").forEach((x) => x.classList.remove("active", "period-active"));
      b.classList.add("active", "period-active");
    };
  });
  document.getElementById("cancel-btn").onclick = closeSheet;
  document.getElementById("save-btn").onclick = async () => {
    const startDate = document.getElementById("f-event-start").value;
    const endDate = document.getElementById("f-event-end").value || startDate;
    const title = document.getElementById("f-event-title").value.trim();
    if (!startDate || !title) { toast("Renseigne une date et un titre"); return; }
    if (endDate < startDate) { toast("La date de fin doit être après la date de début"); return; }
    const events = await getCustomEvents();
    events.push({ id: uid(), startDate, endDate, title, periode: selEventPeriode });
    await DB.setParam("customEvents", events);
    closeSheet();
    toast("Événement ajouté ✓");
    if (state.view === "agenda") refreshAgendaBody();
  };
}
function confirmDeleteCustomEvent(id, title) {
  openSheet(`
    <h2>Supprimer cet événement ?</h2>
    <p style="color:var(--smoke);font-size:14px;">"${escapeHtml(title)}" sera retiré de l'agenda.</p>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn">Annuler</button>
      <button class="btn-danger" id="confirm-btn">Supprimer</button>
    </div>
  `);
  document.getElementById("cancel-btn").onclick = closeSheet;
  document.getElementById("confirm-btn").onclick = async () => {
    const events = (await getCustomEvents()).filter((e) => e.id !== id);
    await DB.setParam("customEvents", events);
    closeSheet();
    toast("Événement supprimé");
    if (state.view === "agenda") refreshAgendaBody();
  };
}

// ---------- Formulaire client ----------
// onSaved(client) optionnel : si fourni, appelé après l'enregistrement à la place
// de la navigation par défaut vers la fiche (utilisé pour créer un client depuis
// le formulaire de rendez-vous, sans perdre le rendez-vous en cours de saisie).
async function checkClientDuplicates(saved) {
  const all = await DB.listClients();
  const savedPhones = [saved.telephone, saved.telephone2].map((p) => (p || "").replace(/\D/g, "")).filter(Boolean);
  const savedName = clientFullName(saved).trim().toLowerCase();
  const phoneMatches = [];
  const nameMatches = [];
  for (const c of all) {
    if (c.id === saved.id) continue;
    const cPhones = [c.telephone, c.telephone2].map((p) => (p || "").replace(/\D/g, "")).filter(Boolean);
    if (savedPhones.some((p) => cPhones.includes(p))) phoneMatches.push(c);
    if (savedName && clientFullName(c).trim().toLowerCase() === savedName) nameMatches.push(c);
  }
  return { phoneMatches, nameMatches };
}

async function openClientForm(existing, onSaved) {
  const c = existing || {};
  openSheet(`
    <h2>${existing ? "Modifier le client" : "Nouveau client"}</h2>
    <div class="form-row-2">
      <div class="form-row"><label>Nom</label><input type="text" id="f-nom" value="${escapeAttr(c.nom)}" /></div>
      <div class="form-row"><label>Prénom (facultatif)</label><input type="text" id="f-prenom" value="${escapeAttr(c.prenom)}" /></div>
    </div>
    <div class="form-row">
      <label>Nouveau client ?</label>
      <div class="pill-choice" id="f-civilite">
        <button type="button" data-val="" class="${!c.nouveauClient ? "active period-active" : ""}">Non précisé</button>
        <button type="button" data-val="oui" class="${c.nouveauClient === "oui" ? "active period-active" : ""}">Oui</button>
        <button type="button" data-val="non" class="${c.nouveauClient === "non" ? "active period-active" : ""}">Non</button>
      </div>
    </div>
    <label class="chk" style="margin-top:12px;"><input type="checkbox" id="f-pastille" ${c.pastilleBleue ? "checked" : ""} /> Pastille bleue</label>
    <div class="form-row"><label>Téléphone</label><input type="tel" id="f-tel" value="${escapeAttr(c.telephone)}" /></div>
    <div class="form-row"><label>Téléphone secondaire (facultatif)</label><input type="tel" id="f-tel2" value="${escapeAttr(c.telephone2)}" /></div>
    <div class="form-row"><label>E-mail (facultatif)</label><input type="email" id="f-email" value="${escapeAttr(c.email)}" /></div>
    <div class="form-row"><label>Adresse</label><input type="text" id="f-adresse" value="${escapeAttr(c.adresse)}" /></div>
    <div class="form-row-2">
      <div class="form-row"><label>Marque</label><input type="text" id="f-marque" value="${escapeAttr(c.marque)}" /></div>
      <div class="form-row"><label>Modèle</label><input type="text" id="f-modele" value="${escapeAttr(c.modele)}" /></div>
    </div>
    <div class="form-row"><label>Infos complémentaires</label><input type="text" id="f-infos" value="${escapeAttr(c.infosComplementaires)}" /></div>
    <div class="form-row"><label>Prix de l'entretien — HORS TAXES (facultatif)</label><input type="text" inputmode="decimal" id="f-prix-entretien" value="${escapeAttr(c.prixEntretienHT != null ? String(c.prixEntretienHT) : "")}" placeholder="Ex : 65" /></div>
    <div class="form-row"><label>Commentaires</label><textarea id="f-comment">${escapeHtml(c.commentaires || "")}</textarea></div>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn">Annuler</button>
      <button class="btn-primary" id="save-btn">Enregistrer</button>
    </div>
  `);

  document.getElementById("cancel-btn").onclick = closeSheet;
  let selCivilite = c.nouveauClient || "";
  document.querySelectorAll("#f-civilite button").forEach((b) => {
    b.onclick = () => {
      selCivilite = b.dataset.val;
      document.querySelectorAll("#f-civilite button").forEach((x) => x.classList.remove("active", "period-active"));
      b.classList.add("active", "period-active");
    };
  });
  document.getElementById("save-btn").onclick = async () => {
    const prenom = document.getElementById("f-prenom").value.trim();
    const nom = document.getElementById("f-nom").value.trim();
    if (!nom) { toast("Le nom est requis"); return; }
    const client = {
      ...c,
      prenom, nom,
      nouveauClient: selCivilite,
      pastilleBleue: document.getElementById("f-pastille").checked,
      telephone: document.getElementById("f-tel").value.trim(),
      telephone2: document.getElementById("f-tel2").value.trim(),
      email: document.getElementById("f-email").value.trim(),
      adresse: document.getElementById("f-adresse").value.trim(),
      marque: document.getElementById("f-marque").value.trim(),
      modele: document.getElementById("f-modele").value.trim(),
      infosComplementaires: document.getElementById("f-infos").value.trim(),
      prixEntretienHT: document.getElementById("f-prix-entretien").value.trim() || null,
      commentaires: document.getElementById("f-comment").value.trim(),
    };
    const addressChanged = !existing || existing.adresse !== client.adresse;
    if (addressChanged) { client.lat = null; client.lon = null; client.geocodeStatus = null; }
    // "Client importé" n'est qu'un centre de tri temporaire : dès que la fiche est
    // modifiée (donc vérifiée), elle rejoint la liste normale des clients.
    if (existing && existing.source === "import") client.source = null;
    const saved = await DB.saveClient(client);
    closeSheet();

    const proceedAfterSave = () => {
      if (onSaved) {
        onSaved(saved);
      } else {
        toast(existing ? "Client mis à jour" : "Client créé");
        navigate("fiche", saved.id);
      }
    };

    const dup = await checkClientDuplicates(saved);
    if (dup.phoneMatches.length > 0) {
      openSheet(`
        <h2>⚠️ Numéro déjà utilisé</h2>
        <p style="color:var(--smoke);font-size:14px;">Ce numéro de téléphone est déjà associé à : <strong>${dup.phoneMatches.map((x) => escapeHtml(clientFullName(x))).join(", ")}</strong>. Vérifie qu'il ne s'agit pas d'un doublon.</p>
        <div class="sheet-actions"><button class="btn-primary" id="dup-ok-btn" style="width:100%;">Continuer</button></div>
      `);
      document.getElementById("dup-ok-btn").onclick = () => { closeSheet(); proceedAfterSave(); };
    } else {
      if (dup.nameMatches.length > 0) {
        toast(`ℹ️ Homonyme existant : ${dup.nameMatches.map((x) => clientFullName(x)).join(", ")}`);
      }
      proceedAfterSave();
    }

    // Géocodage en arrière-plan : ne bloque jamais l'enregistrement du client.
    if (client.adresse && (addressChanged || saved.lat == null)) {
      geocodeAddress(client.adresse).then(async (coords) => {
        const fresh = await DB.getClient(saved.id);
        if (!fresh) return;
        if (coords) { fresh.lat = coords.lat; fresh.lon = coords.lon; fresh.geocodeStatus = "ok"; }
        else { fresh.geocodeStatus = "pending"; }
        await DB.saveClient(fresh);
        if (state.view === "fiche" && state.clientId === saved.id) render();
      });
    }
  };
}

async function confirmDeleteClient(c) {
  openSheet(`
    <h2>Supprimer ${escapeHtml(clientFullName(c))} ?</h2>
    <p style="color:var(--smoke);font-size:14px;">Cette action supprimera aussi son historique d'interventions. Les rendez-vous déjà planifiés resteront dans l'agenda mais ne seront plus rattachés à un client.</p>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn">Annuler</button>
      <button class="btn-danger" id="confirm-btn">Supprimer</button>
    </div>
  `);
  document.getElementById("cancel-btn").onclick = closeSheet;
  document.getElementById("confirm-btn").onclick = async () => {
    const hist = await DB.listInterventionsForClient(c.id);
    for (const h of hist) await DB.deleteIntervention(h.id);
    await DB.deleteClient(c.id);
    closeSheet();
    toast("Client supprimé");
    navigate("clients");
  };
}

// ---------- Rendez-vous proches ----------
async function renderNearbyHtml(clientId, dateISO, excludeRdvId, radiusKm, horizonMonths) {
  const controls = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:10px;">
      <div style="display:flex;align-items:center;gap:10px;">
        <div style="display:flex;flex-direction:column;gap:3px;">
          <button type="button" id="nearby-radius-up" style="width:32px;height:24px;border-radius:6px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font-size:11px;">▲</button>
          <button type="button" id="nearby-radius-down" style="width:32px;height:24px;border-radius:6px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font-size:11px;">▼</button>
        </div>
        <div id="nearby-radius-value" style="font-family:var(--font-mono);font-size:15px;font-weight:600;">${radiusKm} km</div>
      </div>
      <div class="pill-choice" id="nearby-months" style="flex:0 0 auto;">
        <button type="button" data-months="3" class="${horizonMonths === 3 ? "active period-active" : ""}" style="padding:8px 10px;">3 mois</button>
        <button type="button" data-months="6" class="${horizonMonths === 6 ? "active period-active" : ""}" style="padding:8px 10px;">6 mois</button>
        <button type="button" data-months="13" class="${horizonMonths === 13 ? "active period-active" : ""}" style="padding:8px 10px;">13 mois</button>
      </div>
    </div>
  `;
  const wrap = (inner) => `
    <div class="info-block" style="margin-top:2px;">
      <h3>Rendez-vous proches</h3>
      ${controls}
      ${inner}
    </div>
  `;

  if (!clientId) {
    return wrap('<p class="near-hint">Sélectionne ou crée un client pour voir automatiquement les rendez-vous déjà pris à proximité.</p>');
  }
  const client = await DB.getClient(clientId);
  if (!client) return wrap('<p class="near-hint">Sélectionne ou crée un client pour voir automatiquement les rendez-vous déjà pris à proximité.</p>');
  if (client.lat == null) {
    return wrap('<p class="near-hint">📍 Ce client n\'est pas encore géocodé — les rendez-vous proches ne peuvent pas être calculés (réessaie depuis sa fiche une fois en ligne).</p>');
  }
  const start = new Date(dateISO);
  const end = new Date(dateISO);
  end.setMonth(end.getMonth() + horizonMonths);
  const startISO = toISO(start), endISO = toISO(end);

  const all = await DB.listRendezvous();
  const clients = await DB.listClients();
  const cmap = Object.fromEntries(clients.map((c) => [c.id, c]));

  const candidates = all.filter((r) => r.id !== excludeRdvId && r.clientId !== clientId && r.date >= startISO && r.date <= endISO);
  const withDist = candidates
    .map((r) => {
      const rc = cmap[r.clientId];
      if (!rc || rc.lat == null) return null;
      return { date: r.date, periode: r.periode || "", name: clientFullName(rc), distKm: haversineKm(client.lat, client.lon, rc.lat, rc.lon) };
    })
    .filter((x) => x && x.distKm <= radiusKm)
    .sort((a, b) => a.distKm - b.distKm);

  if (withDist.length === 0) {
    return wrap(`<p class="near-hint">Aucun rendez-vous trouvé à moins de ${radiusKm} km dans les ${horizonMonths} prochains mois.</p>`);
  }

  // Charge de chaque demi-journée concernée : nombre total de RDV déjà pris ce jour-là,
  // sur ce créneau précis (indépendamment de la distance).
  function loadTone(count) {
    if (count <= 0) return null;
    if (count === 1) return { c: "var(--moss)", w: "var(--moss-wash)" };
    if (count === 2) return { c: "var(--amber)", w: "var(--amber-wash)" };
    return { c: "var(--danger)", w: "var(--danger-wash)" };
  }
  const loadCache = new Map();
  function loadFor(date, periode) {
    if (!periode) return null;
    const key = `${date}|${periode}`;
    if (!loadCache.has(key)) {
      const count = all.filter((r) => r.id !== excludeRdvId && r.date === date && r.periode === periode && r.statut !== "honore").length;
      loadCache.set(key, count);
    }
    return loadCache.get(key);
  }

  return wrap(`
    <p class="near-hint" style="margin:0 0 6px;">Touche une date pour la reprendre pour ce rendez-vous.</p>
    <div class="near-list">
      ${withDist.map((x) => {
        const count = loadFor(x.date, x.periode);
        const tone = loadTone(count);
        const periodeLabel = x.periode === "matin" ? "Matin" : x.periode === "apres-midi" ? "Après-midi" : "";
        return `<button type="button" class="near-item near-item-btn" data-copy-date="${x.date}" data-copy-periode="${x.periode}">
          <span>${fmtDateFullFR(x.date)}${periodeLabel ? " · " + periodeLabel : ""} — ${escapeHtml(x.name)}</span>
          <span style="display:flex;align-items:center;gap:6px;">
            ${tone ? `<span style="font-size:10px;font-weight:700;padding:2px 6px;border-radius:6px;background:${tone.w};color:${tone.c};">${count} RDV</span>` : ""}
            <span class="dist">${x.distKm.toFixed(1)} km</span>
          </span>
        </button>`;
      }).join("")}
    </div>
  `);
}

async function computeNearbyByPosition(coords, horizonDays, radiusKm = 20) {
  const startISO = toISO(new Date());
  const endDate = new Date();
  endDate.setDate(endDate.getDate() + horizonDays);
  const endISO = toISO(endDate);

  const all = (await DB.listRendezvous()).filter((r) => r.date >= startISO && r.date <= endISO && r.statut !== "honore");
  const clients = await DB.listClients();
  const cmap = Object.fromEntries(clients.map((c) => [c.id, c]));

  return all
    .map((r) => {
      const c = cmap[r.clientId];
      if (!c || c.lat == null) return null;
      return { date: r.date, name: clientFullName(c), distKm: haversineKm(coords.lat, coords.lon, c.lat, c.lon) };
    })
    .filter((x) => x && x.distKm <= radiusKm)
    .sort((a, b) => a.distKm - b.distKm);
}

// ---------- Formulaire rendez-vous ----------
// ---------- Demande de devis ----------
function buildDevisSmsBody(c, marque, modele, contenu) {
  const lines = [
    "Coucou Matthieu, j'espère que tu vas bien ?",
    `Je t'envoie les éléments pour le devis de ${clientFullName(c)}, ${c.adresse || "adresse non renseignée"}, ${c.telephone || "téléphone non renseigné"}, ${c.email || "e-mail non renseigné"}.`,
    `Concernant ${marque || "marque non renseignée"}${modele ? ", " + modele : ""}`,
    contenu || "(contenu du devis non renseigné)",
    "Bonne journée, boujou",
    "Dis moi s'il manque quelque chose",
  ];
  return lines.join("\n");
}

async function openDevisForm() {
  const clients = await DB.listClients();
  const devisTel = await DB.getParam("devisTelephone", "");

  openSheet(`
    <h2>Demande de devis</h2>
    <div class="form-row">
      <label>Client</label>
      <input type="text" id="devis-search" placeholder="Rechercher un client…" style="width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font-size:15px;background:var(--surface);color:var(--ink);" />
      <div id="devis-search-results"></div>
      <div id="devis-selected" class="client-picker-selected"></div>
    </div>
    <div id="devis-details"></div>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn" style="width:100%;">Fermer</button>
    </div>
  `);

  const searchInput = document.getElementById("devis-search");
  const resultsEl = document.getElementById("devis-search-results");
  const selectedEl = document.getElementById("devis-selected");
  const detailsEl = document.getElementById("devis-details");

  function renderDetails(c) {
    detailsEl.innerHTML = `
      <div class="info-block">
        <h3>Coordonnées</h3>
        <div class="info-row"><span class="k">Adresse</span><span class="v">${escapeHtml(c.adresse || "—")}</span></div>
        <div class="info-row"><span class="k">Téléphone</span><span class="v">${escapeHtml(c.telephone || "—")}</span></div>
        <div class="info-row"><span class="k">E-mail</span><span class="v">${escapeHtml(c.email || "—")}</span></div>
      </div>
      <div class="form-row-2">
        <div class="form-row" style="margin-bottom:8px;"><label>Marque</label><input type="text" id="devis-marque" value="${escapeAttr(c.marque || "")}" /></div>
        <div class="form-row" style="margin-bottom:8px;"><label>Modèle</label><input type="text" id="devis-modele" value="${escapeAttr(c.modele || "")}" /></div>
      </div>
      <div class="form-row">
        <label>Contenu du devis</label>
        <textarea id="devis-contenu" placeholder="Ex : pièce à changer, intervention facturée, déplacement..."></textarea>
      </div>
      <button class="btn-primary" id="devis-send-sms" style="width:100%;margin-top:10px;">Envoyer par SMS</button>
    `;
    document.getElementById("devis-send-sms").onclick = () => {
      if (!devisTel) { toast("Renseigne d'abord le numéro dans Réglages → Demande de devis"); return; }
      const marque = document.getElementById("devis-marque").value.trim();
      const modele = document.getElementById("devis-modele").value.trim();
      const contenu = document.getElementById("devis-contenu").value.trim();
      const body = buildDevisSmsBody(c, marque, modele, contenu);
      window.location.href = `sms:${devisTel}?body=${encodeURIComponent(body)}`;
    };
  }

  searchInput.oninput = () => {
    const q = normalizeForMatch(searchInput.value.trim());
    if (!q) { resultsEl.innerHTML = ""; return; }
    const matches = clients.filter((c) => normalizeForMatch(clientFullName(c)).includes(q)).slice(0, 6);
    resultsEl.innerHTML = matches.length
      ? matches.map((c) => `<button type="button" class="client-picker-item" data-cid="${c.id}">
          <span class="cpi-name">${clientBadge(c)}${escapeHtml(clientFullName(c))}</span>
          ${c.adresse ? `<span class="cpi-detail">📍 ${escapeHtml(c.adresse)}</span>` : ""}
        </button>`).join("")
      : `<p class="near-hint">Aucun client trouvé.</p>`;
    resultsEl.querySelectorAll("[data-cid]").forEach((btn) => {
      btn.onclick = () => {
        const c = clients.find((x) => x.id === btn.dataset.cid);
        selectedEl.innerHTML = `<div class="client-picker-chip">${clientBadge(c)}${escapeHtml(clientFullName(c))}</div>`;
        searchInput.value = "";
        resultsEl.innerHTML = "";
        renderDetails(c);
      };
    });
  };

  document.getElementById("cancel-btn").onclick = closeSheet;
}

async function openRdvForm(prefill = {}, existing) {
  const clients = await DB.listClients();
  const r = existing || {};
  let selectedClientId = r.clientId || prefill.clientId || null;
  const date = r.date || prefill.date || toISO(new Date());
  const periode = r.periode ?? prefill.periode ?? "";
  const type = r.type || prefill.type || "entretien";

  openSheet(`
    <h2>${existing ? "Modifier le rendez-vous" : "Nouveau rendez-vous"}</h2>
    <div class="form-row">
      <label>Client</label>
      <div class="pill-choice" id="f-client-mode">
        <button type="button" data-val="existing" class="active period-active">Client existant</button>
        <button type="button" data-val="new">Nouveau client</button>
      </div>
    </div>
    <div id="client-existing-block">
      <div class="form-row">
        <div id="f-client-selected" class="client-picker-selected"></div>
        <div id="f-client-comment"></div>
        <div id="f-client-history"></div>
        <input type="text" id="f-client-search" placeholder="Rechercher un client…" />
        <div id="f-client-results" class="client-picker-results"></div>
      </div>
    </div>
    <div id="client-new-block" hidden>
      <button type="button" class="choice-tile" id="f-client-new-btn" style="margin-top:0;">
        <svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg>
        <span>Créer un nouveau client<span class="sub">Ouvre la fiche complète, puis reprend ce rendez-vous</span></span>
      </button>
    </div>
    <div class="form-row"><label>Date</label><input type="date" id="f-date" value="${date}" /></div>
    <div id="calendar-warning"></div>
    <div id="holiday-warning"></div>
    <div class="form-row">
      <label>Moment souhaité par le client</label>
      <div class="pill-choice" id="f-periode">
        <button type="button" data-val="matin" class="${periode === "matin" ? "active period-active" : ""}">Matin</button>
        <button type="button" data-val="apres-midi" class="${periode === "apres-midi" ? "active period-active" : ""}">Après-midi</button>
      </div>
      <div id="half-day-load"></div>
    </div>
    <div class="form-row">
      <label>Type d'intervention</label>
      <div class="pill-choice" id="f-type">
        <button type="button" data-val="entretien" class="${type === "entretien" ? "active type-entretien" : ""}">Entretien</button>
        <button type="button" data-val="depannage" class="${type === "depannage" ? "active type-depannage" : ""}">Dépannage</button>
      </div>
    </div>
    <div class="form-row">
      <label>Pièce à commander (facultatif)</label>
      <div id="f-pieces"></div>
      <button type="button" class="btn-secondary" id="add-piece-btn" style="width:100%;margin-top:6px;">+ Ajouter une pièce à commander</button>
    </div>
    <div class="form-row"><label>Commentaire (facultatif)</label><textarea id="f-comment">${escapeHtml(r.commentaire || "")}</textarea></div>
    <div id="near-container"></div>
    <div class="info-block" style="margin-top:2px;">
      <h3>Proposer une date selon le secteur</h3>
      <input type="text" id="f-sector-input" placeholder="Ville ou adresse (ex : Colmar)" style="width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font-size:15px;background:var(--surface);color:var(--ink);margin-bottom:10px;" />
      <div class="form-row" style="margin-bottom:10px;">
        <label>Rayon de recherche</label>
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="display:flex;flex-direction:column;gap:3px;">
            <button type="button" id="radius-up" style="width:36px;height:26px;border-radius:7px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);">▲</button>
            <button type="button" id="radius-down" style="width:36px;height:26px;border-radius:7px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);">▼</button>
          </div>
          <div id="radius-value" style="font-family:var(--font-mono);font-size:18px;font-weight:600;">5 km</div>
        </div>
      </div>
      <div class="pill-choice pill-3" id="geo-near-buttons">
        <button type="button" data-months="3">3 mois</button>
        <button type="button" data-months="6">6 mois</button>
        <button type="button" data-months="13">13 mois</button>
      </div>
      <div id="geo-near-results"></div>
    </div>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn">Annuler</button>
      <button class="btn-primary" id="save-btn">Enregistrer</button>
    </div>
    ${existing ? `<button class="btn-danger" id="del-btn" style="width:100%;margin-top:10px;">Supprimer le rendez-vous</button>` : ""}
  `);

  document.querySelectorAll("#f-client-mode button").forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll("#f-client-mode button").forEach((x) => x.classList.remove("active", "period-active"));
      b.classList.add("active", "period-active");
      const mode = b.dataset.val;
      document.getElementById("client-existing-block").hidden = mode !== "existing";
      document.getElementById("client-new-block").hidden = mode !== "new";
    };
  });

  const selectedEl = document.getElementById("f-client-selected");
  const searchInput = document.getElementById("f-client-search");
  const resultsEl = document.getElementById("f-client-results");

  function updateSelectedDisplay() {
    const c = clients.find((x) => x.id === selectedClientId);
    selectedEl.innerHTML = c ? `<div class="client-picker-chip">${clientBadge(c)}${escapeHtml(clientFullName(c))}</div>` : `<div class="near-hint">Aucun client sélectionné</div>`;
    const commentEl = document.getElementById("f-client-comment");
    if (commentEl) {
      commentEl.innerHTML = (c && c.commentaires)
        ? `<p class="near-hint" style="margin:6px 0 0;">💬 ${escapeHtml(c.commentaires)}</p>`
        : "";
    }
    const historyEl = document.getElementById("f-client-history");
    if (historyEl) {
      if (!c) { historyEl.innerHTML = ""; }
      else {
        DB.listInterventionsForClient(c.id).then((hist) => {
          if (!hist.length) { historyEl.innerHTML = ""; return; }
          const sorted = hist.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
          historyEl.innerHTML = `
            <div class="near-hint" style="margin:8px 0 4px;">Historique d'intervention chez ce client :</div>
            ${sorted.map((h) => `<div class="near-hint" style="margin:0 0 4px;">• ${fmtDateFR(h.date)} — ${h.type === "entretien" ? "Entretien" : "Dépannage"}${h.compteRendu ? ` — Commentaire : ${escapeHtml(h.compteRendu)}` : ""}</div>`).join("")}
          `;
        });
      }
    }
  }
  updateSelectedDisplay();

  searchInput.oninput = () => {
    const q = normalizeForMatch(searchInput.value.trim());
    if (!q) { resultsEl.innerHTML = ""; return; }
    const matches = clients.filter((c) => normalizeForMatch(clientFullName(c)).includes(q)).slice(0, 6);
    resultsEl.innerHTML = matches.length
      ? matches.map((c) => `<button type="button" class="client-picker-item" data-cid="${c.id}">
          <span class="cpi-name">${clientBadge(c)}${escapeHtml(clientFullName(c))}</span>
          ${c.adresse ? `<span class="cpi-detail">📍 ${escapeHtml(c.adresse)}</span>` : ""}
          ${c.telephone ? `<span class="cpi-detail">📞 ${escapeHtml(c.telephone)}</span>` : ""}
        </button>`).join("")
      : `<p class="near-hint">Aucun client trouvé.</p>`;
    resultsEl.querySelectorAll("[data-cid]").forEach((btn) => {
      btn.onclick = () => {
        selectedClientId = btn.dataset.cid;
        updateSelectedDisplay();
        searchInput.value = "";
        resultsEl.innerHTML = "";
        refreshNearby();
      };
    });
  };

  document.getElementById("f-client-new-btn").onclick = () => {
    const stash = {
      date: document.getElementById("f-date").value,
      periode: selPeriode,
      type: selType,
      commentaire: document.getElementById("f-comment").value,
    };
    openClientForm(null, (newClient) => {
      openRdvForm({ ...stash, clientId: newClient.id }, existing);
    });
  };

  const nearContainer = document.getElementById("near-container");
  let nearbyRadiusKm = 5;
  let nearbyHorizonMonths = 3;
  async function refreshNearby() {
    const dateVal = document.getElementById("f-date").value;
    nearContainer.innerHTML = await renderNearbyHtml(selectedClientId, dateVal, existing ? existing.id : null, nearbyRadiusKm, nearbyHorizonMonths);
    nearContainer.querySelectorAll("[data-copy-date]").forEach((el) => {
      el.onclick = () => {
        document.getElementById("f-date").value = el.dataset.copyDate;
        const p = el.dataset.copyPeriode;
        if (p === "matin" || p === "apres-midi") {
          selPeriode = p;
          document.querySelectorAll("#f-periode button").forEach((x) => {
            x.classList.toggle("active", x.dataset.val === p);
            x.classList.toggle("period-active", x.dataset.val === p);
          });
          refreshHalfDayLoad();
        }
        refreshNearby();
      };
    });
    const upBtn = document.getElementById("nearby-radius-up");
    const downBtn = document.getElementById("nearby-radius-down");
    if (upBtn) upBtn.onclick = () => { nearbyRadiusKm = Math.min(50, nearbyRadiusKm + 1); refreshNearby(); };
    if (downBtn) downBtn.onclick = () => { nearbyRadiusKm = Math.max(1, nearbyRadiusKm - 1); refreshNearby(); };
    nearContainer.querySelectorAll("#nearby-months button").forEach((b) => {
      b.onclick = () => { nearbyHorizonMonths = parseInt(b.dataset.months, 10); refreshNearby(); };
    });
  }
  async function refreshCalendarWarning() {
    const el = document.getElementById("calendar-warning");
    if (!el) return;
    const dateVal = document.getElementById("f-date").value;
    const events = await getCalendarEventsForDate(dateVal);
    const customEvents = await getCustomEventsForDate(dateVal);
    const parts = [];
    if (events.length) {
      parts.push(`Google Agenda : ${events.map((e) => `${e.time ? escapeHtml(e.time) + " " : ""}${escapeHtml(e.title)}`).join(", ")}`);
    }
    if (customEvents.length) {
      parts.push(`Événement ajouté : ${customEvents.map((e) => `${e.periode ? (e.periode === "matin" ? "Matin — " : "Après-midi — ") : ""}${escapeHtml(e.title)}`).join(", ")}`);
    }
    el.innerHTML = parts.length
      ? `<p class="holiday-alert holiday-alert-ember">⚠️ ${parts.join(" · ")}</p>`
      : "";
  }
  function refreshHolidayWarning() {
    const el = document.getElementById("holiday-warning");
    if (!el) return;
    const dateVal = document.getElementById("f-date").value;
    const holiday = getZoneBHoliday(dateVal);
    el.innerHTML = holiday
      ? `<p class="holiday-alert">🏖️ Ce jour tombe pendant les vacances de ${escapeHtml(holiday)}</p>`
      : "";
  }
  document.getElementById("f-date").onchange = () => { refreshNearby(); refreshCalendarWarning(); refreshHolidayWarning(); };
  refreshNearby();
  refreshCalendarWarning();
  refreshHolidayWarning();

  let sectorCoords = null;
  let radiusKm = 5;
  const sectorInput = document.getElementById("f-sector-input");
  sectorInput.oninput = () => { sectorCoords = null; };

  const radiusValueEl = document.getElementById("radius-value");
  document.getElementById("radius-up").onclick = () => {
    radiusKm = Math.min(50, radiusKm + 1);
    radiusValueEl.textContent = `${radiusKm} km`;
  };
  document.getElementById("radius-down").onclick = () => {
    radiusKm = Math.max(1, radiusKm - 1);
    radiusValueEl.textContent = `${radiusKm} km`;
  };

  document.querySelectorAll("#geo-near-buttons button").forEach((b) => {
    b.onclick = async () => {
      let coords = sectorCoords;
      if (!coords) {
        const addr = sectorInput.value.trim();
        if (!addr) { toast("Indique d'abord une ville ou une adresse"); return; }
        toast("Recherche de l'adresse…");
        coords = await geocodeAddress(addr);
        if (!coords) { toast("Adresse introuvable (vérifie l'orthographe ou la connexion)"); return; }
        sectorCoords = coords;
      }
      const months = parseInt(b.dataset.months, 10);
      const endDate = new Date();
      endDate.setMonth(endDate.getMonth() + months);
      const horizonDays = Math.round((endDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
      const results = await computeNearbyByPosition(coords, horizonDays, radiusKm);
      const resultsEl = document.getElementById("geo-near-results");
      resultsEl.innerHTML = results.length
        ? `<div class="near-list">${results.map((x) => `<button type="button" class="near-item near-item-btn" data-copy-date-geo="${x.date}"><span>${fmtDateFullFR(x.date)} — ${escapeHtml(x.name)}</span><span class="dist">${x.distKm.toFixed(1)} km</span></button>`).join("")}</div>`
        : `<p class="near-hint">Aucun rendez-vous trouvé à moins de ${radiusKm} km sur cette période.</p>`;
      resultsEl.querySelectorAll("[data-copy-date-geo]").forEach((el) => {
        el.onclick = () => {
          document.getElementById("f-date").value = el.dataset.copyDateGeo;
          refreshNearby();
        };
      });
    };
  });

  let selPeriode = periode, selType = type;

  async function refreshHalfDayLoad() {
    const el = document.getElementById("half-day-load");
    if (!el) return;
    if (!selPeriode) { el.innerHTML = ""; return; }
    const dateVal = document.getElementById("f-date").value;
    const all = await DB.listRendezvous();
    const count = all.filter((x) => x.id !== (existing ? existing.id : null) && x.date === dateVal && x.periode === selPeriode && x.statut !== "honore").length;
    if (count === 0) { el.innerHTML = ""; return; }
    const tone = count === 1 ? { c: "var(--moss)", w: "var(--moss-wash)" } : count === 2 ? { c: "var(--amber)", w: "var(--amber-wash)" } : { c: "var(--danger)", w: "var(--danger-wash)" };
    const periodeTxt = selPeriode === "matin" ? "ce matin-là" : "cet après-midi-là";
    el.innerHTML = `<div style="margin-top:8px;padding:8px 10px;border-radius:9px;background:${tone.w};color:${tone.c};font-size:12.5px;font-weight:600;">${count} rendez-vous déjà prévu${count > 1 ? "s" : ""} ${periodeTxt}${count >= 3 ? " — tournée déjà chargée" : ""}</div>`;
  }

  document.querySelectorAll("#f-periode button").forEach((b) => {
    b.onclick = () => {
      selPeriode = b.dataset.val;
      document.querySelectorAll("#f-periode button").forEach((x) => x.classList.remove("active", "period-active"));
      b.classList.add("active", "period-active");
      refreshHalfDayLoad();
    };
  });
  document.getElementById("f-date").addEventListener("change", refreshHalfDayLoad);
  refreshHalfDayLoad();
  document.querySelectorAll("#f-type button").forEach((b) => {
    b.onclick = () => {
      selType = b.dataset.val;
      document.querySelectorAll("#f-type button").forEach((x) => x.classList.remove("active", "type-entretien", "type-depannage"));
      b.classList.add("active", b.dataset.val === "entretien" ? "type-entretien" : "type-depannage");
    };
  });

  // ---------- Pièces à commander ----------
  const existingPieces = existing ? (await loadCommandes()).filter((c) => c.rdvId === existing.id) : [];
  const piecesEditor = createPiecesEditor(document.getElementById("f-pieces"), document.getElementById("add-piece-btn"), existingPieces, true);

  document.getElementById("cancel-btn").onclick = closeSheet;
  document.getElementById("save-btn").onclick = async () => {
    if (!selectedClientId) { toast("Sélectionne ou crée un client"); return; }
    if (selPeriode !== "matin" && selPeriode !== "apres-midi") { toast("Choisis Matin ou Après-midi"); return; }
    const client = clients.find((c) => c.id === selectedClientId) || await DB.getClient(selectedClientId);
    if (!client) { toast("Client introuvable"); return; }
    const item = {
      ...r,
      clientId: client.id,
      date: document.getElementById("f-date").value,
      periode: selPeriode,
      type: selType,
      adresse: client.adresse,
      commentaire: document.getElementById("f-comment").value.trim(),
      ordre: r.ordre ?? Date.now(),
    };
    await DB.saveRendezvous(item);
    await savePiecesForRdv(item, piecesEditor.getList(), true);
    closeSheet();
    if (existing) {
      toast("Rendez-vous mis à jour");
      navigate("agenda");
    } else {
      openRdvConfirmSheet(item, client);
    }
  };
  if (existing) {
    document.getElementById("del-btn").onclick = async () => {
      await DB.deleteRendezvous(existing.id);
      closeSheet();
      toast("Rendez-vous supprimé");
      render();
    };
  }
}

function buildRdvConfirmSmsHref(item, client) {
  const addr = item.adresse || (client && client.adresse) || "";
  const periodeTxt = item.periode === "matin" ? " le matin" : item.periode === "apres-midi" ? " l'après-midi" : "";
  const smsBody = encodeURIComponent(
    `Bonjour, suite à votre appel je vous confirme la prise d'un rendez-vous pour un ${item.type === "entretien" ? "entretien" : "dépannage"}${addr ? " à l'adresse " + addr : ""} le ${fmtDateFullFR(item.date)}${periodeTxt}, bonne journée !`
  );
  return client && client.telephone ? `sms:${client.telephone.replace(/\s+/g, "")}?body=${smsBody}` : null;
}

// SMS de rappel de rendez-vous : "Bonjour, ETS Gallay, rappel de notre rendez-vous du
// mardi 15 septembre 2026 matin. Bonne journée"
function buildRdvReminderSmsHref(item, client) {
  if (!client || !client.telephone) return null;
  const moment = item.periode === "matin" ? " matin" : item.periode === "apres-midi" ? " après-midi" : "";
  const body = encodeURIComponent(
    `Bonjour, ETS Gallay, rappel de notre rendez-vous du ${fmtDateFullFR(item.date)}${moment}. Bonne journée`
  );
  return `sms:${client.telephone.replace(/\s+/g, "")}?body=${body}`;
}

async function openRdvConfirmSheet(item, client) {
  const smsHref = buildRdvConfirmSmsHref(item, client);

  openSheet(`
    <h2>Rendez-vous créé ✓</h2>
    <p style="color:var(--smoke);font-size:14px;margin:-6px 0 16px;">${escapeHtml(clientFullName(client))} — ${fmtDateFullFR(item.date)}</p>
    ${smsHref ? `<a class="btn-secondary" href="${smsHref}" style="display:block;text-align:center;text-decoration:none;padding:13px;border-radius:12px;margin-bottom:10px;">Récapitulatif par SMS</a>`
      : '<p class="near-hint" style="margin-bottom:10px;">Aucun téléphone enregistré pour ce client — pas de SMS possible.</p>'}
    <button class="btn-primary" id="done-btn" style="width:100%;">Terminer</button>
  `);
  document.getElementById("done-btn").onclick = () => { closeSheet(); navigate("agenda"); };
}

// ---------- Détail rendez-vous (RDV honoré / modifier / supprimer) ----------
// Construit un résumé de fiche client (coordonnées, installation, photos, historique),
// réutilisé à la fois par le panneau au-dessus de l'agenda.
async function buildClientFicheSummaryHtml(client) {
  if (!client) return "";
  const clientHistorique = await DB.listInterventionsForClient(client.id);
  return `
    <div class="info-block">
      <h3>Coordonnées</h3>
      <div class="info-row"><span class="k">Adresse</span><span class="v">${escapeHtml(client.adresse || "—")}</span></div>
      <div class="info-row"><span class="k">Téléphone</span><span class="v">${client.telephone ? `<a href="tel:${client.telephone.replace(/\s+/g, "")}" style="color:inherit;text-decoration:underline;">${escapeHtml(client.telephone)}</a>` : "—"}</span></div>
      ${client.telephone2 ? `<div class="info-row"><span class="k">Téléphone secondaire</span><span class="v"><a href="tel:${client.telephone2.replace(/\s+/g, "")}" style="color:inherit;text-decoration:underline;">${escapeHtml(client.telephone2)}</a></span></div>` : ""}
      ${client.email ? `<div class="info-row"><span class="k">E-mail</span><span class="v">${escapeHtml(client.email)}</span></div>` : ""}
      <div class="info-row"><span class="k">Nouveau client</span><span class="v">${nouveauClientLabel(client)}</span></div>
    </div>
    ${(client.marque || client.modele || client.infosComplementaires) ? `
    <div class="info-block">
      <h3>Installation</h3>
      ${client.marque ? `<div class="info-row"><span class="k">Marque</span><span class="v">${escapeHtml(client.marque)}</span></div>` : ""}
      ${client.modele ? `<div class="info-row"><span class="k">Modèle</span><span class="v">${escapeHtml(client.modele)}</span></div>` : ""}
      ${client.infosComplementaires ? `<div class="info-row"><span class="k">Infos</span><span class="v">${escapeHtml(client.infosComplementaires)}</span></div>` : ""}
    </div>` : ""}
    ${client.commentaires ? `<div class="info-block"><h3>Commentaires</h3><p class="comment-text">${escapeHtml(client.commentaires)}</p></div>` : ""}
    ${client.photos && client.photos.length ? `<div class="info-block"><h3>Photos</h3>${photoGridHtml(client.photos, false)}</div>` : ""}
    <div class="info-block">
      <h3>Historique d'intervention</h3>
      ${clientHistorique.length === 0 ? '<p style="color:var(--smoke);font-size:13.5px;margin:4px 0;">Aucune intervention enregistrée.</p>' :
        clientHistorique.slice().sort((a, b) => b.date.localeCompare(a.date)).map((h) => `
          <div class="hist-item">
            <div class="hist-top">
              <span class="hist-type ${h.type === "entretien" ? "type-entretien" : "type-depannage"}">${h.type === "entretien" ? "Entretien" : "Dépannage"}</span>
              <span class="hist-date">${fmtDateFR(h.date)}</span>
            </div>
            ${h.compteRendu ? `<p class="hist-desc">${escapeHtml(h.compteRendu)}</p>` : ""}
            ${h.description ? `<p class="hist-desc" style="color:var(--smoke);font-size:12px;">💳 ${escapeHtml(h.description)}</p>` : ""}
            ${photoGridHtml(h.photos, false)}
          </div>`).join("")}
    </div>
    <button class="btn-secondary" id="open-full-fiche-btn" style="width:100%;">Ouvrir la fiche complète</button>
  `;
}

async function openRdvDetail(id) {
  const r = await DB.getRendezvous(id);
  if (!r) return;
  const client = await DB.getClient(r.clientId);
  const addr = (client && client.adresse) || r.adresse || "";
  const mapsUrl = addr ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}` : null;
  const wazeUrl = addr ? `https://waze.com/ul?q=${encodeURIComponent(addr)}&navigate=yes` : null;
  const telHref = client && client.telephone ? `tel:${client.telephone.replace(/\s+/g, "")}` : null;
  const smsBody = client ? encodeURIComponent("Bonjour, ETS Gallay, je suis en route pour notre rendez-vous. À tout de suite.") : "";
  const smsHref = client && client.telephone ? `sms:${client.telephone.replace(/\s+/g, "")}?body=${smsBody}` : null;
  const period = periodLabel(r.periode);

  openSheet(`
    <h2>${client ? clientBadge(client) + escapeHtml(clientFullName(client)) : "Rendez-vous"}</h2>
    <p style="color:var(--smoke);font-size:13px;margin:-10px 0 4px;">${fmtDateFR(r.date)}${period ? " · " + period : ""} · ${r.type === "entretien" ? "Entretien" : "Dépannage"}${r.statut === "honore" ? " · <span style=\"color:var(--moss);font-weight:600;\">✓ Honoré</span>" : ""}</p>
    ${addr ? `<p style="font-size:13.5px;color:var(--ink-dim);margin:0 0 4px;">📍 ${escapeHtml(addr)}</p>` : ""}
    ${client && client.commentaires ? `<p style="font-size:13.5px;color:var(--ember);background:var(--ember-wash);border-radius:9px;padding:9px 11px;margin:6px 0;">⚠️ ${escapeHtml(client.commentaires)}</p>` : ""}
    ${r.statut === "honore" ? `<p style="font-size:13.5px;color:var(--ink-dim);margin:0 0 4px;">📝 ${(r.paiement ? formatPaiementLines(r.paiement) : (r.compteRenduHonore ? [r.compteRenduHonore] : ["⚠️ Paiement non renseigné"])).map(escapeHtml).join(" — ")}</p>` : (r.commentaire ? `<p style="font-size:13.5px;color:var(--ink-dim);margin:0 0 4px;">${escapeHtml(r.commentaire)}</p>` : "")}

    ${client ? `<div class="sheet-fiche-scroll">${await buildClientFicheSummaryHtml(client)}</div>` : ""}

    <div class="quick-actions">
      <a class="qa-btn" href="${wazeUrl || "#"}" ${wazeUrl ? "" : 'aria-disabled="true"'}>
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 2C6.5 2 2 5.8 2 10.5c0 2.4 1.2 4.6 3.2 6.1-.2.9-.7 2-1.4 2.8-.2.2 0 .6.3.6 1.4-.1 3-.6 4-1.2 1.2.4 2.5.6 3.9.6 5.5 0 10-3.8 10-8.9S17.5 2 12 2z"/></svg>
        Waze
      </a>
      <a class="qa-btn" href="${mapsUrl || "#"}" target="_blank" rel="noopener" ${mapsUrl ? "" : 'aria-disabled="true"'}>
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>
        Maps
      </a>
      <a class="qa-btn" href="${telHref || "#"}" ${telHref ? "" : 'aria-disabled="true"'}>
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M6.6 10.8c1.4 2.7 3.6 4.9 6.3 6.3l2.1-2.1c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.5.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.5.1.4 0 .8-.2 1L6.6 10.8z"/></svg>
        Appeler
      </a>
      <a class="qa-btn" href="${smsHref || "#"}" ${smsHref ? "" : 'aria-disabled="true"'}>
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M4 4h16v12H7l-3 3V4z"/></svg>
        SMS
      </a>
    </div>

    ${(() => { const recapHref = client ? buildRdvConfirmSmsHref(r, client) : null; return recapHref ? `<a class="btn-secondary" href="${recapHref}" style="display:block;text-align:center;text-decoration:none;padding:13px;border-radius:12px;margin-bottom:10px;">🔁 Renvoyer SMS récapitulatif</a>` : ""; })()}
    ${(() => { const rappelHref = (client && r.statut !== "honore") ? buildRdvReminderSmsHref(r, client) : null; return rappelHref ? `<a class="btn-secondary" href="${rappelHref}" style="display:block;text-align:center;text-decoration:none;padding:13px;border-radius:12px;margin-bottom:10px;">🔔 SMS de rappel de RDV</a>` : ""; })()}
    <button class="btn-primary" id="honore-btn" style="width:100%;margin-bottom:10px;">${r.statut === "honore" ? "✏️ Modifier le paiement / compte-rendu" : "✓ RDV honoré"}</button>
    <div class="sheet-actions">
      <button class="btn-secondary" id="edit-btn">Modifier</button>
      <button class="btn-danger" id="del-btn">Supprimer</button>
    </div>
  `);

  document.getElementById("edit-btn").onclick = () => openRdvForm({}, r);
  const openFullFicheBtn = document.getElementById("open-full-fiche-btn");
  if (openFullFicheBtn) openFullFicheBtn.onclick = () => { closeSheet(); navigate("fiche", client.id); };
  document.getElementById("del-btn").onclick = async () => {
    await DB.deleteRendezvous(r.id);
    closeSheet();
    toast("Rendez-vous supprimé");
    render();
  };
  const honoreBtn = document.getElementById("honore-btn");
  if (honoreBtn) honoreBtn.onclick = () => openHonoreForm(r, client);
}

// Propose de supprimer le commentaire de la FICHE CLIENT (souvent un pense-bête devenu
// inutile une fois le rendez-vous honoré) — jamais le compte-rendu ni le paiement.
function maybeOfferDeleteClientComment(client) {
  return new Promise((resolve) => {
    if (!client || !client.commentaires) { resolve(); return; }
    const commentaireActuel = client.commentaires;
    openSheet(`
      <h2>Supprimer le commentaire ?</h2>
      <p style="font-size:13.5px;color:var(--ember);background:var(--ember-wash);border-radius:9px;padding:9px 11px;margin:0 0 14px;">⚠️ ${escapeHtml(commentaireActuel)}</p>
      <p style="font-size:13.5px;color:var(--ink-dim);margin:0 0 16px;">Ce commentaire de la fiche client a peut-être servi de pense-bête pour ce rendez-vous. Le retirer maintenant ?</p>
      <div class="sheet-actions">
        <button class="btn-secondary" id="keep-comment-btn">Non</button>
        <button class="btn-danger" id="del-comment-btn">Oui</button>
      </div>
    `);
    document.getElementById("keep-comment-btn").onclick = () => { closeSheet(); resolve(); };
    document.getElementById("del-comment-btn").onclick = () => {
      openSheet(`
        <h2>Es-tu sûr ?</h2>
        <p style="font-size:14px;color:var(--smoke);margin:-6px 0 16px;">Le commentaire sera définitivement supprimé de la fiche de ${escapeHtml(clientFullName(client))}.</p>
        <div class="sheet-actions">
          <button class="btn-secondary" id="cancel-del-comment-btn">Annuler</button>
          <button class="btn-danger" id="confirm-del-comment-btn">Supprimer</button>
        </div>
      `);
      document.getElementById("cancel-del-comment-btn").onclick = () => { closeSheet(); resolve(); };
      document.getElementById("confirm-del-comment-btn").onclick = async () => {
        const fresh = await DB.getClient(client.id);
        if (fresh) { fresh.commentaires = ""; await DB.saveClient(fresh); }
        closeSheet();
        toast("Commentaire supprimé");
        resolve();
      };
    };
  });
}

async function openHonoreForm(r, client) {
  let mode = (r.paiement && r.paiement.mode) || "cheque";
  let cheques = (r.paiement && r.paiement.mode === "cheque" && r.paiement.cheques && r.paiement.cheques.length)
    ? r.paiement.cheques.map((c) => ({ ...c }))
    : [{ numero: "", montant: "", commentaire: "" }];
  let virement = (r.paiement && r.paiement.mode === "virement")
    ? { montant: r.paiement.montant || "", commentaire: r.paiement.commentaire || "" }
    : { montant: "", commentaire: "" };
  let honorePhotos = r.montant && r.photosHonore ? r.photosHonore : [];
  // (les photos d'intervention déjà enregistrées vivent sur l'intervention, pas sur le rdv —
  // en cas de ré-ouverture on repart d'une liste vide, l'ancienne reste dans l'historique)
  honorePhotos = [];

  const articlesList = await DB.getParam("articlesConsommables", []);
  let montant = {
    entretienHT: (r.montant && r.montant.entretienHT != null) ? String(r.montant.entretienHT) : (client && client.prixEntretienHT != null ? String(client.prixEntretienHT) : ""),
    mainOeuvreHT: (r.montant && r.montant.mainOeuvreHT != null) ? String(r.montant.mainOeuvreHT) : "0",
    articles: (r.montant && r.montant.articles) ? r.montant.articles.map((a) => ({ ...a })) : [],
  };

  openSheet(`
    <h2>RDV honoré</h2>
    <p style="color:var(--smoke);font-size:13px;margin:-8px 0 14px;">${client ? clientBadge(client) + escapeHtml(clientFullName(client)) : ""} — ${fmtDateFR(r.date)}</p>
    <p style="font-size:13.5px;color:var(--ink-dim);margin:0 0 14px;">Ce rendez-vous sera ajouté à l'historique du client.</p>

    <div class="info-block">
      <h3>Montant</h3>
      <div class="form-row-2">
        <div class="form-row" style="margin-bottom:8px;">
          <label>Entretien</label>
          <div class="input-suffix-wrap"><input type="text" inputmode="decimal" id="f-entretien-ht" value="${escapeAttr(montant.entretienHT)}" /><span class="input-suffix">€ HT</span></div>
        </div>
        <div class="form-row" style="margin-bottom:8px;">
          <label>Main d'œuvre</label>
          <div class="input-suffix-wrap"><input type="text" inputmode="decimal" id="f-mainoeuvre-ht" value="${escapeAttr(montant.mainOeuvreHT)}" /><span class="input-suffix">€ HT</span></div>
        </div>
      </div>
      <label style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;color:var(--smoke);margin:14px 0 6px;">Articles / consommables</label>
      <div id="montant-articles-list"></div>
      <div class="sheet-actions" style="margin-top:8px;">
        <button type="button" class="btn-secondary" id="pick-article-btn">Ajouter un article</button>
        <button type="button" class="btn-secondary" id="add-custom-article-btn">Ajouter un article ponctuel</button>
      </div>
      <div id="article-picker-popup" hidden></div>
      <div id="montant-total-display" style="margin-top:14px;padding:10px 12px;border-radius:10px;background:var(--surface-2);"></div>
    </div>

    <div class="info-block">
      <h3>Paiement</h3>
      <div class="pill-choice" id="f-paiement-mode">
        <button type="button" data-val="cheque" class="${mode === "cheque" ? "active period-active" : ""}">Chèque</button>
        <button type="button" data-val="virement" class="${mode === "virement" ? "active period-active" : ""}">Virement bancaire</button>
      </div>
      <div id="paiement-details"></div>
    </div>

    <div class="info-block">
      <h3>Compte-rendu d'intervention</h3>
      <div class="form-row">
        <label>Pièce à commander pour ce client (facultatif)</label>
        <div id="f-pieces"></div>
        <button type="button" class="btn-secondary" id="add-piece-btn" style="width:100%;margin-top:6px;">+ Ajouter une pièce à commander</button>
      </div>
      <div class="form-row">
        <label>Compte-rendu (facultatif)</label>
        <textarea id="f-compte-rendu" placeholder="Ex : prévoir changement moteur, joint de porte à revoir...">${escapeHtml(r.compteRendu || "")}</textarea>
      </div>
      <div class="form-row">
        <label>Photos (facultatif)</label>
        <div id="honore-photos-grid"></div>
        <input type="file" accept="image/*" capture="environment" id="honore-photo-camera-input" hidden />
        <input type="file" accept="image/*" multiple id="honore-photo-input" hidden />
        <div class="sheet-actions" style="margin-top:8px;">
          <button type="button" class="btn-secondary" id="honore-photo-camera-btn">📷 Prendre une photo</button>
          <button type="button" class="btn-secondary" id="honore-photo-add-btn">🖼️ Choisir dans la galerie</button>
        </div>
      </div>
    </div>

    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn">Annuler</button>
      <button class="btn-primary" id="confirm-btn">Valider</button>
    </div>
  `);

  // ---------- Montant : articles + calcul du total ----------
  // Le montant du chèque unique / virement suit le Total TTC en direct,
  // tant qu'il n'a pas été modifié à la main.
  let payAmountTouched = !!((cheques[0] && cheques[0].montant) || virement.montant);
  function syncPaiementAmount(t) {
    if (payAmountTouched || !t) return;
    const val = t.totalTTC > 0 ? fmtMontant(t.totalTTC) : "";
    const ch = document.getElementById("f-cheque-montant-0");
    if (mode === "cheque" && cheques.length === 1 && ch) { ch.value = val; cheques[0].montant = val; }
    const vi = document.getElementById("f-virement-montant");
    if (mode === "virement" && vi) { vi.value = val; virement.montant = val; }
  }
  function refreshMontantTotal() {
    const m = {
      entretienHT: document.getElementById("f-entretien-ht").value,
      mainOeuvreHT: document.getElementById("f-mainoeuvre-ht").value,
      articles: montant.articles,
    };
    const t = computeMontantTotals(m);
    document.getElementById("montant-total-display").innerHTML = `
      <div class="info-row"><span class="k">Total HT</span><span class="v">${fmtMontant(t.totalHT)}€</span></div>
      <div class="info-row" style="border-top:1px solid var(--line);"><span class="k" style="font-weight:700;">Total TTC (TVA 10%)</span><span class="v" style="font-weight:700;color:var(--ember);">${fmtMontant(t.totalTTC)}€</span></div>
    `;
    syncPaiementAmount(t);
    return t;
  }

  // Liste unique des lignes déjà ajoutées (qu'elles viennent de la liste globale ou
  // soient ponctuelles) — chacune modifiable et retirable.
  function renderMontantArticlesList() {
    const el = document.getElementById("montant-articles-list");
    if (montant.articles.length === 0) {
      el.innerHTML = `<p class="near-hint" style="margin:2px 0 0;">Aucun article ajouté.</p>`;
      return;
    }
    el.innerHTML = montant.articles.map((a, i) => `
      <div class="montant-article-row" data-idx="${i}">
        ${a.articleId
          ? `<span style="flex:1;min-width:0;word-break:break-word;">${escapeHtml(a.nom)}</span>`
          : `<input type="text" class="ma-custom-nom" value="${escapeAttr(a.nom)}" placeholder="Nom de l'article" style="flex:1;min-width:0;" />`}
        <input type="text" inputmode="numeric" class="ma-qty" value="${escapeAttr(String(a.quantite))}" />
        <input type="text" inputmode="decimal" class="ma-prix" value="${escapeAttr(String(a.prixHT))}" />
        <button type="button" class="ma-remove" aria-label="Retirer">✕</button>
      </div>
    `).join("");
    el.querySelectorAll("[data-idx]").forEach((row) => {
      const idx = parseInt(row.dataset.idx, 10);
      const nomInput = row.querySelector(".ma-custom-nom");
      if (nomInput) nomInput.oninput = (e) => { montant.articles[idx].nom = e.target.value; };
      row.querySelector(".ma-qty").oninput = (e) => { montant.articles[idx].quantite = e.target.value; refreshMontantTotal(); };
      row.querySelector(".ma-prix").oninput = (e) => { montant.articles[idx].prixHT = e.target.value; refreshMontantTotal(); };
      row.querySelector(".ma-remove").onclick = () => {
        montant.articles.splice(idx, 1);
        renderMontantArticlesList();
        refreshMontantTotal();
      };
    });
  }

  // Pop-up (panneau repliable dans le même volet) pour sélectionner un ou plusieurs
  // articles de la liste globale d'un coup.
  const pickerEl = document.getElementById("article-picker-popup");
  function openArticlePicker() {
    if (articlesList.length === 0) {
      toast("Aucun article défini dans Réglages → Articles et consommables");
      return;
    }
    const alreadyAddedIds = new Set(montant.articles.filter((a) => a.articleId).map((a) => a.articleId));
    pickerEl.innerHTML = `
      <div class="article-picker-box">
        <p class="near-hint" style="margin:0 0 8px;">Sélectionne un ou plusieurs articles :</p>
        ${articlesList.map((art) => `
          <label class="chk" style="padding:6px 0;">
            <input type="checkbox" class="picker-check" data-article-id="${art.id}" ${alreadyAddedIds.has(art.id) ? "checked disabled" : ""} />
            ${escapeHtml(art.nom)} — ${escapeAttr(String(art.prixHT))}€ HT
          </label>
        `).join("")}
        <div class="sheet-actions" style="margin-top:10px;">
          <button type="button" class="btn-secondary" id="picker-cancel-btn">Annuler</button>
          <button type="button" class="btn-primary" id="picker-confirm-btn">Ajouter</button>
        </div>
      </div>
    `;
    pickerEl.hidden = false;
    document.getElementById("picker-cancel-btn").onclick = () => { pickerEl.hidden = true; pickerEl.innerHTML = ""; };
    document.getElementById("picker-confirm-btn").onclick = () => {
      pickerEl.querySelectorAll(".picker-check:not(:disabled):checked").forEach((cb) => {
        const art = articlesList.find((a) => a.id === cb.dataset.articleId);
        if (art) montant.articles.push({ articleId: art.id, nom: art.nom, quantite: "1", prixHT: String(art.prixHT) });
      });
      pickerEl.hidden = true;
      pickerEl.innerHTML = "";
      renderMontantArticlesList();
      refreshMontantTotal();
    };
  }
  document.getElementById("pick-article-btn").onclick = openArticlePicker;

  document.getElementById("add-custom-article-btn").onclick = () => {
    montant.articles.push({ articleId: null, nom: "", quantite: "1", prixHT: "0" });
    renderMontantArticlesList();
    refreshMontantTotal();
  };
  document.getElementById("f-entretien-ht").oninput = refreshMontantTotal;
  document.getElementById("f-mainoeuvre-ht").oninput = refreshMontantTotal;

  renderMontantArticlesList();
  refreshMontantTotal();

  // ---------- Paiement (inchangé) ----------
  const detailsEl = document.getElementById("paiement-details");

  function readChequesFromDOM() {
    cheques = cheques.map((_, i) => ({
      numero: (document.getElementById(`f-cheque-numero-${i}`) || {}).value || "",
      montant: (document.getElementById(`f-cheque-montant-${i}`) || {}).value || "",
      commentaire: (document.getElementById(`f-cheque-comment-${i}`) || {}).value || "",
    }));
  }
  function readVirementFromDOM() {
    const m = document.getElementById("f-virement-montant");
    const c = document.getElementById("f-virement-comment");
    if (m) virement.montant = m.value;
    if (c) virement.commentaire = c.value;
  }

  function renderDetails() {
    if (mode === "cheque") {
      detailsEl.innerHTML = `
        <div class="form-row">
          <label>Nombre de chèques</label>
          <div class="stepper">
            <button type="button" id="nb-cheques-down" aria-label="Moins">−</button>
            <span id="nb-cheques-value">${cheques.length}</span>
            <button type="button" id="nb-cheques-up" aria-label="Plus">+</button>
          </div>
        </div>
        <div id="cheques-list"></div>
      `;
      renderChequesList();
      function setNbCheques(n) {
        readChequesFromDOM();
        if (n < 1) n = 1;
        if (n > 6) n = 6;
        while (cheques.length < n) cheques.push({ numero: "", montant: "", commentaire: "" });
        cheques = cheques.slice(0, n);
        document.getElementById("nb-cheques-value").textContent = n;
        renderChequesList();
      }
      document.getElementById("nb-cheques-down").onclick = () => setNbCheques(cheques.length - 1);
      document.getElementById("nb-cheques-up").onclick = () => setNbCheques(cheques.length + 1);
    } else {
      detailsEl.innerHTML = `
        <div class="form-row"><label>Montant du virement (€)</label><input type="text" inputmode="decimal" id="f-virement-montant" value="${escapeAttr(virement.montant)}" /></div>
        <div class="form-row"><label>Commentaire (facultatif)</label><input type="text" id="f-virement-comment" value="${escapeAttr(virement.commentaire)}" /></div>
      `;
      document.getElementById("f-virement-montant").oninput = () => { payAmountTouched = true; };
      refreshMontantTotal();
    }
  }

  function renderChequesList() {
    const listEl = document.getElementById("cheques-list");
    listEl.innerHTML = cheques.map((c, i) => `
      <div class="info-block" style="margin-top:8px;">
        <h3>Chèque ${i + 1}</h3>
        <div class="form-row"><label>Numéro</label><input type="text" inputmode="numeric" id="f-cheque-numero-${i}" value="${escapeAttr(c.numero)}" /></div>
        <div class="form-row"><label>Montant (€)</label><input type="text" inputmode="decimal" id="f-cheque-montant-${i}" value="${escapeAttr(c.montant)}" /></div>
        <div class="form-row"><label>Commentaire (facultatif)</label><input type="text" id="f-cheque-comment-${i}" value="${escapeAttr(c.commentaire)}" /></div>
      </div>
    `).join("");
    cheques.forEach((_, i) => {
      const inp = document.getElementById(`f-cheque-montant-${i}`);
      if (inp) inp.oninput = () => { payAmountTouched = true; };
    });
    // Un seul chèque : son montant suit le Total TTC (sauf modification manuelle).
    refreshMontantTotal();
  }

  renderDetails();

  const honorePiecesEditor = createPiecesEditor(document.getElementById("f-pieces"), document.getElementById("add-piece-btn"),
    (await loadCommandes()).filter((c) => c.rdvId === r.id), false);

  function renderHonorePhotosGrid() {
    document.getElementById("honore-photos-grid").innerHTML = photoGridHtml(honorePhotos, true);
    photoDeleters["honore-photos-grid"] = (idx) => {
      honorePhotos = honorePhotos.filter((_, i) => i !== idx);
      renderHonorePhotosGrid();
    };
  }
  async function handleHonorePhotoFiles(files) {
    const newPhotos = await resizeImageFilesToDataURLs(files);
    honorePhotos = [...honorePhotos, ...newPhotos];
    renderHonorePhotosGrid();
  }
  document.getElementById("honore-photo-camera-btn").onclick = () => document.getElementById("honore-photo-camera-input").click();
  document.getElementById("honore-photo-camera-input").onchange = (e) => handleHonorePhotoFiles(e.target.files);
  document.getElementById("honore-photo-add-btn").onclick = () => document.getElementById("honore-photo-input").click();
  document.getElementById("honore-photo-input").onchange = (e) => handleHonorePhotoFiles(e.target.files);

  document.querySelectorAll("#f-paiement-mode button").forEach((b) => {
    b.onclick = () => {
      if (mode === "cheque") readChequesFromDOM(); else readVirementFromDOM();
      mode = b.dataset.val;
      document.querySelectorAll("#f-paiement-mode button").forEach((x) => x.classList.remove("active", "period-active"));
      b.classList.add("active", "period-active");
      renderDetails();
    };
  });

  document.getElementById("cancel-btn").onclick = closeSheet;
  document.getElementById("confirm-btn").onclick = async () => {
    montant.entretienHT = document.getElementById("f-entretien-ht").value.trim();
    montant.mainOeuvreHT = document.getElementById("f-mainoeuvre-ht").value.trim();

    let paiement;
    if (mode === "cheque") {
      readChequesFromDOM();
      paiement = { mode: "cheque", cheques: cheques.map((c) => ({ numero: c.numero.trim(), montant: c.montant.trim(), commentaire: c.commentaire.trim() })) };
    } else {
      readVirementFromDOM();
      paiement = { mode: "virement", montant: virement.montant.trim(), commentaire: virement.commentaire.trim() };
    }

    const compteRenduTexte = document.getElementById("f-compte-rendu").value.trim();
    await DB.saveIntervention({
      clientId: r.clientId,
      date: r.date,
      type: r.type,
      compteRendu: compteRenduTexte,
      description: [...formatMontantLines(montant), ...formatPaiementLines(paiement)].join(" / "),
      photos: honorePhotos,
    });
    await savePiecesForRdv(r, honorePiecesEditor.getList(), false);
    r.statut = "honore";
    r.montant = montant;
    r.paiement = paiement;
    r.compteRendu = compteRenduTexte;
    // On fige ici le statut "nouveau client" tel qu'il était au moment de CE rendez-vous —
    // le récapitulatif s'appuiera toujours sur cette valeur figée, jamais sur l'état
    // actuel de la fiche (qui, lui, bascule juste après pour les prochaines fois).
    if (r.etaitNouveauClient == null) r.etaitNouveauClient = !!(client && client.nouveauClient === "oui");
    await DB.saveRendezvous(r);

    // Bascule automatique en client existant, pour les rendez-vous SUIVANTS uniquement.
    if (client && client.nouveauClient === "oui") {
      const freshClient = await DB.getClient(client.id);
      if (freshClient) {
        freshClient.nouveauClient = "non";
        await DB.saveClient(freshClient);
      }
    }

    closeSheet();
    await maybeOfferDeleteClientComment(client);
    toast("Rendez-vous honoré, ajouté à l'historique");
    navigate("agenda");
  };
}

const TVA_TAUX = 0.10;

function computeMontantTotals(montant) {
  const entretienHT = parseFloat(montant.entretienHT) || 0;
  const mainOeuvreHT = parseFloat(montant.mainOeuvreHT) || 0;
  const articlesHT = (montant.articles || []).reduce((sum, a) => sum + (parseFloat(a.prixHT) || 0) * (parseFloat(a.quantite) || 0), 0);
  const totalHT = entretienHT + mainOeuvreHT + articlesHT;
  const totalTTC = totalHT * (1 + TVA_TAUX);
  return { entretienHT, mainOeuvreHT, articlesHT, totalHT, totalTTC };
}

function fmtMontant(n) {
  return n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatMontantLines(montant) {
  const { entretienHT, mainOeuvreHT, totalHT, totalTTC } = computeMontantTotals(montant);
  const lines = [];
  if (entretienHT > 0) lines.push(`Entretien (HT) : ${fmtMontant(entretienHT)}€`);
  if (mainOeuvreHT > 0) lines.push(`Main d'œuvre (HT) : ${fmtMontant(mainOeuvreHT)}€`);
  (montant.articles || []).forEach((a) => {
    const qte = parseFloat(a.quantite) || 0;
    const prix = parseFloat(a.prixHT) || 0;
    if (qte <= 0) return;
    lines.push(`${a.nom}${qte > 1 ? ` ×${qte}` : ""} (HT) : ${fmtMontant(prix * qte)}€`);
  });
  if (lines.length === 0) return [];
  lines.push(`Total HT : ${fmtMontant(totalHT)}€`);
  lines.push(`Total TTC (TVA 10%) : ${fmtMontant(totalTTC)}€`);
  return lines;
}

function formatPaiementLines(paiement) {
  if (!paiement) return ["⚠️ Paiement non renseigné"];
  if (paiement.mode === "virement") {
    const montant = paiement.montant ? `${paiement.montant}€` : "—";
    return [`Virement bancaire — ${montant}${paiement.commentaire ? " — " + paiement.commentaire : ""}`];
  }
  const cheques = paiement.cheques || [];
  if (cheques.length === 0) return ["⚠️ Paiement non renseigné"];
  if (cheques.length === 1) {
    const c = cheques[0];
    return [
      `Numéro de chèque : ${c.numero || "—"}`,
      `Montant : ${c.montant ? c.montant + "€" : "—"}${c.commentaire ? " — " + c.commentaire : ""}`,
    ];
  }
  return cheques.map((c, i) => `Chèque ${i + 1} — Numéro : ${c.numero || "—"} / Montant : ${c.montant ? c.montant + "€" : "—"}${c.commentaire ? " — " + c.commentaire : ""}`);
}

// ---------- Formulaire intervention ----------
async function openInterventionClientPicker() {
  const clients = await DB.listClients();
  if (clients.length === 0) { toast("Ajoute d'abord un client"); return openClientForm(); }
  openSheet(`
    <h2>Pour quel client ?</h2>
    <div class="form-row">
      <select id="f-client-pick" style="width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font-size:15px;background:var(--surface);color:var(--ink);">
        ${clients.map((c) => `<option value="${c.id}">${escapeHtml(clientFullName(c))}</option>`).join("")}
      </select>
    </div>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn">Annuler</button>
      <button class="btn-primary" id="next-btn">Continuer</button>
    </div>
  `);
  document.getElementById("cancel-btn").onclick = closeSheet;
  document.getElementById("next-btn").onclick = async () => {
    const client = await DB.getClient(document.getElementById("f-client-pick").value);
    openInterventionForm(client);
  };
}

async function openInterventionForm(client, existing) {
  const it = existing || {};
  const type = it.type || "entretien";
  const date = it.date || toISO(new Date());
  openSheet(`
    <h2>${existing ? "Modifier l'intervention" : "Nouvelle intervention"}</h2>
    <p style="color:var(--smoke);font-size:13px;margin:-8px 0 14px;">${escapeHtml(clientFullName(client))}</p>
    <div class="form-row"><label>Date</label><input type="date" id="f-date" value="${date}" /></div>
    <div class="form-row">
      <label>Type</label>
      <div class="pill-choice" id="f-type">
        <button type="button" data-val="entretien" class="${type === "entretien" ? "active type-entretien" : ""}">Entretien</button>
        <button type="button" data-val="depannage" class="${type === "depannage" ? "active type-depannage" : ""}">Dépannage</button>
      </div>
    </div>
    <div class="form-row"><label>Description</label><textarea id="f-desc">${escapeHtml(it.description || "")}</textarea></div>
    <div class="sheet-actions">
      <button class="btn-secondary" id="cancel-btn">Annuler</button>
      <button class="btn-primary" id="save-btn">Enregistrer</button>
    </div>
  `);

  let selType = type;
  document.querySelectorAll("#f-type button").forEach((b) => {
    b.onclick = () => {
      selType = b.dataset.val;
      document.querySelectorAll("#f-type button").forEach((x) => x.classList.remove("active", "type-entretien", "type-depannage"));
      b.classList.add("active", b.dataset.val === "entretien" ? "type-entretien" : "type-depannage");
    };
  });

  document.getElementById("cancel-btn").onclick = closeSheet;
  document.getElementById("save-btn").onclick = async () => {
    const item = {
      ...it,
      clientId: client.id,
      date: document.getElementById("f-date").value,
      type: selType,
      description: document.getElementById("f-desc").value.trim(),
    };
    await DB.saveIntervention(item);
    closeSheet();
    toast(existing ? "Intervention mise à jour" : "Intervention ajoutée");
    navigate("fiche", client.id);
  };
}

// ---------- Navigation onglets ----------
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.onclick = () => navigate(btn.dataset.view);
});

// ---------- Toast ----------
let toastTimer = null;
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}

// ---------- Photos (redimensionnement avant stockage) ----------
// Les photos sont stockées en base64 directement sur les fiches client/intervention,
// ce qui les inclut automatiquement dans la sauvegarde Drive comme le reste des
// données — mais ça veut dire qu'il faut les compresser en amont pour ne pas
// alourdir démesurément les sauvegardes.
function resizeImageToDataURL(file, maxDim = 1280, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Lecture du fichier impossible"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Image invalide"));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) { height = Math.round((height * maxDim) / width); width = maxDim; }
          else { width = Math.round((width * maxDim) / height); height = maxDim; }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function resizeImageFilesToDataURLs(fileList) {
  const files = Array.from(fileList || []);
  const results = [];
  for (const f of files) {
    try { results.push(await resizeImageToDataURL(f)); } catch (e) { /* fichier ignoré si illisible */ }
  }
  return results;
}

function photoGridHtml(photos, removable) {
  if (!photos || photos.length === 0) return "";
  return `<div class="photo-grid">${photos.map((src, i) => `
    <div class="photo-thumb" data-idx="${i}">
      <img src="${src}" alt="" />
    </div>
  `).join("")}</div>`;
}

// ---------- Échappement HTML ----------
function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}
function escapeAttr(str) { return escapeHtml(str); }

// ---------- Service worker (offline) ----------
const APP_FILES = ["./", "index.html", "style.css", "db.js", "geo.js", "drive.js", "calendar.js", "app.js", "manifest.json"];

// Mise à jour forcée : supprime le service worker et ses caches (pas les données), recharge
// chaque fichier depuis Internet en contournant le cache du navigateur, puis relance l'appli.
async function forceAppUpdate() {
  if (!navigator.onLine) { toast("Connexion Internet nécessaire"); return; }
  toast("Mise à jour en cours…");
  try {
    if ("serviceWorker" in navigator) {
      for (const reg of await navigator.serviceWorker.getRegistrations()) await reg.unregister();
    }
    if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
    await Promise.all(APP_FILES.map((f) => fetch(f, { cache: "reload" }).catch(() => {})));
  } catch (e) { /* on recharge quand même */ }
  location.replace(location.pathname + "?maj=" + Date.now());
}

if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  // Quand une nouvelle version prend la main, on recharge une fois pour l'afficher tout de suite.
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => { reg.update(); }).catch(() => {});
  });
}

// ---------- Thème (clair / sombre) ----------
async function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#241F19" : "#F4EFE3");
}
async function initTheme() {
  const theme = await DB.getParam("theme", "light");
  applyTheme(theme);
}

// ---------- Démarrage ----------
async function migratePeriodeNonPrecisee() {
  const done = await DB.getParam("migrationPeriodeApresmidi", false);
  if (done) return;
  const all = await DB.listRendezvous();
  for (const r of all) {
    if (!r.periode) {
      r.periode = "apres-midi";
      await DB.saveRendezvous(r);
    }
  }
  await DB.setParam("migrationPeriodeApresmidi", true);
  if (state.view === "agenda") refreshAgendaBody();
}

document.getElementById("brand-version").textContent = `v${APP_VERSION}`;
initTheme();
history.replaceState(historySnapshot(), "", "#accueil");
render();
maybeAutoCloudBackup();
maybeAutoCalendarSync();
maybeFridayReminder();
maybeStaleCalendarWarning();
migratePeriodeNonPrecisee();
