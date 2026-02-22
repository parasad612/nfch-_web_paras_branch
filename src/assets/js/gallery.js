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

const ADMIN_COLLECTION = "admins";
const MEDIA_COLLECTION = "galleryMedia";
const FALLBACK_IMAGE = "assets/img/logo_new.png";

const dom = {};
let activeMediaId = "";
let activeIsAdmin = false;
let initialized = false;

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

function formatDate(value) {
  if (!value) return "Just now";
  if (typeof value.toDate === "function") return value.toDate().toLocaleDateString();
  return new Date(value).toLocaleDateString();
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

  dom.modal = document.getElementById("galleryModal");
  dom.modalImage = document.getElementById("galleryModalImage");
  dom.modalVideo = document.getElementById("galleryModalVideo");
  dom.modalTitle = document.getElementById("galleryModalTitle");
  dom.modalMeta = document.getElementById("galleryModalMeta");
  dom.modalClose = document.getElementById("galleryModalCloseBtn");
  dom.modalRemove = document.getElementById("galleryModalRemoveBtn");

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
  if (!dom.reactionMessage) return;
  dom.reactionMessage.classList.toggle("is-error", isError);
  setText(dom.reactionMessage, text);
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

function setInteractionState(canInteract) {
  if (dom.likeBtn) dom.likeBtn.disabled = !canInteract;
  if (dom.commentBtn) dom.commentBtn.disabled = !canInteract;
  if (dom.commentInput) dom.commentInput.disabled = !canInteract;
  if (!dom.loginHint) return;
  dom.loginHint.hidden = canInteract;
  dom.loginHint.setAttribute("aria-hidden", canInteract ? "true" : "false");
}

async function refreshLikes(mediaId) {
  if (!dom.likeBtn || !dom.likeLabel || !dom.likeCount) return;
  const likesRef = collection(db, MEDIA_COLLECTION, mediaId, "likes");
  const likesSnapshot = await getDocs(likesRef);
  let liked = false;
  if (auth.currentUser) {
    liked = (await getDoc(doc(db, MEDIA_COLLECTION, mediaId, "likes", auth.currentUser.uid))).exists();
  }

  setText(dom.likeCount, String(likesSnapshot.size));
  setText(dom.likeLabel, liked ? "Liked" : "Like");
  dom.likeBtn.classList.toggle("is-liked", liked);
  dom.likeBtn.setAttribute("aria-pressed", liked ? "true" : "false");
}

async function loadComments(mediaId) {
  if (!dom.comments) return;
  dom.comments.innerHTML = "";
  const commentsQuery = query(collection(db, MEDIA_COLLECTION, mediaId, "comments"), orderBy("createdAt", "desc"));
  const snapshot = await getDocs(commentsQuery);

  if (!snapshot.size) {
    dom.comments.innerHTML = '<p class="news-comments__empty">No comments yet. Be the first.</p>';
    return;
  }

  const fragment = document.createDocumentFragment();
  snapshot.docs.forEach((row) => {
    const data = row.data();
    const item = document.createElement("article");
    item.className = "news-comment";

    const meta = document.createElement("p");
    meta.className = "news-comment__meta";
    meta.textContent = `${data?.authorName || "User"} - ${formatDate(data?.createdAt)}`;

    const text = document.createElement("p");
    text.className = "news-comment__text";
    text.textContent = data?.text || "";

    item.appendChild(meta);
    item.appendChild(text);

    if (activeIsAdmin) {
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "news-comment__remove";
      removeBtn.textContent = "Remove";
      removeBtn.onclick = async () => {
        const confirmed = await confirmModal({
          title: "Remove comment",
          message: "Are you sure you want to remove this comment?",
          confirmLabel: "Remove comment"
        });
        if (!confirmed) return;
        removeBtn.disabled = true;
        try {
          await deleteDoc(doc(db, MEDIA_COLLECTION, mediaId, "comments", row.id));
          await loadComments(mediaId);
        } catch (err) {
          console.error(err);
          setReactionMessage("Could not remove comment.", true);
          removeBtn.disabled = false;
        }
      };
      item.appendChild(removeBtn);
    }

    fragment.appendChild(item);
  });
  dom.comments.appendChild(fragment);
}

async function wireModalActions(mediaId) {
  const canInteract = !!auth.currentUser;
  setInteractionState(canInteract);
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
      const user = auth.currentUser;
      if (!user) return setReactionMessage("Log in to leave a like or comment.", true);
      const text = dom.commentInput.value.trim();
      if (!text) return setReactionMessage("Please write a comment first.", true);

      dom.commentBtn.disabled = true;
      try {
        await addDoc(collection(db, MEDIA_COLLECTION, mediaId, "comments"), {
          uid: user.uid,
          authorName: user.displayName || user.email || "User",
          text,
          createdAt: serverTimestamp()
        });
        dom.commentInput.value = "";
        await loadComments(mediaId);
        setReactionMessage("Comment posted.");
      } catch (err) {
        console.error(err);
        setReactionMessage("Could not post comment.", true);
      } finally {
        dom.commentBtn.disabled = false;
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
  const mediaDoc = await getDoc(doc(db, MEDIA_COLLECTION, mediaId));
  if (!mediaDoc.exists() || !dom.modalImage || !dom.modalVideo || !dom.modalMeta || !dom.modalRemove) return;

  const data = mediaDoc.data();
  activeMediaId = mediaId;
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
  setText(dom.modalMeta, `Uploaded ${formatDate(data?.createdAt)} by ${data?.authorName || "Admin"}`);

  if (activeIsAdmin) {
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
  dom.list.innerHTML = "";
  if (!items.length) {
    setText(dom.listMessage, "No media available yet.");
    return;
  }

  const fragment = document.createDocumentFragment();
  let visibleCount = 0;
  items.forEach((item) => {
    const isVideo = item.mediaType === "youtube";
    const previewUrl = (isVideo ? item.thumbnailUrl || FALLBACK_IMAGE : item.imageUrl || "").trim();
    if (!previewUrl) return;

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
    visibleCount += 1;
  });

  dom.list.appendChild(fragment);
  setText(dom.listMessage, visibleCount ? `${visibleCount} item(s)` : "No media available yet.");
}

async function loadGallery() {
  try {
    const q = query(collection(db, MEDIA_COLLECTION), orderBy("createdAt", "desc"));
    const snapshot = await getDocs(q);
    renderGallery(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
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
        authorUid: user.uid,
        authorName: user.displayName || user.email || "Admin",
        createdAt: serverTimestamp()
      });
      setText(dom.uploadMessage, "YouTube video added.");
    }

    dom.uploadFile.value = "";
    dom.uploadYoutubeUrl.value = "";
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
  await loadGallery();
  if (activeMediaId) await openMediaModal(activeMediaId);
}

function bindEvents() {
  dom.uploadBtn?.addEventListener("click", uploadPhoto);
  dom.modalClose?.addEventListener("click", closeModal);
  dom.modal?.addEventListener("click", (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.dataset.galleryClose === "1") closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && dom.modal?.classList.contains("is-open")) closeModal();
  });
  onAuthStateChanged(auth, () => {
    syncAuthState().catch(console.error);
  });
}

function initGallery() {
  if (initialized) return;
  if (!["gallery", "gallery.html"].includes(pageName())) return;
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
