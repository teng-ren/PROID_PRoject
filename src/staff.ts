import "./styles.css";
import {
  onStaffAuthChange,
  replyAsStaff,
  isFirebaseConfigured,
  signInStaff,
  staffSignOut,
  watchMessages,
  watchStaffReports,
  type SupportMessage,
  type SupportReport
} from "./firebase";
import { confirmPoliteLanguage } from "./moderation";

const loginForm = document.querySelector<HTMLFormElement>("#login-form")!;
const emailInput = document.querySelector<HTMLInputElement>("#email")!;
const passwordInput = document.querySelector<HTMLInputElement>("#password")!;
const status = document.querySelector<HTMLElement>("#status")!;
const inbox = document.querySelector<HTMLElement>("#inbox")!;
const signOutButton = document.querySelector<HTMLButtonElement>("#sign-out")!;

let stopWatchingReports: (() => void) | null = null;
let stopWatchingMessages: Array<() => void> = [];

function showReports(reports: SupportReport[]): void {
  stopWatchingMessages.forEach((stop) => stop());
  stopWatchingMessages = [];
  inbox.replaceChildren();
  if (reports.length === 0) {
    const empty = document.createElement("p");
    empty.className = "card";
    empty.textContent = "No support reports yet.";
    inbox.append(empty);
    return;
  }

  for (const report of reports) {
    const card = document.createElement("article");
    card.className = "card staff-report";
    const title = document.createElement("h2");
    title.textContent = report.pageTitle || "Untitled page";
    const details = document.createElement("p");
    details.textContent = report.details;
    const link = document.createElement("a");
    link.href = report.pageUrl;
    link.textContent = report.pageUrl;
    link.target = "_blank";
    link.rel = "noreferrer";
    const meta = document.createElement("p");
    meta.className = "fine-print";
    meta.textContent = `${report.status}${report.createdAt ? ` · ${report.createdAt.toLocaleString()}` : ""}`;
    card.append(title, details, link, meta);

    if (report.screenshotUrl) {
      const image = document.createElement("img");
      image.className = "screenshot";
      image.src = report.screenshotUrl;
      image.alt = "Screenshot attached to report";
      card.append(image);
    }

    const messages = document.createElement("div");
    messages.className = "messages";
    card.append(messages);
    const stop = watchMessages(report.id, (items: SupportMessage[]) => {
      messages.replaceChildren();
      for (const item of items) {
        const entry = document.createElement("article");
        entry.className = `message ${item.authorRole}`;
        const author = document.createElement("strong");
        author.textContent = item.authorRole === "staff" ? "Support" : "Visitor";
        const text = document.createElement("p");
        text.textContent = item.text;
        entry.append(author, text);
        messages.append(entry);
      }
    }, (error) => { status.textContent = `Could not load chat: ${error.message}`; });
    stopWatchingMessages.push(stop);

    const form = document.createElement("form");
    const label = document.createElement("label");
    label.textContent = "Reply";
    const textarea = document.createElement("textarea");
    textarea.rows = 3;
    textarea.maxLength = 2000;
    textarea.required = true;
    const button = document.createElement("button");
    button.textContent = "Send reply";
    const feedback = document.createElement("p");
    feedback.className = "status";
    form.append(label, textarea, button, feedback);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const text = textarea.value.trim();
      if (!text || !confirmPoliteLanguage(text)) return;
      button.disabled = true;
      try {
        await replyAsStaff(report.id, text);
        textarea.value = "";
        feedback.textContent = "Reply sent.";
      } catch (error) {
        feedback.textContent = error instanceof Error ? error.message : "Could not send reply.";
      } finally {
        button.disabled = false;
      }
    });
    card.append(form);
    inbox.append(card);
  }
}

function startInbox(): void {
  stopWatchingReports?.();
  stopWatchingReports = watchStaffReports(showReports, (error) => {
    status.textContent = `Could not load support reports: ${error.message}`;
  });
  loginForm.classList.add("hidden");
  signOutButton.classList.remove("hidden");
  status.textContent = "Signed in. Listening for reports.";
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  status.textContent = "Signing in…";
  try {
    await signInStaff(emailInput.value.trim(), passwordInput.value);
    startInbox();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Could not sign in.";
  }
});

signOutButton.addEventListener("click", async () => {
  stopWatchingReports?.();
  stopWatchingMessages.forEach((stop) => stop());
  stopWatchingMessages = [];
  await staffSignOut();
  inbox.replaceChildren();
  loginForm.classList.remove("hidden");
  signOutButton.classList.add("hidden");
  status.textContent = "Signed out.";
});

if (!isFirebaseConfigured()) {
  emailInput.disabled = true;
  passwordInput.disabled = true;
  loginForm.querySelector<HTMLButtonElement>("button")!.disabled = true;
  status.textContent = "Firebase is not configured. Copy .env.example to .env, add your Firebase web app settings, then restart the dev server.";
} else {
  void onStaffAuthChange(async (user) => {
    if (!user || !user.email) return;
    try {
      const token = await user.getIdTokenResult();
      if (token.claims.staff === true) startInbox();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Could not verify staff access.";
    }
  });
}
