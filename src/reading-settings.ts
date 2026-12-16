import { text } from "./interface-language";

type Theme = "system" | "light" | "dark";
type Alignment = "start" | "right" | "left" | "center" | "justify";

type Settings = {
  mermaid: boolean;
  latex: boolean;
  theme: Theme;
  alignment: Alignment;
  fontSize: number;
};

const themes = ["system", "light", "dark"];
const alignments = ["start", "right", "left", "center", "justify"];
const defaults: Settings = { theme: "system", alignment: "start", fontSize: 17, mermaid: false, latex: false };
const storageKey = "markdown-reader.preferences";
const persianNumbers = new Intl.NumberFormat("fa");

function loadSettings(min: number, max: number): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as Partial<Settings> | null;
    if (!saved) return { ...defaults };
    const { theme, fontSize, alignment } = saved;
    return {
      mermaid: saved.mermaid === true,
      latex: saved.latex === true,
      theme: theme && themes.includes(theme) ? theme : defaults.theme,
      alignment: alignment && alignments.includes(alignment) ? alignment : defaults.alignment,
      fontSize: typeof fontSize === "number" && Number.isInteger(fontSize)
        && fontSize >= min && fontSize <= max ? fontSize : defaults.fontSize,
    };
  } catch {
    return { ...defaults };
  }
}

export function setupReadingSettings(preview: HTMLElement, refreshDiagrams: () => void, refreshMath: () => void) {
  const panel = document.querySelector<HTMLDetailsElement>("#reading-settings")!;
  const summary = panel.querySelector("summary")!;
  const theme = panel.querySelector<HTMLSelectElement>("#reading-theme")!;
  const alignment = panel.querySelector<HTMLSelectElement>("#reading-alignment")!;
  const fontSize = panel.querySelector<HTMLInputElement>("#reading-font-size")!;
  const fontValue = panel.querySelector<HTMLOutputElement>("#reading-font-value")!;
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mermaid = panel.querySelector<HTMLInputElement>("#reading-mermaid")!;
  const latex = panel.querySelector<HTMLInputElement>("#reading-latex")!;
  const settings = loadSettings(Number(fontSize.min), Number(fontSize.max));

  function applyTheme() {
    const previous = document.documentElement.dataset.theme;
    document.documentElement.dataset.theme = settings.theme === "system"
      ? (systemDark.matches ? "dark" : "light")
      : settings.theme;
    if (previous && previous !== document.documentElement.dataset.theme && settings.mermaid) refreshDiagrams();
  }

  function applyReaderSettings() {
    preview.dataset.alignment = settings.alignment;
    preview.style.setProperty("--reading-font-size", `${settings.fontSize}px`);
    const size = text(`${persianNumbers.format(settings.fontSize)} پیکسل`, `${settings.fontSize} px`);
    fontValue.value = size;
    fontSize.setAttribute("aria-valuetext", size);
  }

  function saveSettings() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(settings));
    } catch {
      // Reading controls still work for this session when storage is unavailable.
    }
  }

  theme.value = settings.theme;
  mermaid.checked = settings.mermaid;
  mermaid.addEventListener("change", () => {
    settings.mermaid = mermaid.checked;
    saveSettings();
    refreshDiagrams();
  });
  latex.checked = settings.latex;
  latex.addEventListener("change", () => {
    settings.latex = latex.checked;
    saveSettings();
    refreshMath();
  });
  alignment.value = settings.alignment;
  fontSize.value = String(settings.fontSize);
  applyTheme();
  applyReaderSettings();
  document.addEventListener("interface-language-changed", applyReaderSettings);

  systemDark.addEventListener("change", applyTheme);
  theme.addEventListener("change", () => {
    settings.theme = theme.value as Theme;
    applyTheme();
    saveSettings();
  });
  alignment.addEventListener("change", () => {
    settings.alignment = alignment.value as Alignment;
    applyReaderSettings();
    saveSettings();
  });
  fontSize.addEventListener("input", () => {
    settings.fontSize = fontSize.valueAsNumber;
    applyReaderSettings();
  });
  fontSize.addEventListener("change", saveSettings);

  document.addEventListener("pointerdown", (event) => {
    if (panel.open && event.target instanceof Node && !panel.contains(event.target)) panel.open = false;
  });
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && panel.open) {
      event.preventDefault();
      panel.open = false;
      summary.focus();
    }
  });
  return settings;
}
