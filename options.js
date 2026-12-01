const CURRENCIES = [
  { code: "UAH", label: "₴ UAH" },
  { code: "USD", label: "$ USD" },
  { code: "EUR", label: "€ EUR" },
  { code: "GBP", label: "£ GBP" },
  { code: "PLN", label: "zł PLN" },
  { code: "CZK", label: "Kč CZK" },
  { code: "CHF", label: "₣ CHF" },
  { code: "JPY", label: "¥ JPY" },
];

const DEFAULT_TARGETS = ["UAH", "USD"];
const chipsContainer = document.getElementById("chips");
const savedMsg = document.getElementById("savedMsg");
let saveTimeout = null;

function render(selected) {
  chipsContainer.innerHTML = "";

  for (const curr of CURRENCIES) {
    const chip = document.createElement("button");
    chip.className = "chip" + (selected.includes(curr.code) ? " selected" : "");
    chip.textContent = curr.label;
    chip.addEventListener("click", () => toggle(curr.code, selected));
    chipsContainer.appendChild(chip);
  }
}

function toggle(code, selected) {
  let updated;
  if (selected.includes(code)) {
    updated = selected.filter((c) => c !== code);
  } else {
    updated = [...selected, code];
  }

  // Must have at least one currency selected
  if (updated.length === 0) return;

  chrome.storage.sync.set({ targetCurrencies: updated }, () => {
    render(updated);
    showSaved();
  });
}

function showSaved() {
  savedMsg.classList.add("visible");
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    savedMsg.classList.remove("visible");
  }, 1500);
}

// Init
chrome.storage.sync.get("targetCurrencies", (result) => {
  const selected = result.targetCurrencies || DEFAULT_TARGETS;
  render(selected);
});
