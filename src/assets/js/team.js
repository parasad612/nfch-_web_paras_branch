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
const MEDIA_COLLECTION = "galleryMedia";
const ADMIN_PANELS_PREF_KEY = "nfch_admin_panels_enabled";

const dom = {};
let activeIsAdmin = false;
let initialized = false;
let activeCategory = "mens";
let activeOverlayIndex = -1;
let editingPlayer = null;
let taggedMediaRenderToken = 0;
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

function areAdminPanelsEnabled() {
  try {
    const saved = localStorage.getItem(ADMIN_PANELS_PREF_KEY);
    if (saved === null) return true;
    return saved === "1";
  } catch {
    return true;
  }
}

function canShowAdminControls() {
  return activeIsAdmin && areAdminPanelsEnabled();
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
  dom.position = document.getElementById("teamPlayerPosition");
  dom.debutDate = document.getElementById("teamPlayerDebutDate");
  dom.caps = document.getElementById("teamPlayerCaps");
  dom.description = document.getElementById("teamPlayerDescription");
  dom.saveBtn = document.getElementById("teamPlayerSaveBtn");
  dom.saveMessage = document.getElementById("teamPlayerSaveMessage");
  dom.categoryInputs = Array.from(document.querySelectorAll('input[name="teamCategory"]'));
  dom.switchButtons = Array.from(document.querySelectorAll("[data-team-category]"));
  dom.switch = document.querySelector(".team-switch");
  dom.title = document.getElementById("teamActiveTitle");
  dom.overlay = document.getElementById("teamOverlay");
  dom.overlayImage = document.getElementById("teamOverlayImage");
  dom.overlayDock = document.getElementById("teamOverlayDock");
  dom.overlayName = document.getElementById("teamOverlayName");
  dom.overlayMeta = document.getElementById("teamOverlayMeta");
  dom.overlayCaps = document.getElementById("teamOverlayCaps");
  dom.overlayDebut = document.getElementById("teamOverlayDebut");
  dom.overlayJersey = document.getElementById("teamOverlayJersey");
  dom.overlayDescriptionBlock = document.getElementById("teamOverlayDescriptionBlock");
  dom.overlayDescription = document.getElementById("teamOverlayDescription");
  dom.overlayTaggedMediaBlock = document.getElementById("teamOverlayTaggedMediaBlock");
  dom.overlayTaggedMedia = document.getElementById("teamOverlayTaggedMedia");
  dom.overlayPrev = document.getElementById("teamOverlayPrev");
  dom.overlayNext = document.getElementById("teamOverlayNext");
  dom.overlayEdit = document.getElementById("teamOverlayEdit");
}

async function renderTaggedMediaForPlayer(playerId) {
  if (!dom.overlayTaggedMedia || !dom.overlayTaggedMediaBlock || !playerId) return;
  const currentToken = ++taggedMediaRenderToken;
  dom.overlayTaggedMedia.innerHTML = "";
  dom.overlayTaggedMediaBlock.hidden = true;
  try {
    const snapshot = await getDocs(query(collection(db, MEDIA_COLLECTION), orderBy("createdAt", "desc")));
    if (currentToken !== taggedMediaRenderToken) return;

    const rows = snapshot.docs
      .map((row) => ({ id: row.id, ...row.data() }))
      .filter((item) => Array.isArray(item.taggedPlayerIds) && item.taggedPlayerIds.includes(playerId));

    if (!rows.length) return;

    const fragment = document.createDocumentFragment();
    rows.forEach((item) => {
      const isVideo = item.mediaType === "youtube";
      const previewUrl = (isVideo ? item.thumbnailUrl || FALLBACK_IMAGE : item.imageUrl || "").trim();
      if (!previewUrl) return;

      const card = document.createElement("article");
      const trigger = document.createElement("button");
      const image = document.createElement("img");

      card.className = `gallery-card${isVideo ? " gallery-card--video" : ""} team-overlay__tagged-media-item`;
      trigger.className = "gallery-card__trigger";
      trigger.type = "button";
      trigger.setAttribute("aria-label", isVideo ? "Open tagged gallery video" : "Open tagged gallery photo");
      trigger.addEventListener("click", () => {
        document.dispatchEvent(new CustomEvent("open-gallery-media", {
          detail: { mediaId: item.id }
        }));
      });

      image.className = "gallery-card__image team-overlay__tagged-media-image";
      image.src = previewUrl;
      image.alt = isVideo ? "Tagged gallery video thumbnail" : "Tagged gallery photo";
      image.loading = "lazy";

      trigger.appendChild(image);
      card.appendChild(trigger);
      fragment.appendChild(card);
    });

    if (!fragment.childNodes.length) return;
    dom.overlayTaggedMedia.appendChild(fragment);
    dom.overlayTaggedMediaBlock.hidden = false;
  } catch (err) {
    console.error(err);
  }
}

