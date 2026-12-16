document.documentElement.classList.add("js-enhanced");

const heroOffer = document.querySelector(".hero-offer");
const heroMinimise = document.querySelector(".hero-minimise");

if (heroOffer && heroMinimise) {
  heroMinimise.addEventListener("click", () => {
    const isMinimised = heroOffer.classList.toggle("is-minimised");
    const icon = heroMinimise.querySelector("[aria-hidden='true']");
    const label = heroMinimise.querySelector(".visually-hidden");

    heroMinimise.setAttribute("aria-expanded", String(!isMinimised));
    if (icon) icon.textContent = isMinimised ? "+" : "−";
    if (label) label.textContent = isMinimised ? "Expand hiring brief" : "Minimise hiring brief";
    sendEvent("hero_brief_toggle", { state: isMinimised ? "minimised" : "expanded" });
  });
}

document.querySelectorAll(".departure-row").forEach((row, rowIndex) => {
  let characterIndex = 0;
  row.querySelectorAll("[data-flap-text]").forEach((field) => {
    const label = field.dataset.flapText || field.textContent.trim();
    const fragment = document.createDocumentFragment();
    const accessibleLabel = document.createElement("span");

    field.classList.add("split-flap-word");
    field.textContent = "";
    accessibleLabel.className = "visually-hidden";
    accessibleLabel.textContent = label;
    fragment.appendChild(accessibleLabel);

    for (const character of label) {
      const tile = document.createElement("span");
      tile.className = character === " " ? "flap-char is-space" : "flap-char";
      tile.textContent = character === " " ? "\u00a0" : character;
      tile.setAttribute("aria-hidden", "true");
      tile.style.setProperty("--flap-index", characterIndex);
      tile.style.setProperty("--row-index", rowIndex);
      fragment.appendChild(tile);
      characterIndex += 1;
    }

    field.appendChild(fragment);
    characterIndex += 1;
  });
});

function sendEvent(eventName, parameters = {}) {
  if (typeof window.gtag !== "function") return;
  window.gtag("event", eventName, parameters);
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-track]");
  if (!target) return;

  sendEvent(target.dataset.track, {
    link_url: target.href || undefined,
    link_text: target.textContent.trim().replace(/\s+/g, " ").slice(0, 100),
    field_note: target.dataset.note || undefined,
  });
});

const revealTargets = document.querySelectorAll(".briefing-section");
const revealObserver = new IntersectionObserver((entries, observer) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add("is-in-view");
    observer.unobserve(entry.target);
  }
}, { rootMargin: "0px 0px -12%", threshold: 0.08 });

revealTargets.forEach((target) => revealObserver.observe(target));

const viewedWorkCards = new Set();
const workCardObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting || entry.intersectionRatio < 0.45) continue;
    const title = entry.target.querySelector("h3")?.textContent.trim() || entry.target.id || "unknown";
    if (viewedWorkCards.has(title)) continue;
    viewedWorkCards.add(title);
    sendEvent("selected_work_view", { work_title: title, open_source: "scroll" });
  }
}, { threshold: [0.45] });

document.querySelectorAll(".work-story-card").forEach((card) => workCardObserver.observe(card));

const reachedDepths = new Set();
const depthMarks = [25, 50, 75, 90];

function recordScrollDepth() {
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  if (scrollable <= 0) return;
  const depth = Math.round((window.scrollY / scrollable) * 100);

  for (const mark of depthMarks) {
    if (depth < mark || reachedDepths.has(mark)) continue;
    reachedDepths.add(mark);
    sendEvent("scroll_depth", { percent_scrolled: mark });
  }
}

window.addEventListener("scroll", recordScrollDepth, { passive: true });
