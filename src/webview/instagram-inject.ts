// src/webview/instagram-inject.ts
// ---------------------------------------------------------
// JS injected into the Instagram WebView.
//
// What it does:
//   1. Hides Instagram's bottom nav entirely (we render our own in RN).
//   2. Blocks /reels/ navigation at all layers.
//   3. Hides "Use the app" / "Open in app" banners.
//   4. Supports dark mode via injected color-scheme meta tag.
//   5. Adds bottom padding so content isn't hidden behind our native nav.
//
// Toggle HIDE_REELS to false to stop blocking /reels/ URLs.
// ---------------------------------------------------------

/** Set to false to restore Reels navigation. */
const HIDE_REELS = true;

/**
 * Build the injection JS string.
 * @param darkMode - "dark" | "light" | "system" — controls IG theme.
 */
export function buildInstagramInjection(darkMode: "dark" | "light" | "system"): string {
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
    var existing = document.querySelector('meta[name="color-scheme"]');
    if (existing) existing.remove();
    var meta = document.createElement('meta');
    meta.name = 'color-scheme';
    meta.content = scheme;
    document.head.appendChild(meta);
  }

  // ── 2: CSS — hide IG bottom nav, app banners, add padding ──

  function injectCSS() {
    if (document.getElementById('doomguard-css')) return;
    var style = document.createElement('style');
    style.id = 'doomguard-css';
    style.textContent = [
      // Hide "Use the app" / "Open in app" banners
      '[class*="Banner"] { display: none !important; }',
      'div[role="dialog"] { display: none !important; }',
      'a[href*="play.google.com"] { display: none !important; }',
      'a[href*="itunes.apple.com"] { display: none !important; }',
      '[class*="open-in-app"] { display: none !important; }',
      '[class*="OpenInApp"] { display: none !important; }',
      // Remove any bottom spacing Instagram adds for its own nav
      'body { padding-bottom: 0px !important; }',
    ].join('\\n');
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
    // Don't re-hide if already done
    if (document.querySelector('[data-dg-hidden="nav"]')) return;

    // Strategy 1: nav/navigation containing a home link near the bottom
    var navs = document.querySelectorAll('nav, [role="navigation"]');
    for (var i = 0; i < navs.length; i++) {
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
    document.querySelectorAll('button, [role="button"]').forEach(function(btn) {
      var ariaLabel = btn.getAttribute('aria-label') || '';
      var text = (btn.textContent || '').trim();
      if (ariaLabel === 'Close' || ariaLabel === 'Dismiss' || text === '\\u2715' || text === '\\u00d7') {
        var parent = btn.parentElement;
        if (parent) {
          var parentText = parent.textContent || '';
          if (parentText.indexOf('app') !== -1 || parentText.indexOf('App') !== -1) {
            btn.click();
          }
        }
      }
    });

    document.querySelectorAll('a, button, div, span').forEach(function(el) {
      var text = (el.textContent || '').trim();
      if (text === 'Use the app' || text === 'Open in app' || text === 'Get the app') {
        var banner = el.closest('div[style], section, [class]');
        if (banner && banner !== document.body) {
          banner.style.display = 'none';
        }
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

  // ── 7: Run + observe ──────────────────────────────────

  function runAll() {
    injectCSS();
    hideInstagramNav();
    dismissAppBanners();
    extractUserData();
  }

  injectColorScheme();
  runAll();

  new MutationObserver(function() {
    runAll();
  }).observe(document.body, { childList: true, subtree: true });

  setInterval(runAll, 2000);
})();
true;
`;
}

// Default export for backward compatibility
export const INSTAGRAM_INJECTED_JS = buildInstagramInjection("system");
