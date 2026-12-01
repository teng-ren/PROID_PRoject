import "./styles.css";
import {
  createReport,
  sendVisitorMessage,
  watchMessages,
  type SupportMessage
} from "./firebase";
import { confirmPoliteLanguage, containsProfanity } from "./moderation";

const reportForm = document.querySelector<HTMLFormElement>("#report-form")!;
const details = document.querySelector<HTMLTextAreaElement>("#details")!;
const screenshot = document.querySelector<HTMLImageElement>("#screenshot")!;
const reportStatus = document.querySelector<HTMLElement>("#status")!;
const moderation = document.querySelector<HTMLElement>("#moderation")!;
const chatPanel = document.querySelector<HTMLElement>("#chat-panel")!;
const chatForm = document.querySelector<HTMLFormElement>("#chat-form")!;
const messageInput = document.querySelector<HTMLTextAreaElement>("#message")!;
const chatModeration = document.querySelector<HTMLElement>("#chat-moderation")!;
const messagesElement = document.querySelector<HTMLElement>("#messages")!;
const discardButton = document.querySelector<HTMLButtonElement>("#discard")!;
const draftId = new URLSearchParams(location.search).get("draftId");
let reportId: string | null = null;
let stopWatching: (() => void) | null = null;

interface ReportDraft {
  screenshotDataUrl: string;
  pageUrl: string;
  pageTitle: string;
  createdAt: number;
}

async function loadDraft(): Promise<ReportDraft | null> {
  if (!draftId) return null;
  const key = `reportDraft:${draftId}`;
  const result = await chrome.storage.session.get(key);
  const draft = result[key] as ReportDraft | undefined;
  if (draft && Date.now() - draft.createdAt > 60 * 60 * 1000) {
    await chrome.storage.session.remove(key);
    return null;
  }
  return draft ?? null;
}

function renderMessages(messages: SupportMessage[]): void {
  messagesElement.replaceChildren();
  for (const message of messages) {
    const item = document.createElement("article");
    item.className = `message ${message.authorRole}`;
    const author = document.createElement("strong");
    author.textContent = message.authorRole === "staff" ? "Support" : "You";
    const text = document.createElement("p");
    text.textContent = message.text;
    item.append(author, text);
    messagesElement.append(item);
  }
  messagesElement.scrollTop = messagesElement.scrollHeight;
}

details.addEventListener("input", () => {
  moderation.textContent = containsProfanity(details.value)
    ? "This message may contain profanity. You can edit it or choose to send it anyway."
    : "";
});

messageInput.addEventListener("input", () => {
  chatModeration.textContent = containsProfanity(messageInput.value)
    ? "This message may contain profanity. You can edit it or choose to send it anyway."
    : "";
});

reportForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!confirmPoliteLanguage(details.value)) return;
  reportStatus.textContent = "Sending your report…";
  const draft = await loadDraft().catch(() => null);
  try {
    reportId = await createReport({
      details: details.value.trim(),
      pageUrl: draft?.pageUrl ?? location.href,
      pageTitle: draft?.pageTitle ?? document.title,
      screenshotDataUrl: draft?.screenshotDataUrl
    });
    if (draftId) await chrome.storage.session.remove(`reportDraft:${draftId}`);
    reportForm.classList.add("hidden");
    chatPanel.classList.remove("hidden");
    reportStatus.textContent = "Report sent.";
    stopWatching?.();
    stopWatching = watchMessages(
      reportId,
      renderMessages,
      (error) => { reportStatus.textContent = `Chat connection failed: ${error.message}`; }
    );
  } catch (error) {
    reportStatus.textContent = error instanceof Error ? error.message : "Could not send your report.";
  }
});

chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!reportId || !messageInput.value.trim()) return;
  if (!confirmPoliteLanguage(messageInput.value)) return;
  const text = messageInput.value.trim();
  try {
    await sendVisitorMessage(reportId, text);
    messageInput.value = "";
    chatModeration.textContent = "";
  } catch (error) {
    reportStatus.textContent = error instanceof Error ? error.message : "Could not send your message.";
  }
});

discardButton.addEventListener("click", async () => {
  if (draftId) await chrome.storage.session.remove(`reportDraft:${draftId}`);
  screenshot.removeAttribute("src");
  screenshot.classList.add("hidden");
  reportStatus.textContent = "Screenshot discarded. Your report can still be sent.";
});

void loadDraft().then((draft) => {
  if (!draft) {
    screenshot.classList.add("hidden");
    if (draftId) reportStatus.textContent = "The selected screenshot is missing or expired.";
    return;
  }
  screenshot.src = draft.screenshotDataUrl;
}).catch((error: unknown) => {
  reportStatus.textContent = error instanceof Error ? error.message : "Could not load the screenshot.";
});

window.addEventListener("pagehide", () => stopWatching?.());
