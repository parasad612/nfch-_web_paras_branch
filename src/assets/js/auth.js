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

function animateModeSwap(authRoot) {
  const shell = authRoot?.querySelector(".auth-shell");
  if (!shell || typeof Element.prototype.animate !== "function") return;

  const animatedNodes = [
    shell.querySelector(".auth-visual"),
    shell.querySelector(".auth-forms")
  ].filter(Boolean);

  const first = new Map(animatedNodes.map((node) => [node, node.getBoundingClientRect()]));

  requestAnimationFrame(() => {
    animatedNodes.forEach((node) => {
      const before = first.get(node);
      const after = node.getBoundingClientRect();
      const dx = before.left - after.left;
      const dy = before.top - after.top;
      if (!dx && !dy) return;

      node.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)` },
          { transform: "translate(0, 0)" }
        ],
        {
          duration: 360,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)"
        }
      );
    });
  });
}

function toggleForms(loginForm, registerForm, showRegister) {
  if (!loginForm || !registerForm) return;

  const authRoot = loginForm.closest(".auth-box");
  authRoot?.classList.toggle("is-register-mode", showRegister);

  loginForm.setAttribute("aria-hidden", showRegister ? "true" : "false");
  registerForm.setAttribute("aria-hidden", showRegister ? "false" : "true");

  animateModeSwap(authRoot);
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

  if (loginForm && registerForm) {
    toggleForms(loginForm, registerForm, false);
  }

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
