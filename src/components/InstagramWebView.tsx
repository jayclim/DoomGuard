// src/components/InstagramWebView.tsx
// ---------------------------------------------------------
// Curated Instagram experience. Navigation is handled by
// the unified tab bar via the igNavBridge — this component
// only renders the WebView itself.
// ---------------------------------------------------------

import React, { useRef, useCallback, useEffect, useMemo } from "react";
import {
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { WebView } from "react-native-webview";
import type { WebViewNavigation } from "react-native-webview";
import { buildInstagramInjection } from "../webview/instagram-inject";
import type { IgWebViewMode } from "../webview/instagram-inject";
import {
  registerIgActionHandler,
  updateIgBridge,
} from "../navigation/igNavBridge";
import type { IgNavAction } from "../navigation/igNavBridge";

const INSTAGRAM_HOME = "https://www.instagram.com/";
const INSTAGRAM_DM = "https://www.instagram.com/direct/inbox/";

function isBlocked(url: string, _mode: IgWebViewMode): boolean {
  if (url.includes("/reels/") || url.includes("/reels")) return true;
  return false;
}

interface InstagramWebViewProps {
  onOpenDoomGuard?: () => void;
  igTheme?: "dark" | "light" | "system";
  /** "full" = feed + DMs (no reels), "dm-only" = only /direct/ */
  mode?: IgWebViewMode;
}

export function InstagramWebView({
  onOpenDoomGuard,
  igTheme = "system",
  mode = "full",
}: InstagramWebViewProps) {
  const ref = useRef<WebView>(null);

  const injectedJS = useMemo(
    () => buildInstagramInjection(igTheme, mode),
    [igTheme, mode]
  );

  // Always start at instagram.com — /direct/inbox/ shows "page not available"
  // when loaded directly. For DM-only mode, we redirect to DMs after page loads.
  const startUrl = INSTAGRAM_HOME;

  // DM-only: redirect to /direct/inbox/ once logged in, hide inbox back button.
  useEffect(() => {
    if (mode !== "dm-only") return;
    const enforce = setInterval(() => {
      ref.current?.injectJavaScript(`
        (function() {
          var path = window.location.pathname;
          // Once logged in and on the feed, redirect to DMs (once)
          if (!window.__dg_dm_redirected &&
              path.indexOf('/accounts/login') === -1 &&
              path.indexOf('/direct') === -1 &&
              document.title !== 'Page not found \\u2022 Instagram') {
            window.__dg_dm_redirected = true;
            window.location.href = '/direct/inbox/';
            return;
          }
          // Hide the inbox "Back" button (goes to feed).
          var isInbox = (path === '/direct/inbox/' || path === '/direct/inbox' || path === '/direct/' || path === '/direct');
          if (isInbox) {
            var tagged = document.querySelectorAll('[data-dg-inbox-back]');
            for (var t = 0; t < tagged.length; t++) {
              tagged[t].style.cssText = 'visibility:hidden !important; pointer-events:none !important;';
            }
            var searchActive = document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA');
            if (!searchActive) {
              var backSvgs = document.querySelectorAll('svg[aria-label="Back"]');
              for (var i = 0; i < backSvgs.length; i++) {
                var btn = backSvgs[i].closest('div[role="button"]') || backSvgs[i].parentElement;
                if (btn && !btn.getAttribute('data-dg-inbox-back')) {
                  btn.setAttribute('data-dg-inbox-back', '1');
                  btn.style.cssText = 'visibility:hidden !important; pointer-events:none !important;';
                }
              }
            }
          }
        })(); true;
      `);
    }, 500);
    return () => clearInterval(enforce);
  }, [mode]);

  // Re-inject color scheme + matchMedia override when theme changes
  // (injectedJavaScript only runs on initial page load)
  useEffect(() => {
    const scheme = igTheme === "system" ? "" : igTheme;
    if (!scheme) return;
    const wantsDark = scheme === "dark";
    ref.current?.injectJavaScript(`
      (function() {
        var m = document.querySelector('meta[name="color-scheme"]');
        if (m) m.remove();
        var meta = document.createElement('meta');
        meta.name = 'color-scheme';
        meta.content = '${scheme}';
        document.head.appendChild(meta);
        document.documentElement.style.colorScheme = '${scheme}';

        var _orig = window.__dg_origMatchMedia || window.matchMedia.bind(window);
        window.__dg_origMatchMedia = _orig;
        var wantsDark = ${String(wantsDark)};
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
      })(); true;
    `);
  }, [igTheme]);

  // Register handler so the unified tab bar can trigger navigation
  useEffect(() => {
    const handler = (action: IgNavAction) => {
      switch (action) {
        case "home":
          updateIgBridge({ activeTab: "home" });
          ref.current?.injectJavaScript(`window.location.href = '/'; true;`);
          break;
        case "messages":
          updateIgBridge({ activeTab: "messages" });
          ref.current?.injectJavaScript(
            `window.location.href = '/direct/inbox/'; true;`
          );
          break;
        case "profile":
          updateIgBridge({ activeTab: "profile" });
          ref.current?.injectJavaScript(`
            (function() {
              var nav = document.querySelector('[data-dg-hidden="nav"]');
              if (nav) {
                var links = nav.querySelectorAll('a');
                var last = links[links.length - 1];
                if (last) {
                  var href = last.getAttribute('href') || '';
                  if (href && href !== '/' && href.indexOf('/explore') === -1 &&
                      href.indexOf('/reels') === -1 && href.indexOf('/direct') === -1 &&
                      href.indexOf('/shop') === -1) {
                    window.location.href = href;
                    return;
                  }
                }
              }
              var img = document.querySelector('img[alt*="profile picture"]');
              if (img) {
                var a = img.closest('a') || img.closest('[role="link"]');
                if (a) {
                  var h = a.getAttribute('href');
                  if (h) { window.location.href = h; return; }
                }
              }
            })();
            true;
          `);
          break;
      }
    };
    return registerIgActionHandler(handler);
  }, []);

  const onShouldStart = useCallback(
    (event: { url: string }) => !isBlocked(event.url, mode),
    [mode]
  );

  const onNavChange = useCallback((nav: WebViewNavigation) => {
    console.log("[IG-NAV]", nav.url, "loading:", nav.loading, "title:", nav.title);
    if (isBlocked(nav.url, mode)) ref.current?.goBack();
    if (nav.url.includes("/direct/")) {
      updateIgBridge({ activeTab: "messages" });
    } else if (
      nav.url === INSTAGRAM_HOME ||
      nav.url === INSTAGRAM_HOME.slice(0, -1)
    ) {
      updateIgBridge({ activeTab: "home" });
    }
  }, [mode]);

  const onMessage = useCallback(
    (event: { nativeEvent: { data: string } }) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data);
        if (msg.type === "DG_DEBUG") {
          console.log("[IG-DEBUG]", JSON.stringify(msg));
        } else if (msg.type === "OPEN_SETTINGS") {
          onOpenDoomGuard?.();
        } else if (msg.type === "PROFILE_PIC" && msg.url) {
          updateIgBridge({ profilePicUrl: msg.url });
        } else if (msg.type === "UNREAD_COUNT") {
          updateIgBridge({ unreadCount: msg.count ?? 0 });
        }
      } catch {}
    },
    [onOpenDoomGuard]
  );

  const renderError = useCallback(
    (
      _errorDomain: string | undefined,
      _errorCode: number,
      _errorDesc: string
    ) => (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>No connection</Text>
        <Text style={styles.errorDesc}>
          Instagram couldn't load. Check your internet connection and try again.
        </Text>
        <TouchableOpacity
          style={styles.retryBtn}
          onPress={() => ref.current?.reload()}
          activeOpacity={0.8}
        >
          <Text style={styles.retryBtnText}>Retry</Text>
        </TouchableOpacity>
      </View>
    ),
    []
  );

  const statusBarHeight =
    Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) : 0;

  return (
    <View style={styles.container}>
      <View style={{ height: statusBarHeight, backgroundColor: "#000" }} />
      <WebView
        ref={ref}
        source={{ uri: startUrl }}
        injectedJavaScript={injectedJS}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        userAgent="Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
        onShouldStartLoadWithRequest={onShouldStart}
        onNavigationStateChange={onNavChange}
        onMessage={onMessage}
        renderError={renderError}
        startInLoadingState
        style={styles.webview}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  webview: {
    flex: 1,
    backgroundColor: "#000",
  },
  errorContainer: {
    flex: 1,
    backgroundColor: "#121010",
    justifyContent: "center",
    alignItems: "center",
    padding: 32,
  },
  errorTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: "#E8E0D4",
    marginBottom: 12,
  },
  errorDesc: {
    fontSize: 15,
    lineHeight: 22,
    color: "#8B7D6B",
    textAlign: "center",
    marginBottom: 24,
  },
  retryBtn: {
    backgroundColor: "#2D2620",
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 10,
  },
  retryBtnText: {
    color: "#C4A97D",
    fontSize: 15,
    fontWeight: "600",
  },
});
