import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, deleteDoc, getDoc, getDocs, doc, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { uploadImageToCloudinary } from "./cloudinary";
import { confirmModal } from "./confirm-modal";

const ADMIN_COLLECTION = "admins";
const TEAM_COLLECTIONS = {
  mens: "mensTeamPlayers",
  womens: "womensTeamPlayers",
  veteran: "veteranTeamPlayers"
};
const TEAM_LABELS = {
  mens: "Mens Team",
  womens: "Womens Team",
  veteran: "Veteran"
};
const FALLBACK_IMAGE = "assets/img/logo_new.png";

const dom = {};
let activeIsAdmin = false;
let initialized = false;
let activeCategory = "mens";
let activeOverlayIndex = -1;
let editingPlayer = null;
const teamRows = {
  mens: [],
  womens: [],
  veteran: []
};

function pageName() {
  return (
    location.pathname
      .replace(/\/$/, "")
      .split("/")
      .pop()
      ?.replace(".html", "")
      .toLowerCase() || ""
  );
}

function setText(el, text) {
  if (el) el.textContent = text;
}

function formatOverlayDate(value) {
  if (!value) return "NO DATE";
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value.toUpperCase();

  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).replace(/ /g, " ").toUpperCase();
}

function cacheDom() {
  dom.name = document.getElementById("teamPlayerName");
  dom.photo = document.getElementById("teamPlayerPhoto");
  dom.jerseyNr = document.getElementById("teamPlayerJerseyNr");
  dom.debutDate = document.getElementById("teamPlayerDebutDate");
  dom.caps = document.getElementById("teamPlayerCaps");
  dom.description = document.getElementById("teamPlayerDescription");
  dom.saveBtn = document.getElementById("teamPlayerSaveBtn");
  dom.saveMessage = document.getElementById("teamPlayerSaveMessage");
  dom.template = document.getElementById("teamPlayerCardTemplate");
  dom.categoryInputs = Array.from(document.querySelectorAll('input[name="teamCategory"]'));
  dom.switchButtons = Array.from(document.querySelectorAll("[data-team-category]"));
  dom.list = document.getElementById("teamActiveList");
  dom.title = document.getElementById("teamActiveTitle");
  dom.overlay = document.getElementById("teamOverlay");
  dom.overlayImage = document.getElementById("teamOverlayImage");
  dom.overlayDock = document.getElementById("teamOverlayDock");
  dom.overlayName = document.getElementById("teamOverlayName");
  dom.overlayMeta = document.getElementById("teamOverlayMeta");
  dom.overlayCaps = document.getElementById("teamOverlayCaps");
  dom.overlayDebut = document.getElementById("teamOverlayDebut");
  dom.overlayJersey = document.getElementById("teamOverlayJersey");
  dom.overlayDescription = document.getElementById("teamOverlayDescription");
  dom.overlayPrev = document.getElementById("teamOverlayPrev");
  dom.overlayNext = document.getElementById("teamOverlayNext");
  dom.overlayEdit = document.getElementById("teamOverlayEdit");
  dom.overlayClose = Array.from(document.querySelectorAll("[data-team-close]"));
}

function selectedCategory() {
  return dom.categoryInputs.find((input) => input.checked)?.value || "mens";
}

function resetForm() {
  if (dom.name) dom.name.value = "";
  if (dom.photo) dom.photo.value = "";
  if (dom.jerseyNr) dom.jerseyNr.value = "";
  if (dom.debutDate) dom.debutDate.value = "";
  if (dom.caps) dom.caps.value = "";
  if (dom.description) dom.description.value = "";
  dom.categoryInputs.forEach((input) => {
    input.checked = input.value === "mens";
  });
  editingPlayer = null;
  if (dom.saveBtn) dom.saveBtn.textContent = "Save player";
}

function currentRows() {
  return teamRows[activeCategory] || [];
}

function playerMeta(row) {
  const parts = [];

  parts.push(TEAM_LABELS[activeCategory] || "NFCH");
  if (row.jerseyNr !== undefined && row.jerseyNr !== null) {
    parts.push(`No. ${row.jerseyNr}`);
  }

  return parts.join(" / ");
}

