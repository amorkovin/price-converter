(() => {
  let currentTooltip = null;
  let lastSelectionRect = null;
  let dismissEnabled = false;

  const CURRENCY_SYMBOLS = {
    UAH: "₴",
    USD: "$",
    EUR: "€",
    GBP: "£",
    PLN: "zł",
    CZK: "Kč",
    CHF: "₣",
    JPY: "¥",
  };

  function removeTooltip() {
    if (currentTooltip) {
      currentTooltip.remove();
      currentTooltip = null;
    }
    dismissEnabled = false;
    lastSelectionRect = null;
  }

  function createTooltipHost() {
    removeTooltip();

    const host = document.createElement("div");
    host.id = "price-converter-tooltip-host";
    const shadow = host.attachShadow({ mode: "closed" });

    const style = document.createElement("style");
    style.textContent = `
      :host {
        all: initial;
        position: absolute;
        z-index: 2147483647;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 14px;
        line-height: 1.4;
      }
      .tooltip {
        background: #1a1a2e;
        color: #e0e0e0;
        border-radius: 10px;
        padding: 14px 18px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.35);
        min-width: 240px;
        max-width: 380px;
        animation: fadeIn 0.15s ease-out;
      }
      @keyframes fadeIn {
        from { opacity: 0; transform: translateY(-4px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .source {
        font-size: 18px;
        font-weight: 600;
        color: #ffffff;
        margin-bottom: 6px;
      }
      .arrow-down {
        color: #888;
        font-size: 12px;
        margin-bottom: 8px;
      }
      .result-row {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        padding: 6px 0;
      }
      .result-row + .result-row {
        border-top: 1px solid rgba(255,255,255,0.08);
      }
      .converted-value {
        font-size: 16px;
        font-weight: 600;
        color: #4fc3f7;
      }
      .cross-rate {
        font-size: 11px;
        color: #888;
        margin-left: 12px;
        white-space: nowrap;
      }
      .error-msg {
        color: #ff8a80;
        font-size: 13px;
      }
      .currency-picker {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 8px;
      }
      .currency-picker-label {
        font-size: 13px;
        color: #aaa;
        margin-bottom: 4px;
      }
      .currency-btn {
        background: #2a2a4a;
        color: #e0e0e0;
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 6px;
        padding: 6px 14px;
        cursor: pointer;
        font-size: 13px;
        font-family: inherit;
        transition: background 0.15s, border-color 0.15s;
      }
      .currency-btn:hover {
        background: #3a3a6a;
        border-color: #4fc3f7;
        color: #fff;
      }
    `;

    shadow.appendChild(style);
    document.body.appendChild(host);
    currentTooltip = host;

    return shadow;
  }

  // Capture selection rect on right-click, before chat widgets can clear it
  document.addEventListener("contextmenu", () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        lastSelectionRect = rect;
      }
    }
  }, true);

  function positionTooltip(host) {
    // Prefer saved rect from contextmenu event; fall back to live selection
    let rect = lastSelectionRect;
    if (!rect) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        rect = sel.getRangeAt(0).getBoundingClientRect();
      }
    }
    if (!rect || (rect.width === 0 && rect.height === 0)) return;

    host.style.left = `${window.scrollX + rect.left}px`;
    host.style.top = `${window.scrollY + rect.bottom + 8}px`;
  }

  function formatNumber(n) {
    return n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function formatRate(n) {
    if (n >= 100) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (n >= 1) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    return n.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 6 });
  }

  function showConversionTooltip(data) {
    const shadow = createTooltipHost();
    const container = document.createElement("div");
    container.className = "tooltip";

    const src = data.source;
    container.innerHTML = `
      <div class="source">${src.symbol}${formatNumber(src.amount)}</div>
      <div class="arrow-down">\u2193</div>
    `;

    for (const r of data.results) {
      const row = document.createElement("div");
      row.className = "result-row";
      row.innerHTML = `
        <span class="converted-value">${r.symbol}${formatNumber(r.converted)}</span>
        <span class="cross-rate">1 ${src.currency} = ${formatRate(r.crossRate)} ${r.currency}</span>
      `;
      container.appendChild(row);
    }

    shadow.appendChild(container);
    positionTooltip(currentTooltip);
    enableDismissAfterDelay();
  }

  function enableDismissAfterDelay() {
    dismissEnabled = false;
    setTimeout(() => { dismissEnabled = true; }, 300);
  }

  function showErrorTooltip(message) {
    const shadow = createTooltipHost();
    const container = document.createElement("div");
    container.className = "tooltip";
    container.innerHTML = `<div class="error-msg">${message}</div>`;
    shadow.appendChild(container);
    positionTooltip(currentTooltip);
    enableDismissAfterDelay();
  }

  function showCurrencyPicker(amount) {
    chrome.storage.sync.get("targetCurrencies", (result) => {
      const targets = result.targetCurrencies || ["UAH", "USD"];

      const allCurrencies = [
        { code: "UAH", label: "₴ UAH" },
        { code: "USD", label: "$ USD" },
        { code: "EUR", label: "€ EUR" },
        { code: "GBP", label: "£ GBP" },
        { code: "PLN", label: "zł PLN" },
        { code: "CZK", label: "Kč CZK" },
        { code: "CHF", label: "₣ CHF" },
        { code: "JPY", label: "¥ JPY" },
      ];

      const shadow = createTooltipHost();
      const container = document.createElement("div");
      container.className = "tooltip";

      const label = document.createElement("div");
      label.className = "currency-picker-label";
      label.textContent = "Select the source currency:";
      container.appendChild(label);

      const picker = document.createElement("div");
      picker.className = "currency-picker";

      for (const curr of allCurrencies) {
        const btn = document.createElement("button");
        btn.className = "currency-btn";
        btn.textContent = curr.label;
        btn.addEventListener("click", () => {
          removeTooltip();
          chrome.runtime.sendMessage({
            type: "manual-currency-selected",
            amount,
            currency: curr.code,
          });
        });
        picker.appendChild(btn);
      }

      container.appendChild(picker);
      shadow.appendChild(container);
      positionTooltip(currentTooltip);
      enableDismissAfterDelay();
    });
  }

  // --- Message listener ---

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "show-tooltip") {
      if (msg.error) {
        showErrorTooltip(msg.message);
      } else {
        showConversionTooltip(msg);
      }
    } else if (msg.type === "show-currency-picker") {
      showCurrencyPicker(msg.amount);
    }
  });

  // --- Close tooltip on click outside or Escape ---

  document.addEventListener("mousedown", (e) => {
    if (currentTooltip && dismissEnabled && !currentTooltip.contains(e.target) && e.isTrusted) {
      removeTooltip();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      removeTooltip();
    }
  });
})();
