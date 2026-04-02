// src/webview/instagram-inject.ts
// ---------------------------------------------------------
// JS injected into the Instagram WebView.
//
// What it does:
//   1. Hides Instagram's bottom nav entirely (we render our own in RN).
//   2. Blocks /reels/ navigation at all layers.
//   3. Hides "Use the app" / "Open in app" banners.
//   4. Forces dark/light mode via matchMedia override.
//   5. Detects dialog overlays (comments, shares) and notifies RN.
//
// Toggle HIDE_REELS to false to stop blocking /reels/ URLs.
// ---------------------------------------------------------

/** Set to false to restore Reels navigation. */
const HIDE_REELS = true;

/**
 * Build JS to inject BEFORE page content loads.
 * Patches window.matchMedia so Instagram's scripts see our forced
 * prefers-color-scheme value from the start.
 */
export function buildInstagramPreloadInjection(
  darkMode: "dark" | "light" | "system"
): string {
  if (darkMode === "system") return "true;";

  const forceDark = darkMode === "dark";

  return `
(function() {
  'use strict';
  var _orig = window.matchMedia.bind(window);
  window.__dg_origMatchMedia = _orig;
  window.matchMedia = function(query) {
    var result = _orig(query);
    if (query && query.indexOf('prefers-color-scheme') !== -1) {
      var wantsDark = ${String(forceDark)};
      var isDark = query.indexOf('dark') !== -1;
      var isLight = query.indexOf('light') !== -1;
      var matches = (wantsDark && isDark) || (!wantsDark && isLight);
      return Object.create(result, {
        matches: { value: matches, configurable: true, enumerable: true }
      });
    }
    return result;
  };
})();
true;
`;
}

export type IgWebViewMode = "full" | "dm-only";

/**
 * Build the injection JS string.
 * @param darkMode - "dark" | "light" | "system" — controls IG theme.
 * @param mode - "full" (feed + DMs, no reels) or "dm-only" (only /direct/).
 */