function updateSwitchButtons() {
  dom.switchButtons.forEach((button) => {
    const isActive = button.dataset.teamCategory === activeCategory;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
}

function currentPlayer() {
  return currentRows()[activeOverlayIndex] || null;
}

async function isAdminUser(uid) {
  if (!uid) return false;
  const adminDoc = await getDoc(doc(db, ADMIN_COLLECTION, uid));
  if (!adminDoc.exists()) return false;
  const data = adminDoc.data();
  return data?.role === "admin" && data?.active !== false;
}

function renderPlayers() {
  const rows = currentRows();
  if (!dom.list || !dom.title || !dom.template) return;

  dom.list.innerHTML = "";
  setText(dom.title, TEAM_LABELS[activeCategory]);
  updateSwitchButtons();
  if (!rows.length) {
    return;
  }

  const fragment = document.createDocumentFragment();
  rows.forEach((row, index) => {
    const card = dom.template.content.firstElementChild.cloneNode(true);
    const openBtn = card.querySelector(".team-player-open");
    const image = card.querySelector(".team-player-photo");
    const name = card.querySelector(".team-player-name");
    const jersey = card.querySelector(".team-player-jersey");
    const debut = card.querySelector(".team-player-debut");
    const caps = card.querySelector(".team-player-caps");
    const description = card.querySelector(".team-player-description");
    const removeBtn = card.querySelector(".team-player-remove");

    if (image) {
      image.src = row.photoUrl || FALLBACK_IMAGE;
      image.alt = row.name ? `${row.name} photo` : "Player photo";
    }
    setText(name, row.name || "Unnamed player");
    setText(jersey, row.jerseyNr !== undefined && row.jerseyNr !== null ? `Jersey ${row.jerseyNr}` : "");
    setText(debut, row.debutDate ? `Debut ${row.debutDate}` : "");
    setText(caps, Number.isFinite(row.caps) ? `${row.caps} caps` : "");
    setText(description, row.description || "");
    openBtn?.addEventListener("click", () => openOverlay(index));

    if (removeBtn) {
      if (activeIsAdmin) {
        removeBtn.hidden = false;
        removeBtn.removeAttribute("aria-hidden");
        removeBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          removePlayer(activeCategory, row.id, row.name, removeBtn).catch(console.error);
        });
      } else {
        removeBtn.hidden = true;
        removeBtn.setAttribute("aria-hidden", "true");
      }
    }
    fragment.appendChild(card);
  });

  dom.list.appendChild(fragment);
  setText(dom.message, `${rows.length} player(s)`);
}

function showOverlayPlayer(index) {
  const rows = currentRows();
  const row = rows[index];
  if (!row || !dom.overlay) return;

  activeOverlayIndex = index;
  dom.overlay.hidden = false;
  dom.overlay.setAttribute("aria-hidden", "false");
  document.body.classList.add("team-overlay-open");

  if (dom.overlayImage) {
    dom.overlayImage.src = row.photoUrl || FALLBACK_IMAGE;
    dom.overlayImage.alt = row.name ? `${row.name} photo` : "Player photo";
  }
  if (dom.overlayDock) {
    dom.overlayDock.innerHTML = "";
    const fragment = document.createDocumentFragment();
    rows.forEach((player, playerIndex) => {
      const button = document.createElement("button");
      const image = document.createElement("img");
      const label = document.createElement("span");

      button.type = "button";
      button.className = "team-overlay__dock-item";
      if (playerIndex === index) button.classList.add("is-active");
      button.setAttribute("aria-label", player.name || `Player ${playerIndex + 1}`);

      image.className = "team-overlay__dock-photo";
      image.src = player.photoUrl || FALLBACK_IMAGE;
      image.alt = "";

      label.className = "team-overlay__dock-label";
      label.textContent = player.name || "Player";

      button.appendChild(image);
      button.appendChild(label);
      button.addEventListener("click", () => {
        if (playerIndex !== activeOverlayIndex) showOverlayPlayer(playerIndex);
      });
      fragment.appendChild(button);
    });
    dom.overlayDock.appendChild(fragment);
  }

  setText(dom.overlayName, row.name || "Unnamed player");
  setText(dom.overlayMeta, playerMeta(row));
  setText(dom.overlayCaps, Number.isFinite(row.caps) ? String(row.caps) : "00");
  setText(dom.overlayDebut, row.debutDate ? formatOverlayDate(row.debutDate) : "NO DATE");
  setText(dom.overlayJersey, row.jerseyNr !== undefined && row.jerseyNr !== null ? String(row.jerseyNr) : "--");
  setText(dom.overlayDescription, row.description || "");
  if (dom.overlayEdit) {
    dom.overlayEdit.hidden = !activeIsAdmin;
    dom.overlayEdit.setAttribute("aria-hidden", activeIsAdmin ? "false" : "true");
  }

  if (dom.overlayPrev) dom.overlayPrev.disabled = rows.length <= 1;
  if (dom.overlayNext) dom.overlayNext.disabled = rows.length <= 1;
}

