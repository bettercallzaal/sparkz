// How a visitor likes the Home page's projects shown: the list (the default) or picture
// cards (Zaal, 24 Dec 2026, ORD-2564). The choice is kept on the visitor's own device only,
// nothing is sent to or saved on the server. Pure, so it is unit-tested.
export type ProjectsView = "list" | "cards";

export const PROJECTS_VIEW_KEY = "sparkz:projects-view";

// Anything that is not exactly "cards" is the list: an empty memory, a blocked one, or a
// value some other code or an old version left there.
export function parseProjectsView(raw: unknown): ProjectsView {
  return raw === "cards" ? "cards" : "list";
}

// Runs inline, before the first paint, inside the element that carries data-view. A
// returning Cards visitor gets cards at once instead of the list and then a jump. If the
// memory cannot be read it does nothing, and the page stays on the list.
export const PROJECTS_VIEW_BOOT = `try{if(localStorage.getItem(${JSON.stringify(
  PROJECTS_VIEW_KEY,
)})==="cards")document.currentScript.parentElement.setAttribute("data-view","cards")}catch(e){}`;
