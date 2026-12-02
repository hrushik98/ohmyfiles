// PWA install + update helpers for OhMyFiles (M15).
// Offline-first, no telemetry, no network calls.
// Assumes the PWA shape in public/manifest.webmanifest
// (standalone display, start_url "/", maskable icons) without editing it.

export interface ActivateResult {
  activated: boolean;
  reason: "activated" | "already-active" | "jobs-active" | "unsupported" | "no-registration" | "timeout";
}

export interface StorageEstimateResult {
  usageBytes: number;
  quotaBytes: number;
  /** 0-100, or null when the quota is unknown. */
  percentUsed: number | null;
  usageMB: string;
  quotaMB: string;
  guidance: string[];
}

export interface SafeActivateOptions {
  pollIntervalMs?: number;
  timeoutMs?: number;
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof navigator !== "undefined";
}

function userAgent(): string {
  if (!isBrowser()) return "";
  return navigator.userAgent || "";
}

/**
 * True when the app can be installed (or when install guidance is worth
 * showing): a browser context that is NOT already running as an installed
 * PWA. Returns false on the server and when already in standalone mode.
 */
export function isInstallable(): boolean {
  if (!isBrowser()) return false;
  try {
    const standaloneDisplay =
      typeof window.matchMedia === "function" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        window.matchMedia("(display-mode: fullscreen)").matches);
    const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standaloneDisplay || iosStandalone) return false;
    // Installed PWAs on some platforms report as standalone via location;
    // otherwise any service-worker-capable browser with a manifest can install.
    return "serviceWorker" in navigator;
  } catch {
    return false;
  }
}

/**
 * Platform-aware install steps derived from the userAgent.
 * Covers Chrome, Edge, Safari (iOS share sheet vs macOS), and Firefox,
 * with a generic fallback. Pure strings, no side effects.
 */
export function getInstallGuidance(): string[] {
  const ua = userAgent();
  const isEdge = /edg\//i.test(ua);
  const isFirefox = /firefox|fxios/i.test(ua);
  const isChrome = !isEdge && (/chrome|crios|chromium/i.test(ua) || /google inc/i.test(String(navigator.vendor || "")));
  const isSafari = !isEdge && !isChrome && /safari/i.test(ua);
  const isIOS = /iphone|ipad|ipod/i.test(ua);

  if (isEdge) {
    return [
      "Open OhMyFiles in Microsoft Edge.",
      "Click the Settings and more (…) menu, then Apps > Install this site as an app.",
      "Click Install to pin OhMyFiles with standalone offline access.",
    ];
  }
  if (isFirefox) {
    return [
      "Open OhMyFiles in Firefox.",
      "Firefox does not show an automatic install prompt; use the address-bar Page Actions or Add to Home Screen on Android.",
      "On desktop, keep the tab pinned - the service worker still caches engines for offline use.",
    ];
  }
  if (isSafari) {
    if (isIOS) {
      return [
        "Open OhMyFiles in Safari on iOS.",
        "Tap Share, then scroll to Add to Home Screen.",
        "Tap Add. The app opens standalone and works offline after engines are cached.",
      ];
    }
    return [
      "Open OhMyFiles in Safari.",
      "Use File > Add to Dock (macOS Sonoma+) or Share > Add to Dock.",
      "Click Add. The app opens standalone and works offline after engines are cached.",
    ];
  }
  if (isChrome) {
    return [
      "Open OhMyFiles in Google Chrome.",
      "Click the Install icon in the address bar, or menu > Save and share > Install page as app.",
      "Click Install. The app opens standalone and works offline after engines are cached.",
    ];
  }
  return [
    "Open OhMyFiles in a Chromium-based browser, Edge, or Safari.",
    "Use the browser menu option Install app / Add to Home Screen / Add to Dock.",
    "Launch the installed app for standalone offline access with cached engines.",
  ];
}

type UpdateCallback = () => void;

/**
 * Subscribe to service-worker update signals.
 * Listens to both `message` events (a waiting worker announcing itself,
 * e.g. { type: "SW_UPDATED" }) and `controllerchange` (the new worker took
 * over). Returns an unsubscribe function. Burst-dedupes so a single update
 * that fires both events only calls `cb` once; future updates still fire.
 */