function selectedCategory() {
  return dom.categoryInputs.find((input) => input.checked)?.value || "mens";
}

function resetForm() {
  if (dom.name) dom.name.value = "";
  if (dom.photo) dom.photo.value = "";
  if (dom.jerseyNr) dom.jerseyNr.value = "";
  if (dom.position) dom.position.value = "";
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

function updateSwitchButtons() {
  let activeButton = null;
  dom.switchButtons.forEach((button) => {
    const isActive = button.dataset.teamCategory === activeCategory;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
    if (isActive) activeButton = button;
  });

  if (dom.switch && activeButton) {
    dom.switch.style.setProperty("--switch-active-top", `${activeButton.offsetTop}px`);
    dom.switch.style.setProperty("--switch-active-height", `${activeButton.offsetHeight}px`);
  }
}

function currentPlayer() {
  return currentRows()[activeOverlayIndex] || null;
}

function warmImage(url) {
  if (!url) return;
  const image = new Image();
  image.src = url;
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
  if (!dom.title) return;
  setText(dom.title, TEAM_LABELS[activeCategory]);
  updateSwitchButtons();
  if (!rows.length) {
    activeOverlayIndex = -1;
    if (dom.overlayDock) dom.overlayDock.innerHTML = "";
    if (dom.overlayImage) dom.overlayImage.src = FALLBACK_IMAGE;
    setText(dom.overlayName, "No players yet");
    setText(dom.overlayCaps, "--");
    setText(dom.overlayDebut, "NO DATE");
    setText(dom.overlayJersey, "--");
    setText(dom.overlayDescription, "");
    if (dom.overlayDescriptionBlock) dom.overlayDescriptionBlock.hidden = true;
    if (dom.overlayTaggedMediaBlock) dom.overlayTaggedMediaBlock.hidden = true;
    if (dom.overlayTaggedMedia) dom.overlayTaggedMedia.innerHTML = "";
    if (dom.overlayPrev) dom.overlayPrev.disabled = true;
    if (dom.overlayNext) dom.overlayNext.disabled = true;
    return;
  }

  const index = activeOverlayIndex >= 0 && activeOverlayIndex < rows.length ? activeOverlayIndex : 0;
  warmImage(rows[index]?.photoUrl);
  showOverlayPlayer(index);
}

function showOverlayPlayer(index) {
  const rows = currentRows();
  const row = rows[index];
  if (!row) return;

  activeOverlayIndex = index;

  if (dom.overlayImage) {
    dom.overlayImage.src = row.photoUrl || FALLBACK_IMAGE;
    dom.overlayImage.alt = row.name ? `${row.name} photo` : "Player photo";
    dom.overlayImage.onerror = () => {
      dom.overlayImage.src = FALLBACK_IMAGE;
    };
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
  setText(dom.overlayMeta, row.position || "Position N/A");
  setText(dom.overlayCaps, Number.isFinite(row.caps) ? String(row.caps) : "00");
  setText(dom.overlayDebut, row.debutDate ? formatOverlayDate(row.debutDate) : "NO DATE");
  setText(dom.overlayJersey, row.jerseyNr !== undefined && row.jerseyNr !== null ? String(row.jerseyNr) : "--");
  setText(dom.overlayDescription, row.description || "");
  if (dom.overlayDescriptionBlock) {
    const hasDescription = Boolean(row.description && row.description.trim());
    dom.overlayDescriptionBlock.hidden = false;
    dom.overlay?.classList.toggle("has-description", hasDescription);
  }
  renderTaggedMediaForPlayer(row.id).catch(console.error);
  if (dom.overlayEdit) {
    const showAdminControls = canShowAdminControls();
    dom.overlayEdit.hidden = !showAdminControls;
    dom.overlayEdit.setAttribute("aria-hidden", showAdminControls ? "false" : "true");
  }

  if (dom.overlayPrev) dom.overlayPrev.disabled = rows.length <= 1;
  if (dom.overlayNext) dom.overlayNext.disabled = rows.length <= 1;
}

function moveOverlay(step) {
  const rows = currentRows();
  if (!rows.length || activeOverlayIndex < 0) return;
  const nextIndex = (activeOverlayIndex + step + rows.length) % rows.length;
  const overlayContent = dom.overlay?.querySelector(".team-overlay__content");
  if (!overlayContent) {
    showOverlayPlayer(nextIndex);
    return;
  }

  if (overlayContent.classList.contains("is-swapping")) return;
  overlayContent.classList.toggle("is-reverse", step < 0);
  overlayContent.classList.add("is-swapping");
  requestAnimationFrame(() => {
    showOverlayPlayer(nextIndex);
    requestAnimationFrame(() => {
      overlayContent.classList.remove("is-swapping");
    });
  });
}

function setActiveCategory(category) {
  if (!TEAM_COLLECTIONS[category]) return;
  activeCategory = category;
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
  if (dom.position) dom.position.value = row.position || "";
  if (dom.debutDate) dom.debutDate.value = row.debutDate || "";
  if (dom.caps) dom.caps.value = row.caps ?? "";
  if (dom.description) dom.description.value = row.description || "";
  if (dom.saveBtn) dom.saveBtn.textContent = "Update player";
  setText(dom.saveMessage, `Editing ${row.name || "player"}. Upload a new photo only if needed.`);

  document.querySelector(".team-admin-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  activeOverlayIndex = -1;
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
    setText(dom.saveMessage, `Could not remove player from ${TEAM_LABELS[category]}.`);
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
      setText(dom.saveMessage, `Could not load ${TEAM_LABELS[category]}.`);
    }
  }
}

async function loadAllTeams() {
  await Promise.all(Object.keys(TEAM_COLLECTIONS).map((category) => loadCategory(category)));
}

async function savePlayer() {
  if (!dom.saveBtn || !dom.saveMessage || !dom.name || !dom.photo || !dom.jerseyNr || !dom.position) return;

  const user = auth.currentUser;
  if (!user) return setText(dom.saveMessage, "Please log in to add players.");
  if (!activeIsAdmin) return setText(dom.saveMessage, "Only admins can add players.");

  const name = dom.name.value.trim();
  const file = dom.photo.files?.[0];
  const jerseyNrValue = dom.jerseyNr.value.trim();
  const position = dom.position.value.trim();
  const debutDate = dom.debutDate?.value || "";
  const capsValue = dom.caps?.value.trim() || "";
  const description = dom.description?.value.trim() || "";
  const category = selectedCategory();
  const collectionName = TEAM_COLLECTIONS[category];
  const isEditing = editingPlayer && editingPlayer.id && editingPlayer.category === category;

  if (!name) return setText(dom.saveMessage, "Name is required.");
  if (!file && !isEditing) return setText(dom.saveMessage, "Photo is required.");
  if (!jerseyNrValue) return setText(dom.saveMessage, "Jersey nr is required.");
  if (!position) return setText(dom.saveMessage, "Position is required.");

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
      position,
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
  dom.overlayEdit?.addEventListener("click", () => {
    startEditingPlayer(currentPlayer());
  });
  document.addEventListener("keydown", (event) => {
    if (activeOverlayIndex < 0) return;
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
