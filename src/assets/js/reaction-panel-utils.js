import { collection, doc, getDoc, getDocs } from "firebase/firestore";

const COMMENT_DEDUPE_WINDOW_MS = 15000;
const COMMENT_GUARD_KEY = "__nfchCommentGuard";

function hashText(input) {
  let hash = 0;
  const text = String(input || "");
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function normalizeCommentText(text) {
  return String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function getCommentGuardStore() {
  const store = window[COMMENT_GUARD_KEY] || { inFlight: new Set(), recent: new Map() };
  window[COMMENT_GUARD_KEY] = store;
  return store;
}

export function formatReactionDate(value) {
  if (!value) return "Just now";
  if (typeof value.toDate === "function") return value.toDate().toLocaleDateString();
  return new Date(value).toLocaleDateString();
}

export function setReactionMessage(messageEl, text, isError = false) {
  if (!messageEl) return;
  messageEl.classList.toggle("is-error", isError);
  messageEl.textContent = text;
}

export function setReactionInteractionState(elements, canInteract) {
  const { likeBtn, commentBtn, commentInput, loginHint } = elements || {};
  if (likeBtn) likeBtn.disabled = !canInteract;
  if (commentBtn) commentBtn.disabled = !canInteract;
  if (commentInput) commentInput.disabled = !canInteract;
  if (!loginHint) return;
  loginHint.hidden = canInteract;
  loginHint.setAttribute("aria-hidden", canInteract ? "true" : "false");
}

export async function refreshReactionLikes({ db, rootCollection, itemId, likeBtn, likeLabel, likeCount, currentUser }) {
  if (!likeBtn || !likeLabel || !likeCount) return;
  const likesRef = collection(db, rootCollection, itemId, "likes");
  const likesSnapshot = await getDocs(likesRef);
  let liked = false;
  if (currentUser) {
    const likedDoc = await getDoc(doc(db, rootCollection, itemId, "likes", currentUser.uid));
    liked = likedDoc.exists();
  }

  likeCount.textContent = String(likesSnapshot.size);
  likeLabel.textContent = liked ? "Liked" : "Like";
  likeBtn.classList.toggle("is-liked", liked);
  likeBtn.setAttribute("aria-pressed", liked ? "true" : "false");
}

export function renderReactionComments({ commentsEl, rows, canDelete = false, onRemove }) {
  if (!commentsEl) return;
  commentsEl.innerHTML = "";
  if (!rows.length) {
    commentsEl.innerHTML = '<p class="news-comments__empty">No comments yet. Be the first.</p>';
    return;
  }

  const fragment = document.createDocumentFragment();
  rows.forEach((row) => {
    const data = typeof row.data === "function" ? row.data() : row?.data || {};
    const rowId = row?.id || "";
    const item = document.createElement("article");
    item.className = "news-comment";

    const meta = document.createElement("p");
    meta.className = "news-comment__meta";
    meta.textContent = `${data?.authorName || "User"} - ${formatReactionDate(data?.createdAt)}`;

    const text = document.createElement("p");
    text.className = "news-comment__text";
    text.textContent = data?.text || "";

    item.appendChild(meta);
    item.appendChild(text);

    if (canDelete && typeof onRemove === "function") {
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "news-comment__remove";
      removeBtn.textContent = "Remove";
      removeBtn.addEventListener("click", async () => {
        await onRemove({ rowId, data, removeBtn });
      });
      item.appendChild(removeBtn);
    }

    fragment.appendChild(item);
  });

  commentsEl.appendChild(fragment);
}

export function buildCommentDedupeId(scopeId, uid, text) {
  const bucket = Math.floor(Date.now() / COMMENT_DEDUPE_WINDOW_MS);
  const normalized = normalizeCommentText(text);
  const digest = hashText(`${scopeId}|${uid}|${normalized}`);
  return `${uid}_${bucket}_${digest}`;
}

export function buildCommentGuardKey(scope, uid, text) {
  return `${scope}|${uid}|${normalizeCommentText(text)}`;
}

export function beginCommentSubmit(guardKey) {
  const store = getCommentGuardStore();
  const last = store.recent.get(guardKey);
  if (store.inFlight.has(guardKey)) return false;
  if (typeof last === "number" && Date.now() - last < COMMENT_DEDUPE_WINDOW_MS) return false;
  store.inFlight.add(guardKey);
  return true;
}

export function markRecentCommentSubmit(guardKey) {
  const store = getCommentGuardStore();
  store.recent.set(guardKey, Date.now());
}

export function endCommentSubmit(guardKey) {
  const store = getCommentGuardStore();
  store.inFlight.delete(guardKey);
}
