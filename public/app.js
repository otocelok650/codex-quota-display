const elements = {
  quotaValue: document.querySelector("#quotaValue"),
  countdown: document.querySelector("#countdown"),
  resetAt: document.querySelector("#resetAt")
};

let currentStatus = null;
let loadingStatus = false;

function formatDate(value) {
  if (!value) return "--";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "00:00:00";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

function quotaText(quota) {
  if (!Number.isFinite(quota?.remaining)) return "--";
  return `${quota.remaining}${quota.unit === "%" ? "%" : ""}`;
}

function renderCountdown() {
  if (!currentStatus?.quota?.resetAt) return;
  const reset = new Date(currentStatus.quota.resetAt).getTime();
  elements.countdown.textContent = formatDuration(reset - Date.now());
}

function render(status) {
  currentStatus = status;
  elements.quotaValue.textContent = quotaText(status.quota);
  elements.resetAt.textContent = formatDate(status.quota.resetAt);
  renderCountdown();
}

async function loadStatus() {
  if (loadingStatus) return;
  loadingStatus = true;
  try {
    const response = await fetch("/api/status", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    render(await response.json());
  } catch {
    elements.quotaValue.textContent = "--";
    elements.countdown.textContent = "--:--:--";
    elements.resetAt.textContent = "--";
  } finally {
    loadingStatus = false;
  }
}

loadStatus();
setInterval(renderCountdown, 1000);
setInterval(loadStatus, 5000);
