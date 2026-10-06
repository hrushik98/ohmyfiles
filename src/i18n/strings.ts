// Offline-first UI strings for OhMyFiles (M15).
// No external deps, no network, no telemetry.
// Covers hero/tagline, search, category names (mirrors the filter list in
// src/main.tsx: all/pdf/image/audio/video/document/archive/text/dev),
// common buttons, errors, privacy note, install prompt, and offline status.

export type Locale = "en" | "te";

export const LOCALES: readonly Locale[] = ["en", "te"] as const;
export const DEFAULT_LOCALE: Locale = "en";

const en = {
  appTagline: "Good things. Smaller files. All yours.",
  searchPlaceholder: "What do you want to do?",
  searchHint: "Try \u201ccompress image\u201d",
  searchResults: "Search results",
  searchEmpty: "No tools match that search. Try a format such as PDF, JPG or MP3.",
  categoryPdf: "PDF",
  categoryImage: "Image",
  categoryAudio: "Audio",
  categoryVideo: "Video",
  categoryDocument: "Document",
  categoryArchive: "Archive",
  categoryText: "Text",
  categoryDev: "Developer",
  categoryAll: "All tools",
  buttonSelectFiles: "Select files",
  buttonSelectFile: "Select file",
  buttonProcess: "Process files",
  buttonDownload: "Download",
  buttonDownloadAll: "Download All",
  buttonDownloadZip: "Download ZIP",
  buttonSaveAs: "Save As",
  buttonCancel: "Cancel processing",
  buttonReset: "Clear files",
  buttonProcessAnother: "Process another",
  buttonRetryFailed: "Retry failed files",
  buttonClose: "Close",
  errorEmptyFile: "This file is empty. Choose a file with content.",
  errorUnsupportedFormat: "Unsupported format. Check the supported formats list.",
  errorLimitExceeded: "File exceeds the size limit for this tool.",
  errorProcessingFailed: "We couldn\u2019t process this file.",
  errorCancelled: "Processing cancelled. Your original files are safe.",
  privacyTitle: "Private by design",
  privacyNote: "Your files are processed entirely on your device and are never uploaded.",
  installPrompt: "Install OhMyFiles for offline use",
  installDismiss: "Not now",
  offlineReady: "Offline Ready",
  offlineNotReady: "Offline - required engine unavailable",
  offlineDownloadEngines: "Download engines once. Keep working when the internet doesn\u2019t.",
  statusProcessing: "Processing on your device",
  statusCompleted: "All done. All yours.",
  statusFailed: "Processing failed",
  statusCancelled: "Cancelled",
  commonToolsFound: "tools found",
  commonOnDevice: "All on your device.",
} as const;

export type StringKey = keyof typeof en;