function openOverlay(index) {
  showOverlayPlayer(index);
}

function closeOverlay() {
  if (!dom.overlay) return;
  activeOverlayIndex = -1;
  dom.overlay.hidden = true;
  dom.overlay.setAttribute("aria-hidden", "true");
  document.body.classList.remove("team-overlay-open");
}

function moveOverlay(step) {
  const rows = currentRows();
  if (!rows.length || activeOverlayIndex < 0) return;
  const nextIndex = (activeOverlayIndex + step + rows.length) % rows.length;
  const distance = Math.sign(step) || 1;
  const animatedEls = [
    dom.overlay?.querySelector(".team-overlay__image"),
    dom.overlay?.querySelector(".team-overlay__info")
  ].filter(Boolean);

  if (!animatedEls.length || animatedEls.some((el) => typeof el.animate !== "function")) {
    showOverlayPlayer(nextIndex);
    return;
  }

  Promise.all(
    animatedEls.map((el) =>
      el.animate(
        [
          { transform: "translateX(0)", opacity: 1 },
          { transform: `translateX(${-distance * 48}px)`, opacity: 0.55 }
        ],
        { duration: 170, easing: "ease-in" }
      ).finished.catch(() => undefined)
    )
  ).finally(() => {
    showOverlayPlayer(nextIndex);
    animatedEls.forEach((el) => {
      el.animate(
      [
          { transform: `translateX(${distance * 48}px)`, opacity: 0.55 },
          { transform: "translateX(0)", opacity: 1 }
        ],
        { duration: 260, easing: "cubic-bezier(.22,1,.36,1)" }
      );
    });
  });
}

function setActiveCategory(category) {
  if (!TEAM_COLLECTIONS[category]) return;
  activeCategory = category;
  closeOverlay();
  renderPlayers();
}

