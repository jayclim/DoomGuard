// src/components/InstagramWebView.tsx
// ---------------------------------------------------------
// Curated Instagram experience with a native bottom nav bar
// that uses Instagram's actual SVG icons.
//
// Instagram's bottom nav is hidden via JS injection.
// Our RN bar: Home | DoomGuard | Messages | Profile
// ---------------------------------------------------------

import React, { useRef, useCallback, useEffect, useMemo, useState } from "react";
import {
  Image,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { WebView } from "react-native-webview";
import type { WebViewNavigation } from "react-native-webview";
import Svg, { Path, Line, Circle } from "react-native-svg";
import { buildInstagramInjection } from "../webview/instagram-inject";

const INSTAGRAM_URL = "https://www.instagram.com/";

function isBlocked(url: string): boolean {
  return url.includes("/reels/") || url.includes("/reels");
}

interface InstagramWebViewProps {
  onOpenDoomGuard?: () => void;
  igTheme?: "dark" | "light" | "system";
}

export function InstagramWebView({
  onOpenDoomGuard,
  igTheme = "system",
}: InstagramWebViewProps) {
  const ref = useRef<WebView>(null);
  const [activeTab, setActiveTab] = useState<"home" | "messages" | "profile">("home");
  const [profilePicUrl, setProfilePicUrl] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const injectedJS = useMemo(
    () => buildInstagramInjection(igTheme),
    [igTheme]
  );

  // Re-inject color scheme when theme changes (injectedJavaScript only runs on initial load)
  useEffect(() => {
    const scheme = igTheme === "system" ? "" : igTheme;
    if (!scheme) return;
    ref.current?.injectJavaScript(`
      (function() {
        var m = document.querySelector('meta[name="color-scheme"]');
        if (m) m.remove();
        var meta = document.createElement('meta');
        meta.name = 'color-scheme';
        meta.content = '${scheme}';
        document.head.appendChild(meta);
      })(); true;
    `);
  }, [igTheme]);

  const onShouldStart = useCallback(
    (event: { url: string }) => !isBlocked(event.url),
    []
  );

  const onNavChange = useCallback(
    (nav: WebViewNavigation) => {
      if (isBlocked(nav.url)) ref.current?.goBack();
      if (nav.url.includes("/direct/")) {
        setActiveTab("messages");
      } else if (nav.url === INSTAGRAM_URL || nav.url === INSTAGRAM_URL.slice(0, -1)) {
        setActiveTab("home");
      }
    },
    []
  );

  const onMessage = useCallback(
    (event: { nativeEvent: { data: string } }) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data);
        if (msg.type === "OPEN_SETTINGS") {
          onOpenDoomGuard?.();
        } else if (msg.type === "PROFILE_PIC" && msg.url) {
          setProfilePicUrl(msg.url);
        } else if (msg.type === "UNREAD_COUNT") {
          setUnreadCount(msg.count ?? 0);
        }
      } catch {}
    },
    [onOpenDoomGuard]
  );

  const navigateTo = useCallback((path: string) => {
    ref.current?.injectJavaScript(
      `window.location.href = '${path}'; true;`
    );
  }, []);

  const handleHome = useCallback(() => {
    setActiveTab("home");
    navigateTo("/");
  }, [navigateTo]);

  const handleDoomGuard = useCallback(() => {
    onOpenDoomGuard?.();
  }, [onOpenDoomGuard]);

  const handleMessages = useCallback(() => {
    setActiveTab("messages");
    navigateTo("/direct/inbox/");
  }, [navigateTo]);

  const handleProfile = useCallback(() => {
    setActiveTab("profile");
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
        // Fallback: find profile link by avatar alt text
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
  }, []);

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

  const statusBarHeight = Platform.OS === "android"
    ? (StatusBar.currentHeight ?? 0)
    : 0;

  // Theme-aware colors
  const isLight = igTheme === "light";
  const navBg = isLight ? "#FFFFFF" : "#000000";
  const navBorder = isLight ? "#DBDBDB" : "#262626";
  const iconColor = isLight ? "#262626" : "#F5F5F5";
  const iconActiveColor = isLight ? "#000000" : "#FFFFFF";
  const badgeBg = "#FF3040";

  return (
    <View style={[styles.container, { backgroundColor: navBg }]}>
      <View style={{ height: statusBarHeight, backgroundColor: navBg }} />
      <WebView
        ref={ref}
        source={{ uri: INSTAGRAM_URL }}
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

      {/* ── Bottom Nav Bar ── */}
      <View style={[styles.bottomNav, { backgroundColor: navBg, borderTopColor: navBorder }]}>
        {/* Home */}
        <TouchableOpacity style={styles.navTab} onPress={handleHome} activeOpacity={0.7}>
          <IgHomeIcon active={activeTab === "home"} color={iconColor} activeColor={iconActiveColor} />
        </TouchableOpacity>

        {/* DoomGuard Settings */}
        <TouchableOpacity style={styles.navTab} onPress={handleDoomGuard} activeOpacity={0.7}>
          <IgShieldIcon color={iconColor} />
        </TouchableOpacity>

        {/* Messages */}
        <TouchableOpacity style={styles.navTab} onPress={handleMessages} activeOpacity={0.7}>
          <View>
            <IgMessagesIcon active={activeTab === "messages"} color={iconColor} activeColor={iconActiveColor} />
            {unreadCount > 0 && (
              <View style={[styles.badge, { backgroundColor: badgeBg }]}>
                <Text style={styles.badgeText}>
                  {unreadCount > 99 ? "99+" : String(unreadCount)}
                </Text>
              </View>
            )}
          </View>
        </TouchableOpacity>

        {/* Profile */}
        <TouchableOpacity style={styles.navTab} onPress={handleProfile} activeOpacity={0.7}>
          <View style={[
            styles.profileRing,
            activeTab === "profile" && { borderColor: iconActiveColor },
          ]}>
            {profilePicUrl ? (
              <Image source={{ uri: profilePicUrl }} style={styles.profilePic} />
            ) : (
              <IgDefaultProfileIcon color={iconColor} />
            )}
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Instagram's actual SVG icons ────────────────────────────

/** Home — Instagram's exact SVG paths */
function IgHomeIcon({ active, color, activeColor }: { active: boolean; color: string; activeColor: string }) {
  const c = active ? activeColor : color;
  if (active) {
    return (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill={c}>
        <Path
          d="m21.762 8.786-7-6.68a3.994 3.994 0 0 0-5.524 0l-7 6.681A4.017 4.017 0 0 0 1 11.68V19c0 2.206 1.794 4 4 4h3.005a1 1 0 0 0 1-1v-7.003a2.997 2.997 0 0 1 5.994 0V22a1 1 0 0 0 1 1H19c2.206 0 4-1.794 4-4v-7.32a4.02 4.02 0 0 0-1.238-2.894Z"
          fill={c}
        />
      </Svg>
    );
  }
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9.005 16.545a2.997 2.997 0 0 1 2.997-2.997A2.997 2.997 0 0 1 15 16.545V22h7V11.543L12 2 2 11.543V22h7.005Z"
        stroke={c}
        strokeWidth={2}
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

/** Messages — Instagram's exact paper-plane SVG */
function IgMessagesIcon({ active, color, activeColor }: { active: boolean; color: string; activeColor: string }) {
  const c = active ? activeColor : color;
  // The inner line color needs to contrast with fill
  const lineContrast = active ? (activeColor === "#000000" ? "#FFFFFF" : "#000000") : c;
  if (active) {
    return (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
        <Path
          d="M13.973 20.046 21.77 6.928C22.8 5.195 21.55 3 19.535 3H4.466C2.138 3 .984 5.825 2.646 7.456l4.842 4.752 1.723 7.121c.548 2.266 3.571 2.721 4.762.717Z"
          fill={c}
          stroke={c}
          strokeLinejoin="round"
          strokeWidth={2}
        />
        <Line
          x1={7.488}
          y1={12.208}
          x2={15.515}
          y2={7.641}
          stroke={lineContrast}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
        />
      </Svg>
    );
  }
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Path
        d="M13.973 20.046 21.77 6.928C22.8 5.195 21.55 3 19.535 3H4.466C2.138 3 .984 5.825 2.646 7.456l4.842 4.752 1.723 7.121c.548 2.266 3.571 2.721 4.762.717Z"
        fill="none"
        stroke={c}
        strokeLinejoin="round"
        strokeWidth={2}
      />
      <Line
        x1={7.488}
        y1={12.208}
        x2={15.515}
        y2={7.641}
        stroke={c}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
      />
    </Svg>
  );
}

/** Shield icon for DoomGuard settings */
function IgShieldIcon({ color }: { color: string }) {
  return (
    <Svg width={28} height={28} viewBox="1 0 22 26" fill="none">
      <Path
        d="M12 2L3 7v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-9-5z"
        stroke={color}
        strokeWidth={2.5}
        fill="none"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={2} fill="none" />
      <Path
        d="M12 8v1M12 15v1M8 12h1M15 12h1"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Default profile icon (before the real photo loads) */
function IgDefaultProfileIcon({ color }: { color: string }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={9} r={4} stroke={color} strokeWidth={2} fill="none" />
      <Path
        d="M4 21c0-3.314 3.582-6 8-6s8 2.686 8 6"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

// ── Styles ──────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  webview: {
    flex: 1,
    backgroundColor: "#000",
  },
  bottomNav: {
    flexDirection: "row",
    backgroundColor: "#000",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#262626",
    height: 56,
    alignItems: "center",
    paddingBottom: 4,
  },
  navTab: {
    flex: 1,
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  profileRing: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  profileRingActive: {
    borderColor: "#FFF", // Overridden by inline style for theme
  },
  profilePic: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  badge: {
    position: "absolute",
    top: -6,
    right: -10,
    backgroundColor: "#FF3040",
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  badgeText: {
    color: "#FFF",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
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
