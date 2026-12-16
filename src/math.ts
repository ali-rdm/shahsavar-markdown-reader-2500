import katex from "katex";
import "katex/dist/katex.min.css";

export function renderFormulas(container: HTMLElement) {
  for (const formula of container.querySelectorAll<HTMLElement>("[data-math]:not([data-math-rendered], [hidden] *)")) {
    const result = document.createElement("span");
    try {
      katex.render(formula.dataset.math!, result, {
        displayMode: formula.hasAttribute("data-display-math"),
        trust: false,
        maxExpand: 1000,
        maxSize: 20,
      });
    } catch (error) {
      if (error instanceof katex.ParseError) continue;
      throw error;
    }
    formula.append(result);
    formula.dataset.mathRendered = "";
  }
}