function startEditingPlayer(row) {
  if (!row || !activeIsAdmin) return;

  editingPlayer = {
    category: activeCategory,
    id: row.id,
    photoUrl: row.photoUrl || ""
  };

  dom.categoryInputs.forEach((input) => {
    input.checked = input.value === activeCategory;
  });
  if (dom.name) dom.name.value = row.name || "";
  if (dom.photo) dom.photo.value = "";
  if (dom.jerseyNr) dom.jerseyNr.value = row.jerseyNr ?? "";
  if (dom.debutDate) dom.debutDate.value = row.debutDate || "";
  if (dom.caps) dom.caps.value = row.caps ?? "";
  if (dom.description) dom.description.value = row.description || "";
  if (dom.saveBtn) dom.saveBtn.textContent = "Update player";
  setText(dom.saveMessage, `Editing ${row.name || "player"}. Upload a new photo only if needed.`);

  document.querySelector(".team-admin-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  closeOverlay();
}

async function removePlayer(category, playerId, playerName, buttonEl) {
  const collectionName = TEAM_COLLECTIONS[category];
  if (!collectionName || !activeIsAdmin) return;

  const confirmed = await confirmModal({
    title: "Remove player",
    message: `Are you sure you want to remove ${playerName || "this player"}?`,
    confirmLabel: "Remove player"
  });
  if (!confirmed) return;

  if (buttonEl) buttonEl.disabled = true;
  try {
    await deleteDoc(doc(db, collectionName, playerId));
    await loadCategory(category);
  } catch (err) {
    console.error(err);
    setText(dom.message, `Could not remove player from ${TEAM_LABELS[category]}.`);
    if (buttonEl) buttonEl.disabled = false;
  }
}

async function loadCategory(category) {
  const collectionName = TEAM_COLLECTIONS[category];
  if (!collectionName) return;

  try {
    const snapshot = await getDocs(query(collection(db, collectionName), orderBy("jerseyNr", "asc")));
    teamRows[category] = snapshot.docs.map((playerDoc) => ({
      id: playerDoc.id,
      ...playerDoc.data()
    }));
    if (category === activeCategory) {
      renderPlayers();
    }
  } catch (err) {
    console.error(err);
    if (category === activeCategory) {
      setText(dom.message, `Could not load ${TEAM_LABELS[category]}.`);
    }
  }
}

async function loadAllTeams() {
  await Promise.all(Object.keys(TEAM_COLLECTIONS).map((category) => loadCategory(category)));
}

async function savePlayer() {
  if (!dom.saveBtn || !dom.saveMessage || !dom.name || !dom.photo || !dom.jerseyNr) return;

  const user = auth.currentUser;
  if (!user) return setText(dom.saveMessage, "Please log in to add players.");
  if (!activeIsAdmin) return setText(dom.saveMessage, "Only admins can add players.");

  const name = dom.name.value.trim();
  const file = dom.photo.files?.[0];
  const jerseyNrValue = dom.jerseyNr.value.trim();
  const debutDate = dom.debutDate?.value || "";
  const capsValue = dom.caps?.value.trim() || "";
  const description = dom.description?.value.trim() || "";
  const category = selectedCategory();
  const collectionName = TEAM_COLLECTIONS[category];
  const isEditing = editingPlayer && editingPlayer.id && editingPlayer.category === category;

  if (!name) return setText(dom.saveMessage, "Name is required.");
  if (!file && !isEditing) return setText(dom.saveMessage, "Photo is required.");
  if (!jerseyNrValue) return setText(dom.saveMessage, "Jersey nr is required.");

  const jerseyNr = Number.parseInt(jerseyNrValue, 10);
  if (!Number.isInteger(jerseyNr) || jerseyNr < 0) {
    return setText(dom.saveMessage, "Jersey nr must be a valid number.");
  }

  let caps = null;
  if (capsValue) {
    caps = Number.parseInt(capsValue, 10);
    if (!Number.isInteger(caps) || caps < 0) {
      return setText(dom.saveMessage, "Caps must be a valid number.");
    }
  }

  dom.saveBtn.disabled = true;
  setText(dom.saveMessage, `${isEditing ? "Updating" : "Saving"} player in ${TEAM_LABELS[category]}...`);

  try {
    const payload = {
      name,
      jerseyNr,
      authorUid: user.uid,
      authorName: user.displayName || user.email || "Admin"
    };

    if (file) {
      payload.photoUrl = await uploadImageToCloudinary(file);
    } else if (isEditing && editingPlayer?.photoUrl) {
      payload.photoUrl = editingPlayer.photoUrl;
    }

    if (debutDate) payload.debutDate = debutDate;
    else payload.debutDate = "";
    if (caps !== null) payload.caps = caps;
    else payload.caps = null;
    if (description) payload.description = description;
    else payload.description = "";

    if (isEditing) {
      await updateDoc(doc(db, collectionName, editingPlayer.id), payload);
    } else {
      payload.createdAt = serverTimestamp();
      await addDoc(collection(db, collectionName), payload);
    }

    resetForm();
    setText(dom.saveMessage, `Player ${isEditing ? "updated" : "saved"} in ${TEAM_LABELS[category]}.`);
    await loadCategory(category);
  } catch (err) {
    console.error(err);
    setText(dom.saveMessage, "Could not save player.");
  } finally {
    dom.saveBtn.disabled = false;
  }
}

async function syncAuthState() {
  activeIsAdmin = await isAdminUser(auth.currentUser?.uid);
  await loadAllTeams();
}

function bindEvents() {
  dom.saveBtn?.addEventListener("click", savePlayer);
  dom.switchButtons.forEach((button) => {
    button.addEventListener("click", () => setActiveCategory(button.dataset.teamCategory));
  });
  dom.overlayPrev?.addEventListener("click", () => moveOverlay(-1));
  dom.overlayNext?.addEventListener("click", () => moveOverlay(1));
  dom.overlayClose.forEach((button) => {
    button.addEventListener("click", closeOverlay);
  });
  dom.overlayEdit?.addEventListener("click", () => {
    startEditingPlayer(currentPlayer());
  });
  document.addEventListener("keydown", (event) => {
    if (dom.overlay?.hidden) return;
    if (event.key === "Escape") closeOverlay();
    if (event.key === "ArrowLeft") moveOverlay(-1);
    if (event.key === "ArrowRight") moveOverlay(1);
  });
  onAuthStateChanged(auth, () => {
    syncAuthState().catch(console.error);
  });
}

function initTeam() {
  if (initialized) return;
  if (pageName() !== "team") return;
  initialized = true;
  cacheDom();
  bindEvents();
  syncAuthState().catch(console.error);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initTeam);
} else {
  initTeam();
}
