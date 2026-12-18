// Loaded as a classic script in <head> so the chosen theme applies before the
// first paint. Without a saved choice the page follows the system setting.
(() => {
  const STORAGE_KEY = "uol-theme";
  const CHOICES = ["system", "light", "dark"];
  const root = document.documentElement;

  function saved() {
    try {
      const value = localStorage.getItem(STORAGE_KEY);
      return CHOICES.includes(value) ? value : "system";
    } catch {
      return "system";
    }
  }

  function apply(choice) {
    if (choice === "light" || choice === "dark") root.dataset.theme = choice;
    else delete root.dataset.theme;
  }

  apply(saved());

  document.addEventListener("DOMContentLoaded", () => {
    const buttons = [...document.querySelectorAll("[data-theme-choice]")];

    function sync() {
      const current = root.dataset.theme || "system";
      for (const button of buttons) {
        button.setAttribute("aria-pressed", String(button.dataset.themeChoice === current));
      }
    }

    for (const button of buttons) {
      button.addEventListener("click", () => {
        const choice = button.dataset.themeChoice;
        try {
          if (choice === "system") localStorage.removeItem(STORAGE_KEY);
          else localStorage.setItem(STORAGE_KEY, choice);
        } catch {
          // The choice still applies to this page view.
        }
        apply(choice);
        sync();
      });
    }

    // Keep other open tabs in step.
    window.addEventListener("storage", (event) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      apply(saved());
      sync();
    });

    sync();
  });
})();
