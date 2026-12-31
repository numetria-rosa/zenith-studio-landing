/* The dark / light switch, shared by all of Zeen's pages. Dark is the default; the choice is kept in this browser.
   Loaded in <head> so a light page never flashes dark. */
(function () {
  var root = document.documentElement, KEY = "zs-theme";
  var LABEL = { en: "Light mode", fr: "Mode clair", es: "Modo claro", it: "Modalità chiara", de: "Heller Modus", sv: "Ljust läge", ar: "الوضع الفاتح" };
  function set(light) { if (light) root.setAttribute("data-theme", "light"); else root.removeAttribute("data-theme"); }
  function mark() {
    document.querySelectorAll("[data-theme-toggle]").forEach(function (b) {
      b.setAttribute("aria-label", LABEL[root.lang.slice(0, 2)] || LABEL.en);
      b.setAttribute("aria-pressed", String(root.getAttribute("data-theme") === "light"));
    });
  }
  try { set(localStorage.getItem(KEY) === "light"); } catch (e) { /* storage blocked: stays dark */ }
  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest("[data-theme-toggle]")) return;
    var light = root.getAttribute("data-theme") !== "light";
    set(light); mark();
    try { localStorage.setItem(KEY, light ? "light" : "dark"); } catch (e) { /* not remembered */ }
  });
  document.addEventListener("DOMContentLoaded", mark);
})();
