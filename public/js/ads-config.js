/* GlobalAsset live ad placements.
 * Publisher-provided Adsterra and HilltopAds tags are loaded once per page.
 * Remove a placement here if its network account or zone is disabled.
 */
(() => {
  "use strict";

  const ADSTERRA = {
    rectangle: { key: "dec8c1704fc8d302426c28452ccd1702", width: 300, height: 250 },
    leaderboard: { key: "b9b98cf4c86368afe714510e665ace94", width: 728, height: 90 },
    skyscraper: { key: "ea8675774d46d1c2c0ed1a237960d9d1", width: 160, height: 300 },
    mobile: { key: "4a355be13675ef0bc77ae41bdcfa36ec", width: 320, height: 50 }
  };
  const HILLTOP_SCRIPTS = [
    "https://untimely-hello.com/blX.V_s/drGnlu0/YjWDcv/je/mk9tu/ZiU/l_k/PqTxc/2uOxT/kFzDMLzyMCtcNszBYm5rOATqMXzNNXwQ",
    "https://untimely-hello.com/bUXEV.sKdfGHl/0lY/WecP/IeKm/9/uIZCULlokCPVT-c/2-OhT/ktz/MpTbc/tfNLzSYP5/OtTBMbyhMBQR"
  ];

  const createSlot = (id, className, label) => {
    let slot = document.querySelector('[data-ad-slot="' + id + '"]');
    if (slot) return slot;
    slot = document.createElement("div");
    slot.className = "ga-ad-slot " + className;
    slot.dataset.adSlot = id;
    slot.setAttribute("aria-label", "Advertisement");
    const caption = document.createElement("span");
    caption.className = "ga-ad-label";
    caption.textContent = label || "Advertisement";
    slot.appendChild(caption);
    return slot;
  };

  function loadAdsterraFrame(slot, unit) {
    if (!slot || slot.dataset.adLoaded === "true") return;
    slot.dataset.adLoaded = "true";
    slot.hidden = false;
    slot.replaceChildren();
    const frame = document.createElement("iframe");
    frame.title = "Advertisement";
    frame.width = String(unit.width);
    frame.height = String(unit.height);
    frame.loading = "lazy";
    frame.referrerPolicy = "no-referrer-when-downgrade";
    frame.scrolling = "no";
    frame.style.cssText = "display:block;border:0;margin:0 auto;max-width:100%;";
    frame.srcdoc = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;overflow:hidden"><script>var atOptions={key:"' + unit.key + '",format:"iframe",height:' + unit.height + ',width:' + unit.width + ',params:{}};<\/script><script data-cfasync="false" src="https://bicea.org/22/' + unit.key + '"><\/script></body></html>';
    slot.appendChild(frame);
  }

  function loadAdsterraContainer(slot) {
    if (!slot || slot.dataset.adLoaded === "true") return;
    slot.dataset.adLoaded = "true";
    slot.hidden = false;
    slot.replaceChildren();
    const container = document.createElement("div");
    container.id = "container-306c698149748a2c110f74ac6686180c";
    slot.appendChild(container);
    const script = document.createElement("script");
    script.src = "https://bicea.org/21/306c698149748a2c110f74ac6686180c";
    script.async = true;
    script.fetchPriority = "high";
    script.setAttribute("data-cfasync", "false");
    slot.appendChild(script);
  }

  function loadHilltop() {
    HILLTOP_SCRIPTS.forEach((src) => {
      if (document.querySelector('script[data-globalasset-hilltop="' + src + '"]')) return;
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.referrerPolicy = "no-referrer-when-downgrade";
      script.dataset.globalassetHilltop = src;
      document.head.appendChild(script);
    });
  }

  function initAds() {
    const homeLeaderboard = document.querySelector('[data-ad-slot="home-leaderboard"]');
    if (homeLeaderboard) loadAdsterraFrame(homeLeaderboard, ADSTERRA.leaderboard);

    const homeRectangle = document.querySelector('[data-ad-slot="home-rectangle"]');
    if (homeRectangle) loadAdsterraFrame(homeRectangle, ADSTERRA.rectangle);

    const homeMain = document.querySelector("main");
    if (homeMain && homeRectangle) {
      const nativeSlot = createSlot("home-native", "ga-ad-slot--responsive", "Sponsored");
      homeRectangle.insertAdjacentElement("afterend", nativeSlot);
      loadAdsterraContainer(nativeSlot);

      const skyscraperSlot = createSlot("home-skyscraper", "ga-ad-slot--responsive", "Advertisement");
      nativeSlot.insertAdjacentElement("afterend", skyscraperSlot);
      loadAdsterraFrame(skyscraperSlot, ADSTERRA.skyscraper);

      const mobileSlot = createSlot("home-mobile-banner", "ga-ad-slot--responsive", "Advertisement");
      homeMain.appendChild(mobileSlot);
      loadAdsterraFrame(mobileSlot, ADSTERRA.mobile);
    }

    const blogLeaderboard = document.querySelector('[data-ad-slot="leaderboard"]');
    if (blogLeaderboard) loadAdsterraFrame(blogLeaderboard, ADSTERRA.leaderboard);
    const blogInContent = document.querySelector('[data-ad-slot="inContent"]');
    if (blogInContent) loadAdsterraFrame(blogInContent, ADSTERRA.rectangle);
    const blogFooter = document.querySelector('[data-ad-slot="footer"]');
    if (blogFooter) loadAdsterraFrame(blogFooter, ADSTERRA.mobile);

    // Both HilltopAds publisher scripts are included as supplied.
    loadHilltop();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAds, { once: true });
  } else {
    initAds();
  }
})();
