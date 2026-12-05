/*
 * GlobalAsset advertising configuration.
 * Advertising is intentionally OFF. Do not add network scripts until the
 * responsible adult account holder has approval and has reviewed each
 * network's current publisher policies and consent requirements.
 *
 * Never place publisher IDs, API keys, or private credentials in public code.
 */
window.GLOBALASSET_ADS = Object.freeze({
  enabled: false,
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

// Safety guard: reserved ad containers remain hidden unless a future,
// reviewed integration explicitly changes the configuration.
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll("[data-ad-slot]").forEach((slot) => {
    slot.hidden = true;
    slot.setAttribute("aria-hidden", "true");
  });
});