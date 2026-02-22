import { auth, db } from "./firebase";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp
} from "firebase/firestore";
import { uploadImageToCloudinary } from "./cloudinary";

const ADMIN_COLLECTION = "admins";
const NEWS_COLLECTION = "newsArticles";
const FALLBACK_COVER_IMAGE = "assets/img/logo_new.png";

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

function renderArticleList(articles) {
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

    if (link) link.href = `news_article.html?id=${encodeURIComponent(item.id)}`;
    if (image) {
      image.src = item.coverImageUrl || FALLBACK_COVER_IMAGE;
      image.alt = item.title ? `${item.title} cover photo` : "Article cover photo";
    }
    setText(title, item.title || "Untitled");
    setText(meta, `Published ${formatDate(item.createdAt)}`);
    setText(excerpt, toExcerpt(item.body));
    fragment.appendChild(node);
  });

  listEl.appendChild(fragment);
  setText(messageEl, `${articles.length} article(s)`);
}

async function loadArticleList() {
  const messageEl = document.getElementById("newsListMessage");
  try {
    const q = query(collection(db, NEWS_COLLECTION), orderBy("createdAt", "desc"));
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((row) => ({ id: row.id, ...row.data() }));
    renderArticleList(rows);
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
}

async function loadArticleDetail() {
  const articleEl = document.getElementById("newsArticle");
  const messageEl = document.getElementById("newsArticleMessage");
  const titleEl = document.getElementById("newsArticleTitle");
  const coverEl = document.getElementById("newsArticleCover");
  const metaEl = document.getElementById("newsArticleMeta");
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
  } catch (err) {
    console.error(err);
    setText(messageEl, "Could not load this article.");
  }
}

function initNews() {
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