// Telugu translations are best-effort and UNREVIEWED.
// Every unreviewed entry carries a trailing " *" suffix so reviewers can
// spot-check them in the UI. See UNREVIEWED below.
const teRaw: Record<StringKey, string> = {
  appTagline: "మంచి విషయాలు. చిన్న ఫైళ్లు. అన్నీ మీవే.",
  searchPlaceholder: "మీరు ఏమి చేయాలనుకుంటున్నారు?",
  searchHint: "\u201ccompress image\u201d అని ప్రయత్నించండి",
  searchResults: "శోధన ఫలితాలు",
  searchEmpty: "ఆ శోధనకు ఏ సాధనాలు సరిపోలలేదు. PDF, JPG లేదా MP3 వంటి ఫార్మాట్‌ను ప్రయత్నించండి.",
  categoryPdf: "PDF",
  categoryImage: "చిత్రం",
  categoryAudio: "ఆడియో",
  categoryVideo: "వీడియో",
  categoryDocument: "పత్రం",
  categoryArchive: "ఆర్కైవ్",
  categoryText: "పాఠ్యం",
  categoryDev: "డెవలపర్",
  categoryAll: "అన్ని సాధనాలు",
  buttonSelectFiles: "ఫైళ్లను ఎంచుకోండి",
  buttonSelectFile: "ఫైల్‌ను ఎంచుకోండి",
  buttonProcess: "ఫైళ్లను ప్రాసెస్ చేయండి",
  buttonDownload: "డౌన్‌లోడ్ చేయండి",
  buttonDownloadAll: "అన్నీ డౌన్‌లోడ్ చేయండి",
  buttonDownloadZip: "ZIP డౌన్‌లోడ్ చేయండి",
  buttonSaveAs: "ఇలా సేవ్ చేయండి",
  buttonCancel: "ప్రాసెసింగ్ రద్దు చేయండి",
  buttonReset: "ఫైళ్లను తొలగించండి",
  buttonProcessAnother: "మరొకటి ప్రాసెస్ చేయండి",
  buttonRetryFailed: "విఫలమైన ఫైళ్లను మళ్లీ ప్రయత్నించండి",
  buttonClose: "మూసివేయండి",
  errorEmptyFile: "ఈ ఫైల్ ఖాళీగా ఉంది. కంటెంట్ ఉన్న ఫైల్‌ను ఎంచుకోండి.",
  errorUnsupportedFormat: "మద్దతు లేని ఫార్మాట్. మద్దతు ఉన్న ఫార్మాట్ల జాబితా చూడండి.",
  errorLimitExceeded: "ఫైల్ ఈ సాధనం పరిమితిని దాటింది.",
  errorProcessingFailed: "ఈ ఫైల్‌ను ప్రాసెస్ చేయలేకపోయాము.",
  errorCancelled: "ప్రాసెసింగ్ రద్దు చేయబడింది. మీ అసలు ఫైళ్లు సురక్షితంగా ఉన్నాయి.",
  privacyTitle: "గోప్యతతో రూపకల్పన",
  privacyNote: "మీ ఫైళ్లు పూర్తిగా మీ పరికరంలోనే ప్రాసెస్ చేయబడతాయి, ఎప్పుడూ అప్‌లోడ్ చేయబడవు.",
  installPrompt: "ఆఫ్‌లైన్ వాడుక కోసం OhMyFilesను ఇన్‌స్టాల్ చేయండి",
  installDismiss: "ఇప్పుడు వద్దు",
  offlineReady: "ఆఫ్‌లైన్ సిద్ధం",
  offlineNotReady: "ఆఫ్‌లైన్ - అవసరమైన ఇంజిన్ అందుబాటులో లేదు",
  offlineDownloadEngines: "ఇంజిన్లను ఒక్కసారి డౌన్‌లోడ్ చేయండి. ఇంటర్నెట్ లేకపోయినా పని కొనసాగించండి.",
  statusProcessing: "మీ పరికరంలో ప్రాసెస్ అవుతోంది",
  statusCompleted: "అయిపోయింది. అన్నీ మీవే.",
  statusFailed: "ప్రాసెసింగ్ విఫలమైంది",
  statusCancelled: "రద్దు చేయబడింది",
  commonToolsFound: "సాధనాలు కనుగొనబడ్డాయి",
  commonOnDevice: "అన్నీ మీ పరికరంలోనే.",
};

function markUnreviewed(value: string): string {
  return value.endsWith(" *") ? value : `${value} *`;
}

const te = Object.fromEntries(
  Object.entries(teRaw).map(([key, value]) => [key, markUnreviewed(value)]),
) as Record<StringKey, string>;

/** Keys whose Telugu strings are unreviewed machine-assisted translations. */
export const UNREVIEWED: string[] = Object.keys(teRaw);

export const STRINGS: Record<Locale, Record<StringKey, string>> = { en, te };

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "te";
}

/** Look up a UI string. Falls back to English, then to the key itself. */
export function t(locale: Locale, key: StringKey): string {
  return STRINGS[locale]?.[key] ?? en[key] ?? key;
}

const LOCALE_TAGS: Record<Locale, string> = {
  en: "en-US",
  te: "te-IN",
};

/** Locale-aware number formatting. Pure Intl, no network. */
export function formatNumber(locale: Locale, value: number, options?: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(LOCALE_TAGS[locale] ?? "en-US", options).format(value);
  } catch {
    return String(value);
  }
}

/** Locale-aware date formatting. Pure Intl, no network. */
export function formatDate(
  locale: Locale,
  date: Date | number,
  options?: Intl.DateTimeFormatOptions,
): string {
  const value = date instanceof Date ? date : new Date(date);
  try {
    return new Intl.DateTimeFormat(LOCALE_TAGS[locale] ?? "en-US", options).format(value);
  } catch {
    return value.toISOString();
  }
}

/**
 * Minimal plural selection.
 * English and Telugu both use a simple singular (count === 1) vs plural
 * rule for the UI strings in this file, so callers pass both forms:
 * `pluralize(locale, filtered.length, t(locale, "categoryAll"), ...)`.
 */
export function pluralize(locale: Locale, count: number, one: string, other: string): string {
  void locale;
  return count === 1 ? one : other;
}
