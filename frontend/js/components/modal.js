// Reusable Toast and Modal utilities for KakshaKeeper
import { escapeHtml, renderIcons } from "../utils.js";

export function showToast(message, type = "info") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3800);
}

export function closeModal() {
  const root = document.getElementById("modal-root");
  if (root) root.innerHTML = "";
}

export function openModal({ title, bodyHtml, onMount }) {
  const root = document.getElementById("modal-root");
  if (!root) return;

  root.innerHTML = `
    <div class="modal-backdrop" id="kaksha-modal-backdrop">
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <div class="modal-header">
          <h3 style="margin:0;font-size:1.12rem;">${escapeHtml(title)}</h3>
          <button type="button" class="icon-btn" id="kaksha-modal-close" aria-label="Close">
            <i data-lucide="x"></i>
          </button>
        </div>
        <div id="kaksha-modal-body">${bodyHtml}</div>
      </div>
    </div>
  `;
  renderIcons();

  document.getElementById("kaksha-modal-close")?.addEventListener("click", closeModal);
  document.getElementById("kaksha-modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "kaksha-modal-backdrop") closeModal();
  });

  if (typeof onMount === "function") {
    onMount(document.getElementById("kaksha-modal-body"));
  }
}
