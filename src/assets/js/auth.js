import { auth, db } from "./firebase";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile
} from "firebase/auth";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { uploadJpgToCloudinary } from "./cloudinary";
import { confirmModal } from "./confirm-modal";

function setMessage(el, text) {
  if (!el) return;
  el.textContent = text;
}

function toggleForms(loginForm, registerForm, showRegister) {
  if (!loginForm || !registerForm) return;
  if (showRegister) {
    loginForm.classList.add("is-hidden");
    registerForm.classList.remove("is-hidden");
  } else {
    registerForm.classList.add("is-hidden");
    loginForm.classList.remove("is-hidden");
  }
}

function initAuthUI() {
  const authRoot = document.querySelector(".auth-box");
  if (authRoot?.dataset.authInit === "1") return;
  if (authRoot) authRoot.dataset.authInit = "1";

  const loginBtn = document.getElementById("loginBtn");
  const registerBtn = document.getElementById("registerBtn");
  const registerSubmitBtn = document.getElementById("registerSubmitBtn");
  const registerCancelBtn = document.getElementById("registerCancelBtn");
  const loginForm = document.querySelector(".auth-box .login-form");
  const registerForm = document.querySelector(".auth-box .register-form");
  const messageEl = document.getElementById("authMessage");
  const authMenu = document.querySelector(".nav-item-auth");
  const loginLink = document.getElementById("navLoginLink");
  const logoutBtn = document.getElementById("navLogoutBtn");

  loginLink?.addEventListener("click", (event) => {
    if (!auth.currentUser) return;
    event.preventDefault();
    authMenu?.classList.toggle("is-open");
  });

  logoutBtn?.addEventListener("click", async () => {
    const confirmed = await confirmModal({
      title: "Log out",
      message: "Are you sure you want to log out now?",
      confirmLabel: "Log out"
    });
    if (!confirmed) return;

    try {
      await signOut(auth);
      authMenu?.classList.remove("is-open");
    } catch (err) {
      setMessage(messageEl, err?.message || "Logout failed.");
    }
  });

  document.addEventListener("click", (event) => {
    if (!authMenu) return;
    if (!authMenu.contains(event.target)) {
      authMenu.classList.remove("is-open");
    }
  });

  if (!loginBtn || !registerBtn) return;

  loginBtn.addEventListener("click", async () => {
    const email = document.getElementById("email")?.value?.trim();
    const password = document.getElementById("password")?.value;
    setMessage(messageEl, "");
    if (!email || !password) {
      setMessage(messageEl, "Please enter email and password.");
      return;
    }

    try {
      await signInWithEmailAndPassword(auth, email, password);
      setMessage(messageEl, "Login successful.");
      location.assign("profile.html");
    } catch (err) {
      setMessage(messageEl, err?.message || "Login failed.");
    }
  });

  registerBtn.addEventListener("click", () => {
    setMessage(messageEl, "");
    toggleForms(loginForm, registerForm, true);
  });

  if (registerSubmitBtn) registerSubmitBtn.onclick = async () => {
    if (registerSubmitBtn.disabled || registerSubmitBtn.dataset.busy === "1") return;

    const firstName = document.getElementById("registerName")?.value?.trim();
    const lastName = document.getElementById("registerLastName")?.value?.trim();
    const email = document.getElementById("registerEmail")?.value?.trim();
    const password = document.getElementById("registerPassword")?.value;
    const profilePhotoFile = document.getElementById("registerPhoto")?.files?.[0];
    setMessage(messageEl, "");
    if (!firstName || !lastName || !email || !password) {
      setMessage(messageEl, "Please fill in all required fields.");
      return;
    }

    registerSubmitBtn.disabled = true;
    registerSubmitBtn.dataset.busy = "1";

    try {
      let profilePhotoUrl = "";
      if (profilePhotoFile) {
        setMessage(messageEl, "Uploading profile photo...");
        profilePhotoUrl = await uploadJpgToCloudinary(profilePhotoFile);
      }

      const createdUser = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(createdUser.user, {
        displayName: firstName,
        ...(profilePhotoUrl ? { photoURL: profilePhotoUrl } : {})
      });

      await setDoc(
        doc(db, "users", createdUser.user.uid),
        {
          displayName: firstName,
          lastName,
          email,
          photoURL: profilePhotoUrl || "",
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );

      setMessage(messageEl, "Account created. Redirecting...");
      location.assign("profile.html");
    } catch (err) {
      /* Error handling to avoid double register calls */
      const isDuplicateAfterSuccess =
        err?.code === "auth/email-already-in-use" &&
        auth.currentUser?.email &&
        auth.currentUser.email.toLowerCase() === email.toLowerCase();

      if (isDuplicateAfterSuccess) {
        setMessage(messageEl, "Account created. Redirecting...");
        location.assign("profile.html");
        return;
      }

      setMessage(messageEl, err?.message || "Registration failed.");
    } finally {
      registerSubmitBtn.disabled = false;
      delete registerSubmitBtn.dataset.busy;
    }
  };

  registerCancelBtn?.addEventListener("click", () => {
    setMessage(messageEl, "");
    toggleForms(loginForm, registerForm, false);
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAuthUI);
} else {
  initAuthUI();
}
