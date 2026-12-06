/* GlobalAsset ad-placement previews only.
 * Third-party advertising remains disabled. No publisher scripts or IDs load here.
 * An eligible adult publisher account holder must review and authorize any future integration.
 */
window.GLOBALASSET_ADS = Object.freeze({
  enabled: false,
  previewMode: true,
  networks: Object.freeze({
    adsense: Object.freeze({ enabled: false, publisherId: "" }),
    adsterra: Object.freeze({ enabled: false, publisherId: "" }),
    hilltopads: Object.freeze({ enabled: false, publisherId: "" })
  }),
  placements: Object.freeze({
    leaderboard: false,
    inContent: false,
    sidebar: false,
    footer: false
  })
});

document.addEventListener("DOMContentLoaded", () => {
  // Homepage placements already contain their size labels.
  document.querySelectorAll(".ga-ad-slot[data-ad-slot]").forEach((slot) => {
    slot.hidden = false;
    slot.removeAttribute("aria-hidden");
    slot.setAttribute("aria-label", "Advertisement preview; no live ads are running");
    addPreviewNote(slot);
  });

  // Turn the Blog page's empty reserved slots into clearly labelled previews.
  const blogSlots = {
    leaderboard: { label: "Advertisement preview", size: "Leaderboard placement · 728 × 90" },
    inContent: { label: "Advertisement preview", size: "In-content placement · 300 × 250" },
    footer: { label: "Advertisement preview", size: "Footer placement · responsive banner" }
  };
  document.querySelectorAll(".ga-ad-reserved[data-ad-slot]").forEach((slot) => {
    const details = blogSlots[slot.dataset.adSlot];
    if (!details) return;
    slot.classList.add("ga-ad-slot");
    slot.classList.add(slot.dataset.adSlot === "leaderboard" ? "ga-ad-slot--leaderboard" :
      slot.dataset.adSlot === "inContent" ? "ga-ad-slot--rectangle" : "ga-ad-slot--responsive");
    const label = document.createElement("span");
    label.className = "ga-ad-label";
    label.textContent = details.label;
    const size = document.createElement("span");
    size.className = "ga-ad-placeholder";
    size.textContent = details.size;
    slot.replaceChildren(label, size);
    slot.hidden = false;
    slot.removeAttribute("aria-hidden");
    slot.setAttribute("aria-label", "Advertisement preview; no live ads are running");
    addPreviewNote(slot);
  });

  function addPreviewNote(slot) {
    if (slot.querySelector(".ga-ad-preview-note")) return;
    const note = document.createElement("span");
    note.className = "ga-ad-preview-note";
    note.textContent = "Preview only · live advertising is not enabled";
    slot.appendChild(note);
  }
});