export function onUpdateAvailable(cb: UpdateCallback): () => void {
  if (!isBrowser() || !("serviceWorker" in navigator)) return () => {};
  let lastFire = 0;
  const fire = () => {
    const now = Date.now();
    if (now - lastFire < 1000) return;
    lastFire = now;
    cb();
  };
  const onMessage = (event: MessageEvent) => {
    const data = event.data as { type?: string } | string | null;
    const kind = typeof data === "string" ? data : data?.type;
    if (kind === "SW_UPDATED" || kind === "UPDATE_AVAILABLE" || kind === "SKIP_WAITING_DONE") fire();
  };
  // ServiceWorkerContainer is an EventTarget in all supporting browsers.
  const container = navigator.serviceWorker as unknown as EventTarget & {
    addEventListener: (type: string, listener: EventListener) => void;
    removeEventListener: (type: string, listener: EventListener) => void;
  };
  // The first service worker install also fires controllerchange (null -> worker).
  // That is not an update, so only a change away from an existing controller counts.
  let hadController = navigator.serviceWorker.controller !== null;
  const onControllerChange = () => {
    if (hadController) fire();
    hadController = true;
  };
  container.addEventListener("message", onMessage as EventListener);
  container.addEventListener("controllerchange", onControllerChange as EventListener);
  return () => {
    container.removeEventListener("message", onMessage as EventListener);
    container.removeEventListener("controllerchange", onControllerChange as EventListener);
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Safely activate a waiting service worker without interrupting local jobs.
 * Polls `isJobActive()` until no job is running (or the timeout elapses),
 * then asks the waiting worker to skip waiting. Never reloads the page;
 * pair with onUpdateAvailable()/controllerchange to reload when idle.
 */
export async function safeActivateUpdate(
  isJobActive: () => boolean,
  options: SafeActivateOptions = {},
): Promise<ActivateResult> {
  const pollIntervalMs = options.pollIntervalMs ?? 500;
  const timeoutMs = options.timeoutMs ?? 60_000;
  if (!isBrowser() || !("serviceWorker" in navigator)) {
    return { activated: false, reason: "unsupported" };
  }
  const deadline = Date.now() + timeoutMs;
  while (isJobActive()) {
    if (Date.now() >= deadline) return { activated: false, reason: "jobs-active" };
    await sleep(pollIntervalMs);
  }
  let registration: ServiceWorkerRegistration | undefined;
  try {
    registration = await navigator.serviceWorker.getRegistration();
  } catch {
    return { activated: false, reason: "no-registration" };
  }
  const waiting = registration?.waiting;
  if (!waiting) return { activated: false, reason: "already-active" };
  const activated = new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 10_000);
    const onChange = () => {
      clearTimeout(timer);
      resolve(true);
    };
    navigator.serviceWorker.addEventListener("controllerchange", onChange, { once: true });
  });
  waiting.postMessage({ type: "SKIP_WAITING" });
  const ok = await activated;
  return ok ? { activated: true, reason: "activated" } : { activated: false, reason: "timeout" };
}

/**
 * Storage usage via navigator.storage.estimate(), plus eviction guidance.
 * Returns null when the API is unavailable (SSR, old browsers).
 * Read-only: never requests persistence, never writes, never transmits.
 */
export async function storageEstimate(): Promise<StorageEstimateResult | null> {
  if (!isBrowser()) return null;
  const storage = navigator.storage;
  if (!storage || typeof storage.estimate !== "function") return null;
  let usage = 0;
  let quota = 0;
  try {
    const estimate = await storage.estimate();
    usage = estimate.usage ?? 0;
    quota = estimate.quota ?? 0;
  } catch {
    return null;
  }
  let persisted = false;
  try {
    persisted = typeof storage.persisted === "function" ? await storage.persisted() : false;
  } catch {
    persisted = false;
  }
  const percentUsed = quota > 0 ? Math.min(100, Math.round((usage / quota) * 100)) : null;
  const toMB = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  const guidance: string[] = [
    "Engines and results stay on this device; clearing site data removes offline packs.",
  ];
  if (percentUsed === null) {
    guidance.push("Quota is unknown on this browser; large packs may fail to cache - free space if downloads fail.");
  } else if (percentUsed >= 80) {
    guidance.push(
      `Storage is ${percentUsed}% full - the browser may evict offline packs. Free space or remove unused packs.`,
    );
  } else {
    guidance.push(`Storage is ${percentUsed}% full - offline packs are safe for now.`);
  }
  if (!persisted) {
    guidance.push("Allow persistent storage when the browser asks, to reduce eviction risk.");
  }
  return {
    usageBytes: usage,
    quotaBytes: quota,
    percentUsed,
    usageMB: toMB(usage),
    quotaMB: toMB(quota),
    guidance,
  };
}
