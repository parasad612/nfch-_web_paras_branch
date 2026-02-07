import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";

const ADMIN_COLLECTION = "admins";

async function isAdminUser(uid) {
  if (!uid) return false;
  const adminDoc = await getDoc(doc(db, ADMIN_COLLECTION, uid));
  if (!adminDoc.exists()) return false;
  const data = adminDoc.data();
  return data?.role === "admin" && data?.active !== false;
}

function setAdminUI(isAdmin) {
  document.querySelectorAll("[data-admin-only]").forEach((el) => {
    if (isAdmin) {
      el.removeAttribute("hidden");
      el.removeAttribute("aria-hidden");
    } else {
      el.setAttribute("hidden", "");
      el.setAttribute("aria-hidden", "true");
    }
  });
}

function setUidText(user) {
  const el = document.getElementById("adminUidValue");
  if (!el) return;
  if (!user) {
    el.textContent = "Log in to see UID.";
    return;
  }
  el.textContent = user.uid;
}

async function handleAuthChange(user) {
  setUidText(user);
  if (!user) {
    setAdminUI(false);
    return;
  }

  try {
    const allowed = await isAdminUser(user.uid);
    setAdminUI(allowed);
  } catch (err) {
    console.error("Admin check failed:", err);
    setAdminUI(false);
  }
}

export async function setAdminByUid(uid, meta = {}) {
  if (!uid) throw new Error("uid is required");
  const payload = {
    role: "admin",
    active: true,
    createdAt: serverTimestamp(),
    ...meta
  };
  await setDoc(doc(db, ADMIN_COLLECTION, uid), payload, { merge: true });
}

function initAdminGate() {
  setAdminUI(false);
  onAuthStateChanged(auth, handleAuthChange);
}

if (typeof window !== "undefined") {
  window.NFCHAdmin = {
    setAdminByUid
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAdminGate);
} else {
  initAdminGate();
}
