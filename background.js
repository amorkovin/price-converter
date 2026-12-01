const CACHE_TTL = 60 * 60 * 1000; // 1 hour
const NBU_API = "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json";
const DEFAULT_TARGETS = ["UAH", "USD"];

const SYMBOL_MAP = {
  "$": "USD",
  "€": "EUR",
  "£": "GBP",
  "¥": "JPY",
  "₴": "UAH",
  "₹": "INR",
  "₣": "CHF",
  "zł": "PLN",
  "Kč": "CZK",
};

const CODE_LIST = ["USD", "EUR", "GBP", "UAH", "PLN", "CZK", "CHF", "JPY"];
const WORD_MAP = { "грн": "UAH" };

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

// --- Context menu ---

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "convert-price",
    title: "Convert price",
    contexts: ["selection"],
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== "convert-price") return;
  handleConversion(info.selectionText, tab.id);
});

// --- Main logic ---

async function handleConversion(text, tabId) {
  const parsed = parsePrice(text);

  if (!parsed) {
    sendToContent(tabId, {
      type: "show-tooltip",
      error: true,
      message: "Couldn't find a number in the selected text",
    });
    return;
  }

  if (!parsed.currency) {
    // Level 2: manual currency selection
    sendToContent(tabId, {
      type: "show-currency-picker",
      amount: parsed.amount,
      originalText: text,
    });
    return;
  }

  await convertAndSend(tabId, parsed.amount, parsed.currency);
}

async function convertAndSend(tabId, amount, sourceCurrency) {
  let rates;
  try {
    rates = await getRates();
  } catch (e) {
    sendToContent(tabId, {
      type: "show-tooltip",
      error: true,
      message: "Couldn't load NBU exchange rates. Check your connection.",
    });
    return;
  }

  // UAH is the base, rate=1
  if (sourceCurrency !== "UAH" && !rates[sourceCurrency]) {
    sendToContent(tabId, {
      type: "show-tooltip",
      error: true,
      message: `Currency ${sourceCurrency} is not supported by the NBU`,
    });
    return;
  }

  const targets = await getTargetCurrencies();
  const filtered = targets.filter((c) => c !== sourceCurrency);

  if (filtered.length === 0) {
    sendToContent(tabId, {
      type: "show-tooltip",
      error: true,
      message: "The price is already in the target currency",
    });
    return;
  }

  const results = [];
  for (const target of filtered) {
    if (target !== "UAH" && !rates[target]) continue;

    const sourceRate = sourceCurrency === "UAH" ? 1 : rates[sourceCurrency];
    const targetRate = target === "UAH" ? 1 : rates[target];

    const amountInUAH = amount * sourceRate;
    const converted = amountInUAH / targetRate;
    const crossRate = sourceRate / targetRate;

    results.push({
      currency: target,
      symbol: CURRENCY_SYMBOLS[target] || target,
      converted,
      crossRate,
    });
  }

  sendToContent(tabId, {
    type: "show-tooltip",
    error: false,
    source: {
      amount,
      currency: sourceCurrency,
      symbol: CURRENCY_SYMBOLS[sourceCurrency] || sourceCurrency,
    },
    results,
  });
}

// --- Price parsing ---

function parsePrice(text) {
  text = text.trim();

  let currency = null;

  // Check word-based markers first (e.g. "грн")
  for (const [word, code] of Object.entries(WORD_MAP)) {
    if (text.includes(word)) {
      currency = code;
      text = text.replace(word, "").trim();
      break;
    }
  }

  // Check symbol-based markers
  if (!currency) {
    // Multi-char symbols first (zł)
    for (const [sym, code] of Object.entries(SYMBOL_MAP)) {
      if (sym.length > 1 && text.includes(sym)) {
        currency = code;
        text = text.replace(sym, "").trim();
        break;
      }
    }
  }

  if (!currency) {
    for (const [sym, code] of Object.entries(SYMBOL_MAP)) {
      if (sym.length === 1 && text.includes(sym)) {
        currency = code;
        text = text.replace(sym, "").trim();
        break;
      }
    }
  }

  // Check code-based markers (e.g. "USD", "EUR")
  if (!currency) {
    for (const code of CODE_LIST) {
      const re = new RegExp("\\b" + code + "\\b", "i");
      if (re.test(text)) {
        currency = code;
        text = text.replace(re, "").trim();
        break;
      }
    }
  }

  // Extract number
  const amount = extractNumber(text);
  if (amount === null || amount <= 0) return null;

  return { amount, currency };
}

// Number-like token, tried in order:
//   1) groups split by spaces (incl. NBSP / narrow NBSP / thin space) or apostrophes,
//      with an optional decimal part: 1 200 / 12 345,67 / 1'000.50
//   2) digits with dots/commas, starting and ending with a digit
//      (so trailing punctuation is dropped): 1,200.50 / 1.234.567 / 45,99
//   3) a single digit
const NUMBER_RE =
  /\d{1,3}(?:[ \u00A0\u202F\u2009'\u2019]\d{3})+(?!\d)(?:[.,]\d+)?|\d[\d.,]*\d|\d/;
const GROUP_SPACES_RE = /[ \u00A0\u202F\u2009'\u2019]/g;

function extractNumber(text) {
  const match = text.match(NUMBER_RE);
  if (!match) return null;

  let numStr = match[0].replace(GROUP_SPACES_RE, "");

  const lastComma = numStr.lastIndexOf(",");
  const lastDot = numStr.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    // Both present: the last one is the decimal separator, the other groups thousands
    const decimalSep = lastComma > lastDot ? "," : ".";
    const groupSep = decimalSep === "," ? "." : ",";
    numStr = numStr.split(groupSep).join("").replace(decimalSep, ".");
  } else if (lastComma !== -1 || lastDot !== -1) {
    // Only one kind of separator: decide between decimal and thousands
    const sep = lastComma !== -1 ? "," : ".";
    const parts = numStr.split(sep);
    const isThousands =
      parts.length > 2 || // 1.234.567 / 1,234,567
      (parts[1].length === 3 && parts[0] !== "0"); // 1,200 / 1.299 (but not 0.125)
    numStr = isThousands ? parts.join("") : parts.join(".");
  }

  const val = parseFloat(numStr);
  return isNaN(val) ? null : val;
}

// --- Rates ---

async function getRates() {
  const cached = await chrome.storage.local.get(["rates", "ratesFetchedAt"]);

  if (cached.rates && cached.ratesFetchedAt) {
    if (Date.now() - cached.ratesFetchedAt < CACHE_TTL) {
      return cached.rates;
    }
  }

  const response = await fetch(NBU_API);
  if (!response.ok) throw new Error("NBU API error");

  const data = await response.json();
  const rates = {};
  for (const item of data) {
    rates[item.cc] = item.rate;
  }

  await chrome.storage.local.set({ rates, ratesFetchedAt: Date.now() });
  return rates;
}

// --- Settings ---

async function getTargetCurrencies() {
  const result = await chrome.storage.sync.get("targetCurrencies");
  return result.targetCurrencies || DEFAULT_TARGETS;
}

// --- Communication ---

function sendToContent(tabId, message) {
  chrome.tabs.sendMessage(tabId, message);
}

// Listen for manual currency selection from content script
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "manual-currency-selected") {
    convertAndSend(sender.tab.id, msg.amount, msg.currency);
  }
});
