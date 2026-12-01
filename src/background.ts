interface RegionSelection {
  type: "REGION_SELECTED";
  rect: { x: number; y: number; width: number; height: number };
  pixelRatio: number;
}

interface BlockedSitesMessage {
  type: "GET_BLOCKED_SITES" | "SET_BLOCKED_SITES";
  domains?: string[];
}

const STORAGE_KEY = "blockedDomains";
const MAX_REGION_EDGE = 2200;
const MAX_REGION_PIXELS = 3_000_000;

chrome.runtime.onMessage.addListener((message: RegionSelection | BlockedSitesMessage, sender, sendResponse) => {
  if (message.type === "GET_BLOCKED_SITES") {
    chrome.storage.local.get(STORAGE_KEY).then((result) => {
      sendResponse({ domains: result[STORAGE_KEY] ?? [] });
    }).catch((error: unknown) => sendResponse({ error: String(error) }));
    return true;
  }

  if (message.type === "SET_BLOCKED_SITES") {
    const domains = message.domains ?? [];
    updateBlockedSites(domains).then(() => sendResponse({ ok: true })).catch((error: unknown) => {
      sendResponse({ error: error instanceof Error ? error.message : String(error) });
    });
    return true;
  }

  if (message.type === "REGION_SELECTED") {
    const tabId = sender.tab?.id;
    const windowId = sender.tab?.windowId;
    if (tabId === undefined || windowId === undefined) {
      sendResponse({ error: "Could not identify the selected browser tab." });
      return false;
    }
    captureRegion(tabId, windowId, message).then((draftId) => {
      const url = chrome.runtime.getURL(`report.html?draftId=${encodeURIComponent(draftId)}`);
      return chrome.tabs.create({ url });
    }).catch((error: unknown) => {
      sendResponse({ error: error instanceof Error ? error.message : String(error) });
    });
    return true;
  }

  return false;
});

async function updateBlockedSites(domains: string[]): Promise<void> {
  const rules = domains.map((domain, index): chrome.declarativeNetRequest.Rule => ({
    id: index + 1,
    priority: 1,
    action: { type: chrome.declarativeNetRequest.RuleActionType.BLOCK },
    condition: {
      urlFilter: `||${domain}^`,
      resourceTypes: [chrome.declarativeNetRequest.ResourceType.MAIN_FRAME]
    }
  }));
  const currentRules = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: currentRules.map((rule) => rule.id),
    addRules: rules
  });
  await chrome.storage.local.set({ [STORAGE_KEY]: domains });
}

async function captureRegion(
  tabId: number,
  windowId: number,
  selection: RegionSelection
): Promise<string> {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.url || !/^https?:/.test(tab.url)) {
    throw new Error("Screen selection is unavailable on this browser page.");
  }

  const screenshot = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  const image = await createImageBitmap(await (await fetch(screenshot)).blob());
  const ratio = Math.max(0.5, Math.min(selection.pixelRatio || 1, 4));
  const left = Math.max(0, Math.floor(selection.rect.x * ratio));
  const top = Math.max(0, Math.floor(selection.rect.y * ratio));
  const right = Math.min(image.width, Math.ceil((selection.rect.x + selection.rect.width) * ratio));
  const bottom = Math.min(image.height, Math.ceil((selection.rect.y + selection.rect.height) * ratio));
  const width = Math.min(right - left, MAX_REGION_EDGE, image.width - left);
  const height = Math.min(bottom - top, MAX_REGION_EDGE, image.height - top);

  if (width < 2 || height < 2) throw new Error("Select a larger area of the page.");
  if (width * height > MAX_REGION_PIXELS) throw new Error("Selected area is too large; choose a smaller region.");

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare the screenshot preview.");
  context.drawImage(image, left, top, width, height, 0, 0, width, height);
  image.close();
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.78 });
  if (blob.size > 4 * 1024 * 1024) {
    throw new Error("The selected area is too detailed to attach. Choose a smaller region.");
  }
  const dataUrl = `data:image/jpeg;base64,${arrayBufferToBase64(await blob.arrayBuffer())}`;
  const draftId = crypto.randomUUID();
  const cachedDrafts = await chrome.storage.session.get(null);
  const expiredKeys = Object.entries(cachedDrafts)
    .filter(([key, value]) => key.startsWith("reportDraft:")
      && typeof value === "object"
      && value !== null
      && "createdAt" in value
      && typeof value.createdAt === "number"
      && Date.now() - value.createdAt > 60 * 60 * 1000)
    .map(([key]) => key);
  if (expiredKeys.length) await chrome.storage.session.remove(expiredKeys);
  const pageUrl = new URL(tab.url);
  pageUrl.search = "";
  pageUrl.hash = "";
  await chrome.storage.session.set({
    [`reportDraft:${draftId}`]: {
      screenshotDataUrl: dataUrl,
      pageUrl: pageUrl.toString(),
      pageTitle: tab.title ?? "",
      createdAt: Date.now()
    }
  });
  return draftId;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}
