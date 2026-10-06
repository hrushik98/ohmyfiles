// Feedback diagnostics for OhMyFiles.
// Guidance for callers:
// - Always show the user a preview of the exact diagnostic payload before sending.
// - Require explicit opt-in consent such as a checked box plus a Send button.
// - Never send automatically on error, on load, or in the background.
// - Never auto-attach files, filenames, file content, blobs, object URLs,
//   OPFS paths, history records, or any user content.
// - Only include toolId and errorCode strings the user has seen in the UI.
// - This module uses only local browser APIs and performs no network calls.

export const APP_VERSION = "0.1.0";

export interface DiagnosticStorageEstimate {
  quota?: number;
  usage?: number;
}

export interface DiagnosticSummary {
  appVersion: string;
  userAgent: string;
  languages: string[];
  onLine: boolean;
  storageEstimate?: DiagnosticStorageEstimate;
  swState?: string;
  toolId?: string;
  errorCode?: string;
}

export interface DiagnosticInput {
  toolId?: string;
  errorCode?: string;
}

function localUserAgent(): string {
  if (typeof navigator === "undefined") return "unknown";
  return navigator.userAgent ?? "unknown";
}

function localLanguages(): string[] {
  if (typeof navigator === "undefined") return [];
  const langs = navigator.languages;
  if (Array.isArray(langs) && langs.length > 0) return [...langs];
  const single = navigator.language;
  return single ? [single] : [];
}

function localOnLine(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine;
}

async function localStorageEstimate(): Promise<DiagnosticStorageEstimate | undefined> {
  try {
    if (typeof navigator === "undefined") return undefined;
    const storage = navigator.storage;
    if (!storage?.estimate) return undefined;
    const estimate = await storage.estimate();
    const result: DiagnosticStorageEstimate = {};
    if (typeof estimate.quota === "number") result.quota = estimate.quota;
    if (typeof estimate.usage === "number") result.usage = estimate.usage;
    return result;
  } catch {
    return undefined;
  }
}

async function localServiceWorkerState(): Promise<string | undefined> {
  try {
    if (typeof navigator === "undefined") return undefined;
    const container = navigator.serviceWorker;
    if (!container) return "unsupported";
    if (container.controller) return container.controller.state ?? "activated";
    return "uncontrolled";
  } catch {
    return undefined;
  }
}

export async function buildDiagnosticSummary(input?: DiagnosticInput): Promise<DiagnosticSummary> {
  const [storageEstimate, swState] = await Promise.all([
    localStorageEstimate(),
    localServiceWorkerState(),
  ]);

  const summary: DiagnosticSummary = {
    appVersion: APP_VERSION,
    userAgent: localUserAgent(),
    languages: localLanguages(),
    onLine: localOnLine(),
  };

  if (storageEstimate !== undefined) summary.storageEstimate = storageEstimate;
  if (swState !== undefined) summary.swState = swState;
  if (input?.toolId) summary.toolId = input.toolId;
  if (input?.errorCode) summary.errorCode = input.errorCode;

  return summary;
}
