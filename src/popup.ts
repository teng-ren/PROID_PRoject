import "./styles.css";

const form = document.querySelector<HTMLFormElement>("#block-form")!;
const domainInput = document.querySelector<HTMLInputElement>("#domain")!;
const list = document.querySelector<HTMLUListElement>("#blocked-list")!;
const status = document.querySelector<HTMLElement>("#status")!;
const selectButton = document.querySelector<HTMLButtonElement>("#select-area")!;

interface SitesResponse {
  domains?: string[];
  error?: string;
}

async function getBlockedSites(): Promise<string[]> {
  const response = await chrome.runtime.sendMessage({ type: "GET_BLOCKED_SITES" }) as SitesResponse;
  if (response.error) throw new Error(response.error);
  return response.domains ?? [];
}

async function saveBlockedSites(domains: string[]): Promise<void> {
  const response = await chrome.runtime.sendMessage({
    type: "SET_BLOCKED_SITES",
    domains
  }) as SitesResponse;
  if (response.error) throw new Error(response.error);
}

function parseDomain(value: string): string {
  const input = value.trim();
  const candidate = new URL(input.includes("://") ? input : `https://${input}`);
  if (
    !["http:", "https:"].includes(candidate.protocol) ||
    candidate.username ||
    candidate.password ||
    candidate.pathname !== "/" ||
    candidate.search ||
    candidate.hash
  ) {
    throw new Error("Enter a domain only, such as example.com.");
  }
  const domain = candidate.hostname.toLowerCase().replace(/^www\./, "");
  if (!domain.includes(".") || domain.length > 253) {
    throw new Error("Enter a valid website domain, such as example.com.");
  }
  return domain;
}

function renderBlockedSites(domains: string[]): void {
  list.replaceChildren();
  if (domains.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "No websites blocked yet.";
    list.append(empty);
    return;
  }
  for (const domain of domains) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = domain;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-button";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Unblock ${domain}`);
    remove.addEventListener("click", async () => {
      try {
        const remaining = (await getBlockedSites()).filter((value) => value !== domain);
        await saveBlockedSites(remaining);
        renderBlockedSites(remaining);
        status.textContent = `${domain} removed from your blocked sites.`;
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : "Could not update blocked sites.";
      }
    });
    item.append(name, remove);
    list.append(item);
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  status.textContent = "";
  try {
    const domain = parseDomain(domainInput.value);
    const existing = await getBlockedSites();
    if (existing.includes(domain)) {
      status.textContent = `${domain} is already blocked.`;
      return;
    }
    if (existing.length >= 100) {
      status.textContent = "You can block up to 100 websites.";
      return;
    }
    const updated = [...existing, domain];
    await saveBlockedSites(updated);
    renderBlockedSites(updated);
    domainInput.value = "";
    status.textContent = `${domain} is now blocked.`;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Could not update blocked sites.";
  }
});

selectButton.addEventListener("click", async () => {
  status.textContent = "";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) {
      throw new Error("Open a regular website before selecting an area.");
    }
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    await chrome.tabs.sendMessage(tab.id, { type: "START_REGION_SELECTION" });
    window.close();
  } catch (error) {
    status.textContent = error instanceof Error
      ? `${error.message} Some browser pages cannot be captured.`
      : "Could not start screen selection.";
  }
});

void getBlockedSites().then(renderBlockedSites).catch((error: unknown) => {
  status.textContent = error instanceof Error ? error.message : "Could not load blocked sites.";
});
