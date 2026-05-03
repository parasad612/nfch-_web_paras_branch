import { auth, db } from "./firebase";
import { deleteUser, onAuthStateChanged, signOut, updateProfile } from "firebase/auth";
import { deleteDoc, doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { uploadJpgToCloudinary } from "./cloudinary";
import { confirmModal } from "./confirm-modal";

const ADMIN_COLLECTION = "admins";
const USER_COLLECTION = "users";
const DEFAULT_PROFILE_PICTURE = "assets/img/logo_new.png";
const AUTH_UI_HINT_KEY = "nfch_auth_hint";
const ADMIN_PANELS_PREF_KEY = "nfch_admin_panels_enabled";
const ADMIN_SELF_SERVICE_PASSWORD = "NFCH-ADMIN-2026";

let adminUserActive = false;
let adminPanelsEnabled = false;

async function isAdminUser(uid) {
  if (!uid) return false;
  const adminDoc = await getDoc(doc(db, ADMIN_COLLECTION, uid));
  if (!adminDoc.exists()) return false;
  const data = adminDoc.data();
  return data?.role === "admin" && data?.active !== false;
}

async function getUserProfileData(uid) {
  if (!uid) return null;
  const userDoc = await getDoc(doc(db, USER_COLLECTION, uid));
  return userDoc.exists() ? userDoc.data() : null;
}

async function handleAuthChange(user) {
  /* To load navbar faster */
  saveNavbarCache(user);
  updateAccountUI(user, false, null, false);

  if (!user) {
    return;
  }
  try {
    const [isAdmin, userProfile] = await Promise.all([isAdminUser(user.uid), getUserProfileData(user.uid)]);
    updateAccountUI(user, isAdmin, userProfile, true);
  } catch (err) {
    console.error("Admin check failed:", err);
    updateAccountUI(user, false, null, true);
  }
}

// Main function to update UI based on account role

function updateAccountUI(user, isAdmin, userProfile = null, adminCheckResolved = true) {
  const loginLink = document.querySelector(".action-pill-login");
  const loginText = document.getElementById("navLoginText") || loginLink?.querySelector("span");
  const loginAvatar = document.getElementById("navLoginAvatar");
  const authMenu = document.querySelector(".nav-item-auth");
  const firstName = userProfile?.displayName || user?.displayName || "User";
  const lastName = userProfile?.lastName || "-";
  const email = user?.email || userProfile?.email || "-";
  const name = firstName || user?.email || "User";

  // Navbar
  if (loginText) {
    if (user) {
      loginText.textContent = name;
      if (loginAvatar) loginAvatar.src = user.photoURL || DEFAULT_PROFILE_PICTURE;
      loginLink?.setAttribute("aria-label", `Logged in as ${name}`);
      loginLink?.setAttribute("href", "profile.html");
      authMenu?.classList.remove("is-open");
      authMenu?.classList.add("is-authenticated");
    } else {
      loginText.textContent = "Login";
      if (loginAvatar) loginAvatar.src = "";
      loginLink?.setAttribute("aria-label", "Login");
      loginLink?.setAttribute("href", "login.html");
      authMenu?.classList.remove("is-open");
      authMenu?.classList.remove("is-authenticated");
    }
  }

  // Profile Page
  const greetEl = document.getElementById("greetUser");
  const profileNameEl = document.getElementById("profileNameValue");
  const profileLastNameEl = document.getElementById("profileLastNameValue");
  const profileEmailEl = document.getElementById("profileEmailValue");
  const profileImageEl = document.getElementById("profileAvatarImage");
  if (greetEl) greetEl.textContent = name;
  if (profileNameEl) profileNameEl.textContent = firstName;
  if (profileLastNameEl) profileLastNameEl.textContent = lastName;
  if (profileEmailEl) profileEmailEl.textContent = email;
  if (profileImageEl) {
    profileImageEl.src = user?.photoURL || DEFAULT_PROFILE_PICTURE;
  }

  // Admin Panel
  adminUserActive = !!isAdmin;
  adminPanelsEnabled = adminUserActive ? loadAdminPanelsPreference() : false;
  setAdminUI();
  syncAdminToggleUI();
  syncAdminUnlockUI(!!user, adminCheckResolved);
  if (!user) {
    const page = location.pathname
      .replace(/\/$/, "")
      .split("/")
      .pop()
      ?.toLowerCase();
    if (page === "profile.html" || page === "profile") {
      location.replace("index.html");
    }
    return;
  }
}

function syncAdminUnlockUI(isLoggedIn, adminCheckResolved = true) {
  const wrap = document.getElementById("profileAdminUnlock");
  const message = document.getElementById("profileAdminUnlockMessage");
  const passwordInput = document.getElementById("profileAdminPasswordInput");
  const unlockBtn = document.getElementById("profileAdminUnlockBtn");
  if (!wrap || !message || !passwordInput || !unlockBtn) return;

  if (!isLoggedIn) {
    wrap.hidden = true;
    wrap.setAttribute("aria-hidden", "true");
    message.textContent = "";
    passwordInput.value = "";
    unlockBtn.disabled = true;
    return;
  }

  if (adminUserActive || !adminCheckResolved) {
    wrap.hidden = true;
    wrap.setAttribute("aria-hidden", "true");
    message.textContent = "";
    passwordInput.value = "";
    unlockBtn.disabled = false;
    return;
  }

  wrap.hidden = false;
  wrap.setAttribute("aria-hidden", "false");
  unlockBtn.disabled = false;
}

function setAdminUI() {
  const showAdminPanels = adminUserActive && adminPanelsEnabled;
  document.querySelectorAll("[data-admin-only]").forEach((el) => {
    if (showAdminPanels) {
      el.removeAttribute("hidden");
      el.removeAttribute("aria-hidden");
    } else {
      el.setAttribute("hidden", "");
      el.setAttribute("aria-hidden", "true");
    }
  });
}

function loadAdminPanelsPreference() {
  try {
    const saved = localStorage.getItem(ADMIN_PANELS_PREF_KEY);
    if (saved === null) return true;
    return saved === "1";
  } catch (err) {
    return true;
  }
}

function saveAdminPanelsPreference(enabled) {
  try {
    localStorage.setItem(ADMIN_PANELS_PREF_KEY, enabled ? "1" : "0");
  } catch (err) {}
}

function syncAdminToggleUI() {
  const toggleWrap = document.getElementById("profileAdminToggle");
  const toggleBtn = document.getElementById("adminPanelsToggleBtn");
  const toggleInput = document.getElementById("adminPanelsToggleInput");
  if (!toggleWrap || !toggleBtn || !toggleInput) return;

  if (!adminUserActive) {
    toggleWrap.hidden = true;
    toggleWrap.setAttribute("aria-hidden", "true");
    toggleWrap.style.display = "none";
    toggleInput.checked = false;
    toggleInput.disabled = true;
    return;
  }

  toggleWrap.hidden = false;
  toggleWrap.setAttribute("aria-hidden", "false");
  toggleWrap.style.display = "";
  toggleInput.disabled = false;
  toggleInput.checked = adminPanelsEnabled;
  toggleBtn.textContent = `Admin Panels: ${adminPanelsEnabled ? "ON" : "OFF"}`;
}

function initAdminPanelsToggleButton() {
  const toggleInput = document.getElementById("adminPanelsToggleInput");
  if (!toggleInput) return;

  toggleInput.addEventListener("change", () => {
    if (!adminUserActive) return;
    adminPanelsEnabled = toggleInput.checked;
    saveAdminPanelsPreference(adminPanelsEnabled);
    setAdminUI();
    syncAdminToggleUI();
  });
}

function initAdminUnlockButton() {
  const passwordInput = document.getElementById("profileAdminPasswordInput");
  const unlockBtn = document.getElementById("profileAdminUnlockBtn");
  const message = document.getElementById("profileAdminUnlockMessage");
  if (!passwordInput || !unlockBtn || !message) return;

  unlockBtn.addEventListener("click", async () => {
    const user = auth.currentUser;
    if (!user) {
      message.textContent = "Please log in first.";
      return;
    }
    if (adminUserActive) {
      message.textContent = "You already have admin privileges.";
      return;
    }

    const entered = passwordInput.value.trim();
    if (!entered) {
      message.textContent = "Please enter the admin password.";
      return;
    }
    if (entered !== ADMIN_SELF_SERVICE_PASSWORD) {
      message.textContent = "Invalid admin password.";
      return;
    }

    unlockBtn.disabled = true;
    message.textContent = "Granting admin access...";
    try {
      await setAdminByUid(user.uid, {
        grantedBy: "self-service-password",
        selfServiceKey: entered
      });
      adminUserActive = true;
      adminPanelsEnabled = true;
      saveAdminPanelsPreference(true);
      setAdminUI();
      syncAdminToggleUI();
      syncAdminUnlockUI(true);
      message.textContent = "Admin access enabled.";
      passwordInput.value = "";
    } catch (err) {
      const code = err?.code ? ` (${err.code})` : "";
      message.textContent = (err?.message || "Could not enable admin access.") + code;
    } finally {
      unlockBtn.disabled = false;
    }
  });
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

function initAccountUI() {
  adminUserActive = false;
  adminPanelsEnabled = false;
  setAdminUI();
  syncAdminToggleUI();

  /* To load navbar faster */
  updateAccountUI(auth.currentUser || loadNavbarCache(), false, null, false);

  /* Main */
  onAuthStateChanged(auth, handleAuthChange);
  initAdminPanelsToggleButton();
  initAdminUnlockButton();
  initProfilePictureUploader();
  initDeleteAccountButton();
  initProfileLogoutButton();
}

function initProfilePictureUploader() {
  const profilePhotoInput = document.getElementById("profilePhotoInput");
  const profilePhotoBtn = document.getElementById("profilePhotoSaveBtn");
  const profilePhotoMessageEl = document.getElementById("profilePhotoMessage");

  if (!profilePhotoInput || !profilePhotoBtn) {
    return;
  }

  profilePhotoBtn.addEventListener("click", async () => {
    const currentUser = auth.currentUser;
    const selectedFile = profilePhotoInput.files?.[0];

    if (!currentUser) {
      if (profilePhotoMessageEl) profilePhotoMessageEl.textContent = "Please log in first.";
      return;
    }
    if (!selectedFile) {
      if (profilePhotoMessageEl) profilePhotoMessageEl.textContent = "Please select a JPG file.";
      return;
    }

    try {
      profilePhotoBtn.disabled = true;
      if (profilePhotoMessageEl) profilePhotoMessageEl.textContent = "Uploading profile picture...";
      const imageUrl = await uploadJpgToCloudinary(selectedFile);
      await updateProfile(currentUser, { photoURL: imageUrl });
      const profileImageEl = document.getElementById("profileAvatarImage");
      if (profileImageEl) profileImageEl.src = imageUrl;
      if (profilePhotoMessageEl) profilePhotoMessageEl.textContent = "Profile picture updated.";
      profilePhotoInput.value = "";
    } catch (err) {
      if (profilePhotoMessageEl) {
        profilePhotoMessageEl.textContent = err?.message || "Could not update profile picture.";
      }
    } finally {
      profilePhotoBtn.disabled = false;
    }
  });
}

function initDeleteAccountButton() {
  const deleteAccountBtn = document.getElementById("profileDeleteAccountBtn");
  const deleteAccountMessageEl = document.getElementById("profileDeleteAccountMessage");
  if (!deleteAccountBtn) return;

  deleteAccountBtn.addEventListener("click", async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      if (deleteAccountMessageEl) deleteAccountMessageEl.textContent = "Please log in first.";
      return;
    }

    const confirmed = await confirmModal({
      title: "Delete account",
      message: "This action is permanent. Do you want to delete your account now?",
      confirmLabel: "Delete account"
    });
    if (!confirmed) return;

    deleteAccountBtn.disabled = true;
    if (deleteAccountMessageEl) deleteAccountMessageEl.textContent = "Deleting account...";

    try {
      await deleteDoc(doc(db, USER_COLLECTION, currentUser.uid)).catch(() => {});
      await deleteUser(currentUser);
      if (deleteAccountMessageEl) deleteAccountMessageEl.textContent = "Account deleted.";
      location.replace("index.html");
    } catch (err) {
      if (err?.code === "auth/requires-recent-login") {
        if (deleteAccountMessageEl) {
          deleteAccountMessageEl.textContent = "Please log in again, then retry account deletion.";
        }
      } else {
        if (deleteAccountMessageEl) {
          deleteAccountMessageEl.textContent = err?.message || "Could not delete account.";
        }
      }
    } finally {
      deleteAccountBtn.disabled = false;
    }
  });
}