export function buildInstagramInjection(
  darkMode: "dark" | "light" | "system",
  mode: IgWebViewMode = "full"
): string {
  const colorScheme =
    darkMode === "dark" ? "dark" :
    darkMode === "light" ? "light" :
    "";

  return `
(function DoomGuardInjection() {
  'use strict';

  // ── 1: Color scheme / dark mode ───────────────────────

  function injectColorScheme() {
    var scheme = '${colorScheme}';
    if (!scheme) return;
    // Meta tag for older browsers
    var existing = document.querySelector('meta[name="color-scheme"]');
    if (existing) existing.remove();
    var meta = document.createElement('meta');
    meta.name = 'color-scheme';
    meta.content = scheme;
    document.head.appendChild(meta);
    // CSS property on root — forces prefers-color-scheme for the page
    document.documentElement.style.colorScheme = scheme;

    // Re-patch matchMedia in case it was restored by Instagram
    var _orig = window.__dg_origMatchMedia || window.matchMedia.bind(window);
    window.__dg_origMatchMedia = _orig;
    var wantsDark = scheme === 'dark';
    window.matchMedia = function(query) {
      var result = _orig(query);
      if (query && query.indexOf('prefers-color-scheme') !== -1) {
        var isDark = query.indexOf('dark') !== -1;
        var isLight = query.indexOf('light') !== -1;
        var matches = (wantsDark && isDark) || (!wantsDark && isLight);
        return Object.create(result, {
          matches: { value: matches, configurable: true, enumerable: true }
        });
      }
      return result;
    };
  }

  // ── 2: CSS — hide IG bottom nav, app banners, add padding ──

  function injectCSS() {
    if (document.getElementById('doomguard-css')) return;
    var style = document.createElement('style');
    style.id = 'doomguard-css';
    var rules = [
      // Hide "Use the app" / "Open in app" banners
      '[class*="Banner"] { display: none !important; }',
      'a[href*="play.google.com"] { display: none !important; }',
      'a[href*="itunes.apple.com"] { display: none !important; }',
      '[class*="open-in-app"] { display: none !important; }',
      '[class*="OpenInApp"] { display: none !important; }',
      // Remove any bottom spacing Instagram adds for its own nav
      'body { padding-bottom: 0px !important; }',
      // Aggressively hide IG bottom nav via CSS — catches nav even before JS runs
      '[data-dg-hidden="nav"], [data-dg-hidden="nav-wrapper"] { display: none !important; }',
    ];

    // DM-only mode: no extra CSS rules here — back button removal is
    // handled in JS (hideDmBackButtons) which removes elements from DOM.

    style.textContent = rules.join('\\n');
    document.head.appendChild(style);
  }

  // ── 3: Hide Instagram's bottom nav bar ────────────────

  function hideElement(el) {
    el.style.display = 'none';
    el.setAttribute('data-dg-hidden', 'nav');
    // Also hide any fixed/sticky parent wrappers (Instagram wraps nav in a fixed div)
    var parent = el.parentElement;
    while (parent && parent !== document.body) {
      var ps = window.getComputedStyle(parent);
      if (ps.position === 'fixed' || ps.position === 'sticky') {
        var pr = parent.getBoundingClientRect();
        if (pr.top > window.innerHeight / 2 && pr.height < 120) {
          parent.style.display = 'none';
          parent.setAttribute('data-dg-hidden', 'nav-wrapper');
        }
      }
      parent = parent.parentElement;
    }
  }

  function hideInstagramNav() {
    // Re-check even if previously hidden — Instagram SPA can recreate nav elements
    var existing = document.querySelectorAll('[data-dg-hidden="nav"]');
    for (var e = 0; e < existing.length; e++) {
      existing[e].style.display = 'none';
    }
    var existingWrap = document.querySelectorAll('[data-dg-hidden="nav-wrapper"]');
    for (var e = 0; e < existingWrap.length; e++) {
      existingWrap[e].style.display = 'none';
    }

    // Strategy 1: nav/navigation containing a home link near the bottom
    var navs = document.querySelectorAll('nav, [role="navigation"]');
    for (var i = 0; i < navs.length; i++) {
      if (navs[i].getAttribute('data-dg-hidden')) continue;
      if (navs[i].querySelector('a[href="/"]')) {
        var rect = navs[i].getBoundingClientRect();
        if (rect.top > window.innerHeight / 2) {
          hideElement(navs[i]);
          return;
        }
      }
    }

    // Strategy 2: Fixed/sticky element near the bottom with multiple links
    var candidates = document.querySelectorAll('div, nav, footer, section');
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i].getAttribute('data-dg-hidden')) continue;
      var cs = window.getComputedStyle(candidates[i]);
      if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
      var r = candidates[i].getBoundingClientRect();
      if (r.bottom < window.innerHeight - 20) continue;
      if (r.top < window.innerHeight / 2) continue;
      if (r.height > 120 || r.height < 30) continue;
      var links = candidates[i].querySelectorAll('a');
      if (links.length >= 3) {
        hideElement(candidates[i]);
        return;
      }
    }

    // Strategy 3: Home link near bottom — walk up to find container
    var homeLinks = document.querySelectorAll('a[href="/"]');
    for (var i = 0; i < homeLinks.length; i++) {
      var rect = homeLinks[i].getBoundingClientRect();
      if (rect.top > window.innerHeight - 120) {
        var el = homeLinks[i].parentElement;
        while (el && el !== document.body) {
          var elRect = el.getBoundingClientRect();
          if (elRect.height < 120 && el.querySelectorAll('a').length >= 3) {
            hideElement(el);
            return;
          }
          el = el.parentElement;
        }
      }
    }
  }

  // ── 4: Dismiss "Use the app" banners ──────────────────

  function dismissAppBanners() {
    // Click any close/dismiss buttons in app-related banners
    document.querySelectorAll('button, [role="button"]').forEach(function(btn) {
      var ariaLabel = btn.getAttribute('aria-label') || '';
      var text = (btn.textContent || '').trim();
      if (ariaLabel === 'Close' || ariaLabel === 'Dismiss' || text === '\\u2715' || text === '\\u00d7' || text === 'Not Now' || text === 'Not now') {
        var parent = btn.parentElement;
        if (parent) {
          var parentText = parent.textContent || '';
          if (parentText.indexOf('app') !== -1 || parentText.indexOf('App') !== -1 ||
              parentText.indexOf('Use the') !== -1 || parentText.indexOf('Open in') !== -1 ||
              parentText.indexOf('Get the') !== -1 || parentText.indexOf('experience') !== -1) {
            btn.click();
          }
        }
      }
    });

    // Find "Use the app" / "Open in app" text and walk up to hide the overlay
    document.querySelectorAll('a, button, div, span, p').forEach(function(el) {
      var text = (el.textContent || '').trim();
      if (text === 'Use the app' || text === 'Open in app' || text === 'Get the app' ||
          text === 'Use app' || text === 'Open app') {
        // Walk up to find the overlay/modal container (fixed/absolute positioned ancestor)
        var container = el.parentElement;
        while (container && container !== document.body) {
          var cs = window.getComputedStyle(container);
          if (cs.position === 'fixed' || cs.position === 'absolute') {
            container.style.display = 'none';
            break;
          }
          container = container.parentElement;
        }
        // Also hide immediate wrapper
        var banner = el.closest('div[style], section, [class]');
        if (banner && banner !== document.body) {
          banner.style.display = 'none';
        }
      }
    });

    // Also click "Not now" / "Log In" dismissals on login-gate overlays
    document.querySelectorAll('button, a, [role="button"]').forEach(function(el) {
      var text = (el.textContent || '').trim();
      if (text === 'Not Now' || text === 'Not now') {
        el.click();
      }
    });
  }

  // ── 5: Extract profile pic, profile URL, and unread count ──

  var lastProfilePic = '';
  var lastUnread = -1;

  function extractUserData() {
    var navEl = document.querySelector('[data-dg-hidden="nav"]');

    // --- Profile picture ---
    // Instagram marks the user's own profile pic with alt="username's profile picture"
    // We ONLY look in the hidden nav to avoid picking up other people's avatars
    if (navEl) {
      var profileImg = navEl.querySelector('img[alt*="profile picture"]');
      if (profileImg) {
        var src = profileImg.getAttribute('src') || '';
        if (src && src !== lastProfilePic) {
          lastProfilePic = src;
          window.ReactNativeWebView && window.ReactNativeWebView.postMessage(
            JSON.stringify({ type: 'PROFILE_PIC', url: src })
          );
        }
      }
    }

    // --- Unread message count ---
    // Instagram uses: aria-label="Direct messaging - N new notifications link"
    var unread = 0;
    var dmLabel = document.querySelector('[aria-label*="Direct messaging"]');
    if (dmLabel) {
      var label = dmLabel.getAttribute('aria-label') || '';
      var match = label.match(/(\\d+)\\s*new/);
      if (match) unread = parseInt(match[1], 10);
    }

    if (unread !== lastUnread) {
      lastUnread = unread;
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(
        JSON.stringify({ type: 'UNREAD_COUNT', count: unread })
      );
    }
  }

  // ── 6: Block /reels/ navigation ───────────────────────

  if (${HIDE_REELS}) {
    document.addEventListener('click', function(e) {
      var anchor = e.target.closest ? e.target.closest('a') : null;
      if (!anchor) return;
      var href = anchor.getAttribute('href') || '';
      if (href.indexOf('/reels') !== -1) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);

    var origPush = history.pushState.bind(history);
    var origReplace = history.replaceState.bind(history);

    function guarded(original, state, title, url) {
      if (typeof url === 'string' && url.indexOf('/reels') !== -1) return;
      return original(state, title, url);
    }

    history.pushState = function(s, t, u) { return guarded(origPush, s, t, u); };
    history.replaceState = function(s, t, u) { return guarded(origReplace, s, t, u); };
  }

  // ── 7: DM-only mode — lock to /direct/ ──────────────

  var DM_ONLY = ${mode === "dm-only"};

  if (DM_ONLY) {
    // Hide the back button on the DM inbox page.
    // It's a div[role="button"] with an SVG, positioned top-left.
    // Only hide on inbox — inside a thread, the back arrow goes to inbox (allowed).
    function hideDmInboxBackButton() {
      var p = window.location.pathname;
      var isInbox = (p.indexOf('/direct/inbox') !== -1 || p === '/direct/' || p === '/direct');
      if (!isInbox) return;
      var btns = document.querySelectorAll('div[role="button"]');
      var found = 0;
      for (var i = 0; i < btns.length; i++) {
        var r = btns[i].getBoundingClientRect();
        var hasSvg = !!btns[i].querySelector('svg');
        // Log all role=button candidates in top area
        if (r.top < 80 && r.width > 0) {
          found++;
          window.ReactNativeWebView && window.ReactNativeWebView.postMessage(
            JSON.stringify({
              type: 'DG_BTN_DEBUG',
              idx: i,
              top: Math.round(r.top),
              left: Math.round(r.left),
              w: Math.round(r.width),
              h: Math.round(r.height),
              svg: hasSvg,
              display: btns[i].style.display,
              text: (btns[i].textContent || '').substring(0, 20),
            })
          );
          // Hide if it's in top-left with SVG
          if (r.left < 80 && hasSvg) {
            btns[i].style.display = 'none';
          }
        }
      }
    }
  }

  // ── 8: Run + observe ──────────────────────────────────

  function runAll() {
    injectCSS();
    hideInstagramNav();
    dismissAppBanners();
    if (DM_ONLY) hideDmInboxBackButton();
    extractUserData();
  }

  injectColorScheme();
  runAll();

  new MutationObserver(function() {
    runAll();
  }).observe(document.body, { childList: true, subtree: true });

  setInterval(runAll, 500);
})();
true;
`;
}

// Default export for backward compatibility
export const INSTAGRAM_INJECTED_JS = buildInstagramInjection("system");
