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
  setDoc,
  serverTimestamp
} from "firebase/firestore";
import { uploadImageToCloudinary } from "./cloudinary";
import { confirmModal } from "./confirm-modal";

const ADMIN_COLLECTION = "admins";
const NEWS_COLLECTION = "newsArticles";
const FALLBACK_COVER_IMAGE = "assets/img/logo_new.png";
const NEWS_LIKES = "likes";
const NEWS_COMMENTS = "comments";
let newsInitialized = false;
const COMMENT_DEDUPE_WINDOW_MS = 15000;

function hashText(input) {
  let hash = 0;
  const text = String(input || "");
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function buildCommentDedupeId(articleId, uid, text) {
  const bucket = Math.floor(Date.now() / COMMENT_DEDUPE_WINDOW_MS);
  const compactText = text.replace(/\s+/g, " ").trim().toLowerCase();
  const digest = hashText(`${articleId}|${uid}|${compactText}`);
  return `${uid}_${bucket}_${digest}`;
}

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
  if (!el) return;
  el.textContent = text;
}

function formatDate(value) {
  if (!value) return "Just now";
  if (typeof value.toDate === "function") {
    return value.toDate().toLocaleDateString();
  }
  return new Date(value).toLocaleDateString();
}

async function isAdminUser(uid) {
  if (!uid) return false;
  const adminDoc = await getDoc(doc(db, ADMIN_COLLECTION, uid));
  if (!adminDoc.exists()) return false;
  const data = adminDoc.data();
  return data?.role === "admin" && data?.active !== false;
}

