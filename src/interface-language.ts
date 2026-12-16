import { invoke } from "@tauri-apps/api/core";

export type InterfaceLanguage = "fa" | "en";

const storageKey = "shahsavar.interface-language";
const localizedAttributes = [
  ["aria-label", "data-en-label"],
  ["title", "data-en-title"],
  ["placeholder", "data-en-placeholder"],
] as const;
const initialText = new WeakMap<HTMLElement, string>();
const initialAttributes = new WeakMap<HTMLElement, Map<string, string>>();

export function text(fa: string, en: string) {
  return document.documentElement.lang === "en" ? en : fa;
}

export function setText(element: HTMLElement, fa: string, en: string) {
  initialText.set(element, fa);
  element.dataset.en = en;
  element.textContent = text(fa, en);
}

export function setLocalizedAttribute(element: HTMLElement, attribute: "aria-label" | "title", fa: string, en: string) {
  const saved = initialAttributes.get(element) ?? new Map<string, string>();
  saved.set(attribute, fa);
  initialAttributes.set(element, saved);
  element.setAttribute(attribute === "title" ? "data-en-title" : "data-en-label", en);
  element.setAttribute(attribute, text(fa, en));
}

export function localize(root: ParentNode) {
  for (const element of root.querySelectorAll<HTMLElement>("[data-en]")) {
    if (!initialText.has(element)) initialText.set(element, element.textContent ?? "");
    element.textContent = text(initialText.get(element)!, element.dataset.en!);
  }
  for (const [attribute, english] of localizedAttributes) {
    for (const element of root.querySelectorAll<HTMLElement>(`[${english}]`)) {
      const saved = initialAttributes.get(element) ?? new Map<string, string>();
      if (!saved.has(attribute)) saved.set(attribute, element.getAttribute(attribute) ?? "");
      initialAttributes.set(element, saved);
      element.setAttribute(attribute, text(saved.get(attribute)!, element.getAttribute(english)!));
    }
  }
}

export async function initializeInterfaceLanguage(desktop: boolean) {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(storageKey);
  } catch { /* Detect the language for this session when storage is disabled. */ }
  if (saved === "fa" || saved === "en") {
    setInterfaceLanguage(saved, false);
    return;
  }

  const systemLanguage = desktop
    ? await invoke<InterfaceLanguage>("system_interface_language").catch(() => undefined)
    : undefined;
  const language = systemLanguage ?? navigator.language.toLowerCase().split("-")[0];
  setInterfaceLanguage(language === "fa" ? "fa" : "en");
}

export function setInterfaceLanguage(language: InterfaceLanguage, remember = true) {
  document.documentElement.lang = language;
  document.documentElement.dir = language === "en" ? "ltr" : "rtl";
  localize(document);
  if (!remember) return;
  try {
    localStorage.setItem(storageKey, language);
  } catch { /* The language still applies for this session. */ }
}
