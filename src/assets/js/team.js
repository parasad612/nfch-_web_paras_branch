import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, deleteDoc, getDoc, getDocs, doc, orderBy, query, serverTimestamp } from "firebase/firestore";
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

  dom.lists = {
    mens: document.getElementById("teamMensList"),
    womens: document.getElementById("teamWomensList"),
    veteran: document.getElementById("teamVeteranList")
  };

  dom.messages = {
    mens: document.getElementById("teamMensMessage"),
    womens: document.getElementById("teamWomensMessage"),
    veteran: document.getElementById("teamVeteranMessage")
  };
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
}

async function isAdminUser(uid) {
  if (!uid) return false;
  const adminDoc = await getDoc(doc(db, ADMIN_COLLECTION, uid));
  if (!adminDoc.exists()) return false;
  const data = adminDoc.data();
  return data?.role === "admin" && data?.active !== false;
}

function renderPlayers(category, rows) {
  const listEl = dom.lists[category];
  const messageEl = dom.messages[category];
  if (!listEl || !messageEl || !dom.template) return;

  listEl.innerHTML = "";
  if (!rows.length) {
    setText(messageEl, `No players in ${TEAM_LABELS[category]} yet.`);
    return;
  }

  const fragment = document.createDocumentFragment();
  rows.forEach((row) => {
    const card = dom.template.content.firstElementChild.cloneNode(true);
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
    setText(jersey, `Jersey nr: ${row.jerseyNr ?? "-"}`);
    setText(debut, row.debutDate ? `Debut date: ${row.debutDate}` : "");
    setText(caps, Number.isFinite(row.caps) ? `Caps: ${row.caps}` : "");
    setText(description, row.description || "");

    if (removeBtn) {
      if (activeIsAdmin) {
        removeBtn.hidden = false;
        removeBtn.removeAttribute("aria-hidden");
        removeBtn.addEventListener("click", () => {
          removePlayer(category, row.id, row.name, removeBtn).catch(console.error);
        });
      } else {
        removeBtn.hidden = true;
        removeBtn.setAttribute("aria-hidden", "true");
      }
    }
    fragment.appendChild(card);
  });

  listEl.appendChild(fragment);
  setText(messageEl, `${rows.length} player(s)`);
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
    setText(dom.messages[category], `Could not remove player from ${TEAM_LABELS[category]}.`);
    if (buttonEl) buttonEl.disabled = false;
  }
}

async function loadCategory(category) {
  const collectionName = TEAM_COLLECTIONS[category];
  if (!collectionName) return;

  try {
    const snapshot = await getDocs(query(collection(db, collectionName), orderBy("jerseyNr", "asc")));
    renderPlayers(
      category,
      snapshot.docs.map((playerDoc) => ({
        id: playerDoc.id,
        ...playerDoc.data()
      }))
    );
  } catch (err) {
    console.error(err);
    setText(dom.messages[category], `Could not load ${TEAM_LABELS[category]}.`);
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

  if (!name) return setText(dom.saveMessage, "Name is required.");
  if (!file) return setText(dom.saveMessage, "Photo is required.");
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
  setText(dom.saveMessage, `Saving player to ${TEAM_LABELS[category]}...`);

  try {
    const photoUrl = await uploadImageToCloudinary(file);
    const payload = {
      name,
      photoUrl,
      jerseyNr,
      authorUid: user.uid,
      authorName: user.displayName || user.email || "Admin",
      createdAt: serverTimestamp()
    };

    if (debutDate) payload.debutDate = debutDate;
    if (caps !== null) payload.caps = caps;
    if (description) payload.description = description;

    await addDoc(collection(db, collectionName), payload);
    resetForm();
    setText(dom.saveMessage, `Player saved to ${TEAM_LABELS[category]}.`);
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