function toExcerpt(body, maxLength = 170) {
  const text = (body || "").replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}...`;
}

function renderArticleList(articles, canDeleteArticles = false) {
  const listEl = document.getElementById("newsList");
  const messageEl = document.getElementById("newsListMessage");
  const template = document.getElementById("newsCardTemplate");
  if (!listEl || !messageEl || !template) return;

  listEl.innerHTML = "";
  if (!articles.length) {
    setText(messageEl, "No articles available yet.");
    return;
  }

  const fragment = document.createDocumentFragment();
  articles.forEach((item) => {
    const node = template.content.firstElementChild.cloneNode(true);
    const link = node.querySelector(".news-card__link");
    const image = node.querySelector(".news-card__image");
    const title = node.querySelector(".news-card__title");
    const meta = node.querySelector(".news-card__meta");
    const excerpt = node.querySelector(".news-card__excerpt");
    const removeBtn = node.querySelector(".news-card__remove");

    if (link) link.href = `news_article.html?id=${encodeURIComponent(item.id)}`;
    if (image) {
      image.src = item.coverImageUrl || FALLBACK_COVER_IMAGE;
      image.alt = item.title ? `${item.title} cover photo` : "Article cover photo";
    }
    setText(title, item.title || "Untitled");
    setText(meta, `Published ${formatDate(item.createdAt)}`);
    setText(excerpt, toExcerpt(item.body));

    if (removeBtn && canDeleteArticles) {
      removeBtn.hidden = false;
      removeBtn.removeAttribute("aria-hidden");
      removeBtn.addEventListener("click", async () => {
        const confirmed = await confirmModal({
          title: "Remove article",
          message: "Are you sure you want to remove this article?",
          confirmLabel: "Remove article"
        });
        if (!confirmed) return;
        removeBtn.disabled = true;
        try {
          await deleteDoc(doc(db, NEWS_COLLECTION, item.id));
          setText(messageEl, "Article removed.");
          await loadArticleList();
        } catch (err) {
          console.error(err);
          setText(messageEl, "Could not remove article.");
          removeBtn.disabled = false;
        }
      });
    }

    fragment.appendChild(node);
  });

  listEl.appendChild(fragment);
  setText(messageEl, `${articles.length} article(s)`);
}

async function loadArticleList() {
  const messageEl = document.getElementById("newsListMessage");
  try {
    const user = auth.currentUser;
    const canDeleteArticles = user ? await isAdminUser(user.uid) : false;
    const q = query(collection(db, NEWS_COLLECTION), orderBy("createdAt", "desc"));
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((row) => ({ id: row.id, ...row.data() }));
    renderArticleList(rows, canDeleteArticles);
  } catch (err) {
    console.error(err);
    setText(messageEl, "Could not load articles.");
  }
}

async function createArticle() {
  const createBtn = document.getElementById("newsCreateBtn");
  const messageEl = document.getElementById("newsCreateMessage");
  const titleInput = document.getElementById("newsTitle");
  const bodyInput = document.getElementById("newsBody");
  const coverInput = document.getElementById("newsCover");
  const user = auth.currentUser;

  if (!createBtn || !messageEl || !titleInput || !bodyInput || !coverInput) return;
  if (!user) {
    setText(messageEl, "Please log in to publish an article.");
    return;
  }

  const canPublish = await isAdminUser(user.uid);
  if (!canPublish) {
    setText(messageEl, "Only admins can publish articles.");
    return;
  }

  const title = titleInput.value.trim();
  const body = bodyInput.value.trim();
  const coverFile = coverInput.files?.[0];
  if (!title || !body || !coverFile) {
    setText(messageEl, "Title, cover photo, and body are required.");
    return;
  }

  createBtn.disabled = true;
  setText(messageEl, "Uploading cover photo...");

  try {
    const coverImageUrl = await uploadImageToCloudinary(coverFile);
    setText(messageEl, "Publishing article...");

    await addDoc(collection(db, NEWS_COLLECTION), {
      title,
      body,
      coverImageUrl,
      authorUid: user.uid,
      authorName: user.displayName || user.email || "Admin",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    titleInput.value = "";
    bodyInput.value = "";
    coverInput.value = "";
    setText(messageEl, "Article published.");
    await loadArticleList();
  } catch (err) {
    console.error(err);
    setText(messageEl, err?.message || "Could not publish article.");
  } finally {
    createBtn.disabled = false;
  }
}

function initNewsListPage() {
  const createBtn = document.getElementById("newsCreateBtn");
  if (createBtn) {
    createBtn.addEventListener("click", createArticle);
  }

  loadArticleList();
  onAuthStateChanged(auth, () => {
    loadArticleList();
  });
}

async function loadArticleDetail() {
  const articleEl = document.getElementById("newsArticle");
  const messageEl = document.getElementById("newsArticleMessage");
  const titleEl = document.getElementById("newsArticleTitle");
  const coverEl = document.getElementById("newsArticleCover");
  const metaEl = document.getElementById("newsArticleMeta");
  const removeBtn = document.getElementById("newsArticleRemoveBtn");
  const bodyEl = document.getElementById("newsArticleBody");
  if (!articleEl || !messageEl || !titleEl || !coverEl || !metaEl || !bodyEl) return;

  const articleId = new URLSearchParams(location.search).get("id");
  if (!articleId) {
    setText(messageEl, "No article selected.");
    return;
  }

  try {
    const articleDoc = await getDoc(doc(db, NEWS_COLLECTION, articleId));
    if (!articleDoc.exists()) {
      setText(messageEl, "Article not found.");
      return;
    }

    const data = articleDoc.data();
    setText(titleEl, data?.title || "Untitled");
    coverEl.src = data?.coverImageUrl || FALLBACK_COVER_IMAGE;
    coverEl.alt = data?.title ? `${data.title} cover photo` : "Article cover photo";
    setText(metaEl, `Published ${formatDate(data?.createdAt)} by ${data?.authorName || "Admin"}`);
    bodyEl.textContent = data?.body || "";

    articleEl.removeAttribute("hidden");
    articleEl.removeAttribute("aria-hidden");
    setText(messageEl, "");

    const user = auth.currentUser;
    const canDeleteArticle = user ? await isAdminUser(user.uid) : false;
    if (removeBtn && canDeleteArticle) {
      removeBtn.hidden = false;
      removeBtn.removeAttribute("aria-hidden");
      removeBtn.onclick = async () => {
        if (removeBtn.disabled || removeBtn.dataset.busy === "1") return;
        const confirmed = await confirmModal({
          title: "Remove article",
          message: "Are you sure you want to remove this article?",
          confirmLabel: "Remove article"
        });
        if (!confirmed) return;
        removeBtn.disabled = true;
        removeBtn.dataset.busy = "1";
        try {
          await deleteDoc(doc(db, NEWS_COLLECTION, articleId));
          location.assign("news.html");
        } catch (err) {
          console.error(err);
          setText(messageEl, "Could not remove article.");
          removeBtn.disabled = false;
          delete removeBtn.dataset.busy;
        }
      };
    }

    setupArticleReactions(articleId);
  } catch (err) {
    console.error(err);
    setText(messageEl, "Could not load this article.");
  }
}

function setReactionMessage(text, isError = false) {
  const messageEl = document.getElementById("newsReactionMessage");
  if (!messageEl) return;
  messageEl.classList.toggle("is-error", isError);
  setText(messageEl, text);
}

async function refreshLikes(articleId) {
  const likeBtn = document.getElementById("newsLikeBtn");
  const likeLabel = document.getElementById("newsLikeLabel");
  const likeCount = document.getElementById("newsLikeCount");
  if (!likeBtn || !likeLabel || !likeCount) return;

  const likesRef = collection(db, NEWS_COLLECTION, articleId, NEWS_LIKES);
  const likesSnapshot = await getDocs(likesRef);
  const user = auth.currentUser;
  let isLiked = false;

  if (user) {
    const likedDoc = await getDoc(doc(db, NEWS_COLLECTION, articleId, NEWS_LIKES, user.uid));
    isLiked = likedDoc.exists();
  }

  setText(likeCount, String(likesSnapshot.size));
  setText(likeLabel, isLiked ? "Liked" : "Like");
  likeBtn.classList.toggle("is-liked", isLiked);
  likeBtn.setAttribute("aria-pressed", isLiked ? "true" : "false");
}

async function loadComments(articleId, canDelete = false) {
  const commentsEl = document.getElementById("newsComments");
  if (!commentsEl) return;

  commentsEl.innerHTML = "";
  const commentsQuery = query(
    collection(db, NEWS_COLLECTION, articleId, NEWS_COMMENTS),
    orderBy("createdAt", "desc")
  );
  const snapshot = await getDocs(commentsQuery);

  if (!snapshot.size) {
    commentsEl.innerHTML = '<p class="news-comments__empty">No comments yet. Be the first.</p>';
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

    if (canDelete) {
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "news-comment__remove";
      removeBtn.textContent = "Remove";
      removeBtn.addEventListener("click", async () => {
        const confirmed = await confirmModal({
          title: "Remove comment",
          message: "Are you sure you want to remove this comment?",
          confirmLabel: "Remove comment"
        });
        if (!confirmed) return;
        removeBtn.disabled = true;
        try {
          await deleteDoc(doc(db, NEWS_COLLECTION, articleId, NEWS_COMMENTS, row.id));
          await loadComments(articleId, canDelete);
          setReactionMessage("Comment removed.");
        } catch (err) {
          console.error(err);
          setReactionMessage("Could not remove comment.", true);
          removeBtn.disabled = false;
        }
      });
      item.appendChild(removeBtn);
    }

    fragment.appendChild(item);
  });

  commentsEl.appendChild(fragment);
}

async function setupArticleReactions(articleId) {
  const likeBtn = document.getElementById("newsLikeBtn");
  const commentBtn = document.getElementById("newsCommentBtn");
  const commentInput = document.getElementById("newsCommentInput");
  const loginHint = document.getElementById("newsLoginHint");
  if (!likeBtn || !commentBtn || !commentInput) return;

  const user = auth.currentUser;
  const canInteract = !!user;
  const canDeleteComments = user ? await isAdminUser(user.uid) : false;
  likeBtn.disabled = !canInteract;
  commentBtn.disabled = !canInteract;
  commentInput.disabled = !canInteract;

  if (loginHint) {
    if (canInteract) {
      loginHint.hidden = true;
      loginHint.setAttribute("aria-hidden", "true");
    } else {
      loginHint.hidden = false;
      loginHint.setAttribute("aria-hidden", "false");
    }
  }

  if (!canInteract) setReactionMessage("Log in to leave a like or comment.");
  else setReactionMessage("");

  refreshLikes(articleId).catch((err) => {
    console.error(err);
    setReactionMessage("Could not load likes.", true);
  });

  loadComments(articleId, canDeleteComments).catch((err) => {
    console.error(err);
    setReactionMessage("Could not load comments.", true);
  });

  likeBtn.onclick = async () => {
    if (likeBtn.disabled || likeBtn.dataset.busy === "1") return;
    const user = auth.currentUser;
    if (!user) {
      setReactionMessage("Log in to leave a like or comment.", true);
      return;
    }

    likeBtn.disabled = true;
    likeBtn.dataset.busy = "1";
    try {
      const likeRef = doc(db, NEWS_COLLECTION, articleId, NEWS_LIKES, user.uid);
      if (likeBtn.classList.contains("is-liked")) {
        await deleteDoc(likeRef);
      } else {
        await setDoc(likeRef, { uid: user.uid, createdAt: serverTimestamp() });
      }
      await refreshLikes(articleId);
      setReactionMessage("");
    } catch (err) {
      console.error(err);
      setReactionMessage("Could not update like.", true);
    } finally {
      likeBtn.disabled = false;
      delete likeBtn.dataset.busy;
    }
  };

  commentBtn.onclick = async () => {
    if (commentBtn.disabled || commentBtn.dataset.busy === "1") return;
    const user = auth.currentUser;
    if (!user) {
      setReactionMessage("Log in to leave a like or comment.", true);
      return;
    }

    const text = commentInput.value.trim();
    if (!text) {
      setReactionMessage("Please write a comment first.", true);
      return;
    }

    commentBtn.disabled = true;
    commentBtn.dataset.busy = "1";
    try {
      const dedupeId = buildCommentDedupeId(articleId, user.uid, text);
      const commentRef = doc(db, NEWS_COLLECTION, articleId, NEWS_COMMENTS, dedupeId);
      const existing = await getDoc(commentRef);
      if (existing.exists()) {
        setReactionMessage("Comment already posted just now.");
        return;
      }

      await setDoc(commentRef, {
        uid: user.uid,
        authorName: user.displayName || user.email || "User",
        text,
        createdAt: serverTimestamp()
      });
      commentInput.value = "";
      await loadComments(articleId, canDeleteComments);
      setReactionMessage("Comment posted.");
    } catch (err) {
      console.error(err);
      if (err?.code === "permission-denied") {
        await loadComments(articleId, canDeleteComments);
        setReactionMessage("Comment already posted just now.");
      } else {
        setReactionMessage("Could not post comment.", true);
      }
    } finally {
      commentBtn.disabled = false;
      delete commentBtn.dataset.busy;
    }
  };
}

function initNews() {
  if (newsInitialized) return;
  newsInitialized = true;

  const page = pageName();
  if (page === "news.html" || page === "news") {
    initNewsListPage();
  }
  if (page === "news_article.html" || page === "news_article") {
    loadArticleDetail();
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initNews);
} else {
  initNews();
}
