import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc
} from "firebase/firestore";
import { uploadImageToCloudinary } from "./cloudinary";
import { confirmModal } from "./confirm-modal";
import {
  beginCommentSubmit,
  buildCommentDedupeId,
  buildCommentGuardKey,
  endCommentSubmit,
  formatReactionDate,
  markRecentCommentSubmit,
  refreshReactionLikes,
  renderReactionComments,
  setReactionInteractionState,
  setReactionMessage as setPanelMessage
} from "./reaction-panel-utils";

const ADMIN_COLLECTION = "admins";
const MEDIA_COLLECTION = "galleryMedia";
const TEAM_COLLECTIONS = {
  mens: "mensTeamPlayers",
  womens: "womensTeamPlayers",
  veteran: "veteranTeamPlayers"
};
const TEAM_LABELS = {
  mens: "Mens",
  womens: "Womens",
  veteran: "Veteran"
};
const FALLBACK_IMAGE = "assets/img/logo_new.png";
const ADMIN_PANELS_PREF_KEY = "nfch_admin_panels_enabled";

const dom = {};
let activeMediaId = "";
let activeMediaIndex = -1;
let activeIsAdmin = false;
let initialized = false;
let galleryItems = [];
const playerIndex = new Map();

function pageName() {
  return (
    location.pathname
      .replace(/\/$/, "")
      .split("/")
      .pop()
      ?.toLowerCase() || ""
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

async function isAdminUser(uid) {
  if (!uid) return false;
  const adminDoc = await getDoc(doc(db, ADMIN_COLLECTION, uid));
  if (!adminDoc.exists()) return false;
  const data = adminDoc.data();
  return data?.role === "admin" && data?.active !== false;
}

function cacheDom() {
  dom.list = document.getElementById("galleryMediaList");
  dom.listMessage = document.getElementById("galleryMediaMessage");
  dom.template = document.getElementById("galleryCardTemplate");

  dom.uploadBtn = document.getElementById("galleryUploadBtn");
  dom.uploadMessage = document.getElementById("galleryUploadMessage");
  dom.uploadFile = document.getElementById("galleryFile");
  dom.uploadYoutubeUrl = document.getElementById("galleryYoutubeUrl");
  dom.uploadTaggedPlayers = document.getElementById("galleryTaggedPlayers");

  dom.modal = document.getElementById("galleryModal");
  dom.modalImage = document.getElementById("galleryModalImage");
  dom.modalVideo = document.getElementById("galleryModalVideo");
  dom.modalTitle = document.getElementById("galleryModalTitle");
  dom.modalMeta = document.getElementById("galleryModalMeta");
  dom.modalTags = document.getElementById("galleryModalTags");
  dom.modalClose = document.getElementById("galleryModalCloseBtn");
  dom.modalRemove = document.getElementById("galleryModalRemoveBtn");
  dom.modalPrev = document.getElementById("galleryModalPrevBtn");
  dom.modalNext = document.getElementById("galleryModalNextBtn");

  dom.likeBtn = document.getElementById("galleryLikeBtn");
  dom.likeLabel = document.getElementById("galleryLikeLabel");
  dom.likeCount = document.getElementById("galleryLikeCount");
  dom.reactionMessage = document.getElementById("galleryReactionMessage");
  dom.loginHint = document.getElementById("galleryLoginHint");
  dom.comments = document.getElementById("galleryComments");
  dom.commentInput = document.getElementById("galleryCommentInput");
  dom.commentBtn = document.getElementById("galleryCommentBtn");
}

function setReactionMessage(text, isError = false) {
  setPanelMessage(dom.reactionMessage, text, isError);
}

function selectedTaggedPlayerIds() {
  if (!dom.uploadTaggedPlayers) return [];
  return Array.from(dom.uploadTaggedPlayers.selectedOptions)
    .map((opt) => opt.value)
    .filter(Boolean);
}

async function loadPlayersForTagging() {
  playerIndex.clear();
  const tasks = Object.entries(TEAM_COLLECTIONS).map(async ([category, collectionName]) => {
    const snapshot = await getDocs(collection(db, collectionName));
    snapshot.forEach((row) => {
      const data = row.data() || {};
      const name = (data.name || "").trim() || "Unnamed player";
      playerIndex.set(row.id, {
        id: row.id,
        name,
        category,
        label: `${name} (${TEAM_LABELS[category] || category})`
      });
    });
  });
  await Promise.all(tasks);

  if (!dom.uploadTaggedPlayers) return;
  const selected = new Set(selectedTaggedPlayerIds());
  dom.uploadTaggedPlayers.innerHTML = "";
  const fragment = document.createDocumentFragment();
  Array.from(playerIndex.values())
    .sort((a, b) => a.name.localeCompare(b.name, "en"))
    .forEach((player) => {
      const option = document.createElement("option");
      option.value = player.id;
      option.textContent = player.label;
      option.selected = selected.has(player.id);
      fragment.appendChild(option);
    });
  dom.uploadTaggedPlayers.appendChild(fragment);
}

function getYouTubeVideoId(rawUrl) {
  if (!rawUrl) return "";
  try {
    const url = new URL(rawUrl.trim());
    const host = url.hostname.replace(/^www\./, "");

    if (host === "youtu.be") return url.pathname.split("/").filter(Boolean)[0] || "";
    if (host === "youtube.com" || host === "m.youtube.com") {
      if (url.pathname === "/watch") return url.searchParams.get("v") || "";
      if (url.pathname.startsWith("/shorts/")) return url.pathname.split("/")[2] || "";
      if (url.pathname.startsWith("/embed/")) return url.pathname.split("/")[2] || "";
    }
    return "";
  } catch {
    return "";
  }
}

function getYouTubeData(rawUrl) {
  const videoId = getYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  return {
    mediaType: "youtube",
    videoId,
    videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
    videoEmbedUrl: `https://www.youtube.com/embed/${videoId}`,
    thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
  };
}

async function refreshLikes(mediaId) {
  await refreshReactionLikes({
    db,
    rootCollection: MEDIA_COLLECTION,
    itemId: mediaId,
    likeBtn: dom.likeBtn,
    likeLabel: dom.likeLabel,
    likeCount: dom.likeCount,
    currentUser: auth.currentUser
  });
}

async function loadComments(mediaId) {
  if (!dom.comments) return;
  const commentsQuery = query(collection(db, MEDIA_COLLECTION, mediaId, "comments"), orderBy("createdAt", "desc"));
  const snapshot = await getDocs(commentsQuery);
  renderReactionComments({
    commentsEl: dom.comments,
    rows: snapshot.docs,
    canDelete: canShowAdminControls(),
    onRemove: async ({ rowId, removeBtn }) => {
      const confirmed = await confirmModal({
        title: "Remove comment",
        message: "Are you sure you want to remove this comment?",
        confirmLabel: "Remove comment"
      });
      if (!confirmed) return;
      removeBtn.disabled = true;
      try {
        await deleteDoc(doc(db, MEDIA_COLLECTION, mediaId, "comments", rowId));
        await loadComments(mediaId);
      } catch (err) {
        console.error(err);
        setReactionMessage("Could not remove comment.", true);
        removeBtn.disabled = false;
      }
    }
  });
}

async function wireModalActions(mediaId) {
  const canInteract = !!auth.currentUser;
  setReactionInteractionState(
    {
      likeBtn: dom.likeBtn,
      commentBtn: dom.commentBtn,
      commentInput: dom.commentInput,
      loginHint: dom.loginHint
    },
    canInteract
  );
  setReactionMessage(canInteract ? "" : "Log in to leave a like or comment.");

  await Promise.all([refreshLikes(mediaId), loadComments(mediaId)]);

  if (dom.likeBtn) {
    dom.likeBtn.onclick = async () => {
      const user = auth.currentUser;
      if (!user) return setReactionMessage("Log in to leave a like or comment.", true);
      dom.likeBtn.disabled = true;
      try {
        const likeRef = doc(db, MEDIA_COLLECTION, mediaId, "likes", user.uid);
        if (dom.likeBtn.classList.contains("is-liked")) await deleteDoc(likeRef);
        else await setDoc(likeRef, { uid: user.uid, createdAt: serverTimestamp() });
        await refreshLikes(mediaId);
      } catch (err) {
        console.error(err);
        setReactionMessage("Could not update like.", true);
      } finally {
        dom.likeBtn.disabled = false;
      }
    };
  }

  if (dom.commentBtn && dom.commentInput) {
    dom.commentBtn.onclick = async () => {
      if (dom.commentBtn.disabled || dom.commentBtn.dataset.busy === "1") return;
      const user = auth.currentUser;
      if (!user) return setReactionMessage("Log in to leave a like or comment.", true);
      const text = dom.commentInput.value.trim();
      if (!text) return setReactionMessage("Please write a comment first.", true);
      const guardKey = buildCommentGuardKey(`gallery:${mediaId}`, user.uid, text);
      if (!beginCommentSubmit(guardKey)) {
        setReactionMessage("Comment already posted just now.");
        return;
      }

      dom.commentBtn.disabled = true;
      dom.commentBtn.dataset.busy = "1";
      try {
        const dedupeId = buildCommentDedupeId(mediaId, user.uid, text);
        const commentRef = doc(db, MEDIA_COLLECTION, mediaId, "comments", dedupeId);
        const existing = await getDoc(commentRef);
        if (existing.exists()) {
          markRecentCommentSubmit(guardKey);
          setReactionMessage("Comment already posted just now.");
          return;
        }

        await setDoc(commentRef, {
          uid: user.uid,
          authorName: user.displayName || user.email || "User",
          text,
          createdAt: serverTimestamp()
        });
        markRecentCommentSubmit(guardKey);
        dom.commentInput.value = "";
        await loadComments(mediaId);
        setReactionMessage("Comment posted.");
      } catch (err) {
        console.error(err);
        if (err?.code === "permission-denied") {
          markRecentCommentSubmit(guardKey);
          await loadComments(mediaId);
          setReactionMessage("Comment already posted just now.");
        } else {
          setReactionMessage("Could not post comment.", true);
        }
      } finally {
        endCommentSubmit(guardKey);
        dom.commentBtn.disabled = !auth.currentUser;
        delete dom.commentBtn.dataset.busy;
      }
    };
  }
}

function openModal() {
  if (!dom.modal) return;
  dom.modal.hidden = false;
  dom.modal.setAttribute("aria-hidden", "false");
  requestAnimationFrame(() => dom.modal.classList.add("is-open"));
}

function closeModal() {
  if (!dom.modal) return;
  dom.modal.classList.remove("is-open");
  dom.modal.setAttribute("aria-hidden", "true");
  activeMediaId = "";
  if (dom.modalVideo) dom.modalVideo.src = "";
  dom.modal.addEventListener("transitionend", () => (dom.modal.hidden = true), { once: true });
}

async function openMediaModal(mediaId) {
  const itemIndex = galleryItems.findIndex((item) => item.id === mediaId);
  const mediaDoc = itemIndex >= 0 ? null : await getDoc(doc(db, MEDIA_COLLECTION, mediaId));
  const data = itemIndex >= 0 ? galleryItems[itemIndex] : mediaDoc?.exists() ? { id: mediaId, ...mediaDoc.data() } : null;
  if (!data || !dom.modalImage || !dom.modalVideo || !dom.modalMeta || !dom.modalRemove) return;

  activeMediaId = mediaId;
  activeMediaIndex = itemIndex;
  const imageUrl = (data?.imageUrl || "").trim();
  const videoUrl = (data?.videoEmbedUrl || "").trim();
  const showVideo = data?.mediaType === "youtube" && !!videoUrl;
  const showImage = !showVideo && !!imageUrl;

  dom.modalVideo.hidden = !showVideo;
  dom.modalVideo.setAttribute("aria-hidden", showVideo ? "false" : "true");
  dom.modalVideo.style.display = showVideo ? "block" : "none";
  dom.modalVideo.src = showVideo ? videoUrl : "";

  dom.modalImage.hidden = !showImage;
  dom.modalImage.setAttribute("aria-hidden", showImage ? "false" : "true");
  dom.modalImage.style.display = showImage ? "block" : "none";
  dom.modalImage.src = showImage ? imageUrl : "";
  dom.modalImage.alt = "Gallery photo";

  setText(dom.modalTitle, showVideo ? "Video" : showImage ? "Photo" : "Media");
  setText(dom.modalMeta, `Uploaded ${formatReactionDate(data?.createdAt)} by ${data?.authorName || "Admin"}`);
  if (dom.modalTags) {
    const tagIds = Array.isArray(data?.taggedPlayerIds) ? data.taggedPlayerIds : [];
    const tags = tagIds
      .map((id) => playerIndex.get(id)?.name || "")
      .filter(Boolean);
    setText(dom.modalTags, tags.length ? `Tagged: ${tags.join(", ")}` : "");
    dom.modalTags.hidden = !tags.length;
  }
  if (dom.modalPrev) dom.modalPrev.disabled = galleryItems.length <= 1;
  if (dom.modalNext) dom.modalNext.disabled = galleryItems.length <= 1;

  if (canShowAdminControls()) {
    dom.modalRemove.hidden = false;
    dom.modalRemove.removeAttribute("aria-hidden");
    dom.modalRemove.onclick = async () => {
      const confirmed = await confirmModal({
        title: "Remove media",
        message: "Are you sure you want to remove this media?",
        confirmLabel: "Remove media"
      });
      if (!confirmed) return;
      dom.modalRemove.disabled = true;
      try {
        await deleteDoc(doc(db, MEDIA_COLLECTION, mediaId));
        closeModal();
        await loadGallery();
      } catch (err) {
        console.error(err);
        setReactionMessage("Could not remove media.", true);
      } finally {
        dom.modalRemove.disabled = false;
      }
    };
  } else {
    dom.modalRemove.hidden = true;
    dom.modalRemove.setAttribute("aria-hidden", "true");
    dom.modalRemove.onclick = null;
  }

  openModal();
  await wireModalActions(mediaId);
}

function renderGallery(items) {
  if (!dom.list || !dom.template || !dom.listMessage) return;
  const visibleItems = items.filter((item) => {
    const isVideo = item.mediaType === "youtube";
    const previewUrl = (isVideo ? item.thumbnailUrl || FALLBACK_IMAGE : item.imageUrl || "").trim();
    return !!previewUrl;
  });
  dom.list.innerHTML = "";
  if (!visibleItems.length) {
    setText(dom.listMessage, "No media available yet.");
    return;
  }

  const fragment = document.createDocumentFragment();
  visibleItems.forEach((item) => {
    const isVideo = item.mediaType === "youtube";
    const previewUrl = (isVideo ? item.thumbnailUrl || FALLBACK_IMAGE : item.imageUrl || "").trim();

    const card = dom.template.content.firstElementChild.cloneNode(true);
    const trigger = card.querySelector(".gallery-card__trigger");
    const image = card.querySelector(".gallery-card__image");
    if (image) {
      image.src = previewUrl;
      image.alt = isVideo ? "Gallery video thumbnail" : "Gallery photo";
    }
    card.classList.toggle("gallery-card--video", isVideo);
    trigger?.addEventListener("click", () => openMediaModal(item.id).catch(console.error));
    fragment.appendChild(card);
  });

  dom.list.appendChild(fragment);
  setText(dom.listMessage, `${visibleItems.length} item(s)`);
}

function stepMedia(step) {
  if (galleryItems.length <= 1) return;
  const currentIndex = activeMediaIndex >= 0 ? activeMediaIndex : galleryItems.findIndex((item) => item.id === activeMediaId);
  if (currentIndex < 0) return;
  const nextIndex = (currentIndex + step + galleryItems.length) % galleryItems.length;
  openMediaModal(galleryItems[nextIndex].id).catch(console.error);
}

async function loadGallery() {
  try {
    const q = query(collection(db, MEDIA_COLLECTION), orderBy("createdAt", "desc"));
    const snapshot = await getDocs(q);
    galleryItems = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderGallery(galleryItems);
  } catch (err) {
    console.error(err);
    setText(dom.listMessage, "Could not load gallery media.");
  }
}

async function uploadPhoto() {
  if (!dom.uploadBtn || !dom.uploadFile || !dom.uploadMessage || !dom.uploadYoutubeUrl) return;
  const user = auth.currentUser;
  if (!user) return setText(dom.uploadMessage, "Please log in to upload media.");
  if (!activeIsAdmin) return setText(dom.uploadMessage, "Only admins can upload media.");
  const file = dom.uploadFile.files?.[0];
  const youtubeUrl = dom.uploadYoutubeUrl.value.trim();
  const taggedPlayerIds = selectedTaggedPlayerIds();
  if (!file && !youtubeUrl) return setText(dom.uploadMessage, "Add a photo file or a YouTube URL.");
  if (file && youtubeUrl) return setText(dom.uploadMessage, "Use either photo upload or YouTube URL, not both.");

  dom.uploadBtn.disabled = true;
  setText(dom.uploadMessage, "Publishing media...");
  try {
    if (file) {
      const imageUrl = await uploadImageToCloudinary(file);
      await addDoc(collection(db, MEDIA_COLLECTION), {
        mediaType: "image",
        imageUrl,
        taggedPlayerIds,
        authorUid: user.uid,
        authorName: user.displayName || user.email || "Admin",
        createdAt: serverTimestamp()
      });
      setText(dom.uploadMessage, "Photo uploaded.");
    } else {
      const videoData = getYouTubeData(youtubeUrl);
      if (!videoData) return setText(dom.uploadMessage, "Enter a valid YouTube video URL.");
      await addDoc(collection(db, MEDIA_COLLECTION), {
        ...videoData,
        taggedPlayerIds,
        authorUid: user.uid,
        authorName: user.displayName || user.email || "Admin",
        createdAt: serverTimestamp()
      });
      setText(dom.uploadMessage, "YouTube video added.");
    }

    dom.uploadFile.value = "";
    dom.uploadYoutubeUrl.value = "";
    if (dom.uploadTaggedPlayers) {
      Array.from(dom.uploadTaggedPlayers.options).forEach((opt) => {
        opt.selected = false;
      });
    }
    await loadGallery();
  } catch (err) {
    console.error(err);
    setText(dom.uploadMessage, "Could not publish media.");
  } finally {
    dom.uploadBtn.disabled = false;
  }
}

async function syncAuthState() {
  activeIsAdmin = await isAdminUser(auth.currentUser?.uid);
  await loadPlayersForTagging();
  await loadGallery();
  if (activeMediaId) await openMediaModal(activeMediaId);
}

function bindEvents() {
  dom.uploadBtn?.addEventListener("click", uploadPhoto);
  dom.modalClose?.addEventListener("click", closeModal);
  dom.modalPrev?.addEventListener("click", () => stepMedia(-1));
  dom.modalNext?.addEventListener("click", () => stepMedia(1));
  dom.modal?.addEventListener("click", (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.dataset.galleryClose === "1") closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && dom.modal?.classList.contains("is-open")) closeModal();
    if (event.key === "ArrowLeft" && dom.modal?.classList.contains("is-open")) stepMedia(-1);
    if (event.key === "ArrowRight" && dom.modal?.classList.contains("is-open")) stepMedia(1);
  });
  document.addEventListener("open-gallery-media", (event) => {
    const mediaId = event?.detail?.mediaId;
    if (!mediaId) return;
    openMediaModal(mediaId).catch(console.error);
  });
  onAuthStateChanged(auth, () => {
    syncAuthState().catch(console.error);
  });
}

function initGallery() {
  if (initialized) return;
  if (!["gallery", "gallery.html", "team", "team.html"].includes(pageName())) return;
  initialized = true;
  cacheDom();
  bindEvents();
  syncAuthState().catch(console.error);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initGallery);
} else {
  initGallery();
}
