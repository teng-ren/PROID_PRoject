const OVERLAY_ID = "calm-web-support-selection";

chrome.runtime.onMessage.addListener((message: { type?: string }) => {
  if (message.type === "START_REGION_SELECTION") startSelection();
});

function startSelection(): void {
  document.getElementById(OVERLAY_ID)?.remove();
  const overlay = document.createElement("div");
  overlay.id = OVERLAY_ID;
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483647",
    cursor: "crosshair",
    background: "rgba(17, 24, 39, 0.2)",
    touchAction: "none"
  });
  const hint = document.createElement("div");
  hint.textContent = "Drag to select an area · Esc to cancel";
  Object.assign(hint.style, {
    position: "absolute",
    top: "16px",
    left: "50%",
    transform: "translateX(-50%)",
    padding: "10px 14px",
    borderRadius: "8px",
    background: "#111827",
    color: "#fff",
    font: "14px system-ui, sans-serif",
    pointerEvents: "none"
  });
  const selection = document.createElement("div");
  Object.assign(selection.style, {
    position: "absolute",
    border: "2px solid #6366f1",
    background: "rgba(99, 102, 241, 0.12)",
    display: "none",
    pointerEvents: "none"
  });
  overlay.append(hint, selection);
  document.documentElement.append(overlay);

  let origin: { x: number; y: number } | null = null;
  const onDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    origin = { x: event.clientX, y: event.clientY };
    selection.style.display = "block";
    updateSelection(event.clientX, event.clientY);
    overlay.setPointerCapture(event.pointerId);
  };
  const onMove = (event: PointerEvent): void => {
    if (origin) updateSelection(event.clientX, event.clientY);
  };
  const onUp = (event: PointerEvent): void => {
    if (!origin) return;
    const rect = {
      x: Math.min(origin.x, event.clientX),
      y: Math.min(origin.y, event.clientY),
      width: Math.abs(event.clientX - origin.x),
      height: Math.abs(event.clientY - origin.y)
    };
    cleanup();
    if (rect.width < 5 || rect.height < 5) return;
    void chrome.runtime.sendMessage({
      type: "REGION_SELECTED",
      rect,
      pixelRatio: window.devicePixelRatio
    }).then((response: { error?: string } | undefined) => {
      if (response?.error) showError(response.error);
    }).catch(() => showError("Could not capture that area. Try again on a regular web page."));
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") cleanup();
  };
  const updateSelection = (x: number, y: number): void => {
    if (!origin) return;
    Object.assign(selection.style, {
      left: `${Math.min(origin.x, x)}px`,
      top: `${Math.min(origin.y, y)}px`,
      width: `${Math.abs(x - origin.x)}px`,
      height: `${Math.abs(y - origin.y)}px`
    });
  };
  const cleanup = (): void => {
    overlay.removeEventListener("pointerdown", onDown);
    overlay.removeEventListener("pointermove", onMove);
    overlay.removeEventListener("pointerup", onUp);
    document.removeEventListener("keydown", onKey);
    overlay.remove();
  };

  overlay.addEventListener("pointerdown", onDown);
  overlay.addEventListener("pointermove", onMove);
  overlay.addEventListener("pointerup", onUp);
  document.addEventListener("keydown", onKey);
}

function showError(message: string): void {
  const notice = document.createElement("div");
  notice.textContent = message;
  Object.assign(notice.style, {
    position: "fixed",
    zIndex: "2147483647",
    top: "16px",
    left: "50%",
    transform: "translateX(-50%)",
    padding: "12px 16px",
    borderRadius: "8px",
    background: "#991b1b",
    color: "#fff",
    font: "14px system-ui, sans-serif"
  });
  document.documentElement.append(notice);
  window.setTimeout(() => notice.remove(), 5000);
}
