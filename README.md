# Price Converter

A Chrome extension (Manifest V3) that converts prices right on a web page. Select a price, right-click and choose **Convert price**, and a tooltip next to the selection shows the amount in your chosen currencies.

Exchange rates come from the official API of the National Bank of Ukraine (NBU).

![A price in Polish złoty on an online store converted to UAH and USD](docs/screenshot.webp)

## Features

- Detects the currency by symbol (`$`, `€`, `£`, `¥`, `₴`, `₹`, `₣`, `zł`, `Kč`), by code (`USD`, `EUR`, `PLN`…) or by the word «грн».
- Understands different number formats: `1,200.50`, `1.200,50`, `1 200,50`, `1'250.40`, and ignores a trailing dot or comma (`1 999 грн.`).
- If no currency is given, lets you pick it manually.
- Shows the converted amount and the cross rate for each target currency.
- Target currencies are set on the options page (UAH and USD by default).
- Caches exchange rates for 1 hour.

Supported currencies: UAH, USD, EUR, GBP, PLN, CZK, CHF, JPY (plus INR as a source currency).

## Installation

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the project folder.
4. Reload any tabs that were already open: the extension's content script is only injected into pages loaded after installation.

To open the settings, click **Details → Extension options** on the extension's card in `chrome://extensions`.

## How it works

| File | Purpose |
|---|---|
| `manifest.json` | Extension manifest and permissions (`contextMenus`, `storage`, `activeTab`, access to `bank.gov.ua`) |
| `background.js` | Service worker: context menu item, price parsing, fetching and caching rates, conversion |
| `content.js` | Page script: the tooltip (rendered in a Shadow DOM) and the manual currency picker |
| `options.html`, `options.js` | Options page for target currencies (stored in `chrome.storage.sync`) |

Conversion goes through the hryvnia: the NBU publishes each currency's rate against UAH, so the result is `amount × source rate / target rate`.

Rates source: `https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json`.

## Development

No build step or dependencies: it's plain JavaScript. After making changes, click the reload button on the extension's card in `chrome://extensions` and reload the tab.
