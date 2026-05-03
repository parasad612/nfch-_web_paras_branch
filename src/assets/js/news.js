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
const NEWS_COLLECTION = "newsArticles";
const FALLBACK_COVER_IMAGE = "assets/img/logo_new.png";
const NEWS_LIKES = "likes";
const NEWS_COMMENTS = "comments";
const ADMIN_PANELS_PREF_KEY = "nfch_admin_panels_enabled";
let newsInitialized = false;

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

function areAdminPanelsEnabled() {
  try {
    const saved = localStorage.getItem(ADMIN_PANELS_PREF_KEY);
    if (saved === null) return true;
    return saved === "1";
  } catch {
    return true;
  }
}

function canShowAdminControls(isAdmin) {
  return !!isAdmin && areAdminPanelsEnabled();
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
    setText(meta, `Published ${formatReactionDate(item.createdAt)}`);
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
    const isAdmin = user ? await isAdminUser(user.uid) : false;
    const canDeleteArticles = canShowAdminControls(isAdmin);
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
    setText(metaEl, `Published ${formatReactionDate(data?.createdAt)} by ${data?.authorName || "Admin"}`);
    bodyEl.textContent = data?.body || "";

    articleEl.removeAttribute("hidden");
    articleEl.removeAttribute("aria-hidden");
    setText(messageEl, "");

    const user = auth.currentUser;
    const isAdmin = user ? await isAdminUser(user.uid) : false;
    const canDeleteArticle = canShowAdminControls(isAdmin);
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
  setPanelMessage(messageEl, text, isError);
}

async function refreshLikes(articleId) {
  const likeBtn = document.getElementById("newsLikeBtn");
  const likeLabel = document.getElementById("newsLikeLabel");
  const likeCount = document.getElementById("newsLikeCount");
  await refreshReactionLikes({
    db,
    rootCollection: NEWS_COLLECTION,
    itemId: articleId,
    likeBtn,
    likeLabel,
    likeCount,
    currentUser: auth.currentUser
  });
}

async function loadComments(articleId, canDelete = false) {
  const commentsEl = document.getElementById("newsComments");
  if (!commentsEl) return;

  const commentsQuery = query(
    collection(db, NEWS_COLLECTION, articleId, NEWS_COMMENTS),
    orderBy("createdAt", "desc")
  );
  const snapshot = await getDocs(commentsQuery);
  renderReactionComments({
    commentsEl,
    rows: snapshot.docs,
    canDelete,
    onRemove: async ({ rowId, removeBtn }) => {
      const confirmed = await confirmModal({
        title: "Remove comment",
        message: "Are you sure you want to remove this comment?",
        confirmLabel: "Remove comment"
      });
      if (!confirmed) return;
      removeBtn.disabled = true;
      try {
        await deleteDoc(doc(db, NEWS_COLLECTION, articleId, NEWS_COMMENTS, rowId));
        await loadComments(articleId, canDelete);
        setReactionMessage("Comment removed.");
      } catch (err) {
        console.error(err);
        setReactionMessage("Could not remove comment.", true);
        removeBtn.disabled = false;
      }
    }
  });
}

async function setupArticleReactions(articleId) {
  const likeBtn = document.getElementById("newsLikeBtn");
  const commentBtn = document.getElementById("newsCommentBtn");
  const commentInput = document.getElementById("newsCommentInput");
  const loginHint = document.getElementById("newsLoginHint");
  if (!likeBtn || !commentBtn || !commentInput) return;

  const user = auth.currentUser;
  const canInteract = !!user;
  const isAdmin = user ? await isAdminUser(user.uid) : false;
  const canDeleteComments = canShowAdminControls(isAdmin);
  setReactionInteractionState({ likeBtn, commentBtn, commentInput, loginHint }, canInteract);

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
    const guardKey = buildCommentGuardKey(`news:${articleId}`, user.uid, text);
    if (!beginCommentSubmit(guardKey)) {
      setReactionMessage("Comment already posted just now.");
      return;
    }

    commentBtn.disabled = true;
    commentBtn.dataset.busy = "1";
    try {
      const dedupeId = buildCommentDedupeId(articleId, user.uid, text);
      const commentRef = doc(db, NEWS_COLLECTION, articleId, NEWS_COMMENTS, dedupeId);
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
      commentInput.value = "";
      await loadComments(articleId, canDeleteComments);
      setReactionMessage("Comment posted.");
    } catch (err) {
      console.error(err);
      if (err?.code === "permission-denied") {
        markRecentCommentSubmit(guardKey);
        await loadComments(articleId, canDeleteComments);
        setReactionMessage("Comment already posted just now.");
      } else {
        setReactionMessage("Could not post comment.", true);
      }
    } finally {
      endCommentSubmit(guardKey);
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
