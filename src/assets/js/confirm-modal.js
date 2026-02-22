const APP_CONFIRM_MODAL_ID = "appConfirmModal";

function getModalElements() {
  const modal = document.getElementById(APP_CONFIRM_MODAL_ID);
  if (!modal) return null;

  const titleEl = modal.querySelector(".app-confirm__title");
  const messageEl = modal.querySelector(".app-confirm__text");
  const confirmBtn = modal.querySelector(".app-confirm__btn--danger");
  const cancelBtn = modal.querySelector(".app-confirm__btn--cancel");
  if (!titleEl || !messageEl || !confirmBtn || !cancelBtn) return null;

  return { modal, titleEl, messageEl, confirmBtn, cancelBtn };
}

export function confirmModal({
  title = "Confirm action",
  message = "Are you sure?",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel"
} = {}) {
  return new Promise((resolve) => {
    const parts = getModalElements();
    if (!parts) {
      resolve(window.confirm(message));
      return;
    }

    const { modal, titleEl, messageEl, confirmBtn, cancelBtn } = parts;
    titleEl.textContent = title;
    messageEl.textContent = message;
    confirmBtn.textContent = confirmLabel;
    cancelBtn.textContent = cancelLabel;

    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => modal.classList.add("is-open"));
    confirmBtn.focus();

    const close = (accepted) => {
      modal.classList.remove("is-open");
      modal.setAttribute("aria-hidden", "true");

      const onDone = () => {
        modal.hidden = true;
      };
      modal.addEventListener("transitionend", onDone, { once: true });

      modal.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown);
      resolve(accepted);
    };

    const onClick = (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;

      if (target.closest(".app-confirm__btn--danger")) {
        close(true);
      } else if (
        target.closest(".app-confirm__btn--cancel") ||
        target.dataset.confirmClose === "1"
      ) {
        close(false);
      }
    };

    const onKeyDown = (event) => {
      if (event.key === "Escape") close(false);
      if (event.key === "Enter" && document.activeElement === confirmBtn) close(true);
    };

    modal.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown);
  });
}