function initProfileLogoutButton() {
  const profileLogoutBtn = document.getElementById("profileLogoutBtn");
  if (!profileLogoutBtn) return;

  profileLogoutBtn.addEventListener("click", async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      location.replace("login.html");
      return;
    }

    const confirmed = await confirmModal({
      title: "Log out",
      message: "Are you sure you want to log out now?",
      confirmLabel: "Log out"
    });
    if (!confirmed) return;

    profileLogoutBtn.disabled = true;
    try {
      await signOut(auth);
      location.replace("index.html");
    } catch (err) {
      console.error("Logout failed:", err);
      profileLogoutBtn.disabled = false;
    }
  });
}

if (typeof window !== "undefined") {
  window.NFCHAdmin = {
    setAdminByUid
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAccountUI);
} else {
  initAccountUI();
}

/* To load navbar faster */
function saveNavbarCache(user) {
  try {
    if (!user) {
      localStorage.removeItem(AUTH_UI_HINT_KEY);
      return;
    }
    localStorage.setItem(
      AUTH_UI_HINT_KEY,
      JSON.stringify({
        uid: user.uid || "",
        displayName: user.displayName || "",
        email: user.email || "",
        photoURL: user.photoURL || ""
      })
    );
  } catch (err) {}
}

function loadNavbarCache() {
  try {
    const raw = localStorage.getItem(AUTH_UI_HINT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

