import { auth } from "./firebase";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "firebase/auth";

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

function updateNavLogin(user) {
  const loginLink = document.querySelector(".action-pill-login");
  const loginText = document.getElementById("navLoginText") || loginLink?.querySelector("span");
  const authMenu = document.querySelector(".nav-item-auth");
  if (!loginText) return;

  if (user) {
    const name = user.displayName || user.email || "User";
    loginText.textContent = `Logged in as : ${name}`;
    loginLink?.setAttribute("aria-label", `Logged in as ${name}`);
    authMenu?.classList.remove("is-open");
    authMenu?.classList.add("is-authenticated");
  } else {
    loginText.textContent = "Login";
    loginLink?.setAttribute("aria-label", "Login");
    authMenu?.classList.remove("is-open");
    authMenu?.classList.remove("is-authenticated");
  }
}

function initAuthUI() {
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

  onAuthStateChanged(auth, (user) => updateNavLogin(user));

  loginLink?.addEventListener("click", (event) => {
    if (!auth.currentUser) return;
    event.preventDefault();
    authMenu?.classList.toggle("is-open");
  });

  logoutBtn?.addEventListener("click", async () => {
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
    } catch (err) {
      setMessage(messageEl, err?.message || "Login failed.");
    }
  });

  registerBtn.addEventListener("click", () => {
    setMessage(messageEl, "");
    toggleForms(loginForm, registerForm, true);
  });

  registerSubmitBtn?.addEventListener("click", async () => {
    const email = document.getElementById("registerEmail")?.value?.trim();
    const password = document.getElementById("registerPassword")?.value;
    setMessage(messageEl, "");
    if (!email || !password) {
      setMessage(messageEl, "Please enter email and password.");
      return;
    }

    try {
      await createUserWithEmailAndPassword(auth, email, password);
      setMessage(messageEl, "Account created. You can now log in.");
      toggleForms(loginForm, registerForm, false);
    } catch (err) {
      setMessage(messageEl, err?.message || "Registration failed.");
    }
  });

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
