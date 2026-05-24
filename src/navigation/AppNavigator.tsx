// src/navigation/AppNavigator.tsx
// ---------------------------------------------------------
// Navigation structure:
//   Root Stack
//     ├── Welcome
//     ├── Home (legacy Instagram-only, used after completion)
//     ├── DoomGuardTabs (bottom tab navigator)
//     │   ├── Today (hub: progress, streak, today's reading)
//     │   ├── Bible (verse of the day + browse)
//     │   ├── Instagram (locked/unlocked)
//     │   └── Settings
//     └── Reading (pushed on top, full screen)
//
// Unified tab bar: same bar everywhere. When Instagram is
// focused and unlocked, icons swap to IG navigation
// (Home, DoomGuard, Messages, Profile).
// ---------------------------------------------------------

import React, { useState, useEffect, useCallback, useRef, createContext, useContext } from "react";
import { AppState, Image, Platform, StyleSheet, Text, TouchableOpacity, View, useColorScheme } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import Svg, { Path, Circle, Rect } from "react-native-svg";
import { useFocusEffect } from "@react-navigation/native";
import { WelcomeScreen } from "../screens/WelcomeScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { DoomGuardScreen } from "../screens/DoomGuardScreen";
import { BibleBrowserScreen } from "../screens/BibleBrowserScreen";
import { InstagramTabScreen } from "../screens/InstagramTabScreen";
import { ReadingScreen } from "../screens/ReadingScreen";
import { PlanViewerScreen } from "../screens/PlanViewerScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { ChatOverlay } from "../components/ChatOverlay";
import { ChatButton } from "../components/ChatButton";
import { getReadingService } from "../services/factory";
import {
  getIgBridgeState,
  onIgBridgeChange,
  triggerIgAction,
} from "./igNavBridge";
import { useAppBlocker } from "../hooks/useAppBlocker";

import type { ReadingMode, ChatContext } from "../domain/models";

// ── Chat overlay context ────────────────────────────────

interface ChatOverlayCtx {
  openChat: (context?: ChatContext | null) => void;
  closeChat: () => void;
}

const ChatOverlayContext = createContext<ChatOverlayCtx>({
  openChat: () => {},
  closeChat: () => {},
});

export function useChatOverlay() {
  return useContext(ChatOverlayContext);
}

/** Header-right chat button wired to the overlay context. */
function HeaderChatButton() {
  const { openChat } = useChatOverlay();
  return <ChatButton onPress={() => openChat()} />;
}

export type RootStackParamList = {
  Welcome: { switchMode?: ReadingMode } | undefined;
  Home: undefined;
  DoomGuard: undefined;
  Reading: {
    dayNumber: number;
    book?: string;
    bookDisplay?: string;
    chapter?: number;
    readAhead?: boolean;
    initialChapterIdx?: number;
    fromCitation?: boolean;
  };
  PlanViewer: undefined;
};

export type DoomGuardTabParamList = {
  Today: undefined;
  Bible: undefined;
  Instagram: undefined;
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<DoomGuardTabParamList>();

const ICON_SIZE = 26;
const BOTTOM_INSET = Platform.OS === "ios" ? 28 : 12;

// ── Normal tab icons ──────────────────────────────────────

function SunIcon({ color }: { color: string }) {
  return (
    <Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={4} stroke={color} strokeWidth={2} />
      <Path
        d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function BookIcon({ color }: { color: string }) {
  return (
    <Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function InstagramIcon({ color, isLocked }: { color: string; isLocked?: boolean }) {
  const c = isLocked ? "#4A3F34" : color;
  return (
    <View>
      <Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24" fill="none">
        <Rect x={2} y={2} width={20} height={20} rx={5} stroke={c} strokeWidth={2} />
        <Circle cx={12} cy={12} r={5} stroke={c} strokeWidth={2} />
        <Circle cx={18} cy={6} r={1.5} fill={c} />
      </Svg>
      {isLocked && (
        <View style={styles.lockBadge}>
          <Svg width={10} height={10} viewBox="0 0 24 24" fill="none">
            <Path
              d="M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2z"
              fill="#CF6679"
              stroke="#CF6679"
              strokeWidth={1}
            />
            <Path
              d="M7 11V7a5 5 0 0 1 10 0v4"
              stroke="#CF6679"
              strokeWidth={2}
            />
          </Svg>
        </View>
      )}
    </View>
  );
}

function GearIcon({ color }: { color: string }) {
  return (
    <Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={2} />
      <Path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// ── Instagram-mode icons ──────────────────────────────────

function IgHomeIcon({ active, color }: { active: boolean; color: string }) {
  if (active) {
    return (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill={color}>
        <Path
          d="m21.762 8.786-7-6.68a3.994 3.994 0 0 0-5.524 0l-7 6.681A4.017 4.017 0 0 0 1 11.68V19c0 2.206 1.794 4 4 4h3.005a1 1 0 0 0 1-1v-7.003a2.997 2.997 0 0 1 5.994 0V22a1 1 0 0 0 1 1H19c2.206 0 4-1.794 4-4v-7.32a4.02 4.02 0 0 0-1.238-2.894Z"
          fill={color}
        />
      </Svg>
    );
  }
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9.005 16.545a2.997 2.997 0 0 1 2.997-2.997A2.997 2.997 0 0 1 15 16.545V22h7V11.543L12 2 2 11.543V22h7.005Z"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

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

function IgMessagesIcon({ active, color }: { active: boolean; color: string }) {
  if (active) {
    return (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
        <Path
          d="M13.973 20.046 21.77 6.928C22.8 5.195 21.55 3 19.535 3H4.466C2.138 3 .984 5.825 2.646 7.456l4.842 4.752 1.723 7.121c.548 2.266 3.571 2.721 4.762.717Z"
          fill={color}
          stroke={color}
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
        stroke={color}
        strokeLinejoin="round"
        strokeWidth={2}
      />
    </Svg>
  );
}

function IgProfileIcon({ color, picUrl }: { color: string; picUrl: string | null }) {
  if (picUrl) {
    return (
      <View style={styles.profileRing}>
        <Image source={{ uri: picUrl }} style={styles.profilePic} />
      </View>
    );
  }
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

// ── Instagram tab icon with live lock state ───────────────

function InstagramTabIcon({ focused }: { focused: boolean }) {
  const [isLocked, setIsLocked] = useState(true);

  useFocusEffect(
    useCallback(() => {
      getReadingService()
        .isReadingCompleteToday()
        .then((complete) => setIsLocked(!complete));
    }, [])
  );

  return <InstagramIcon color={focused ? "#C4A97D" : "#6B5E50"} isLocked={isLocked} />;
}

// ── Custom unified tab bar ────────────────────────────────

function UnifiedTabBar({ state, navigation }: BottomTabBarProps) {
  const focusedRoute = state.routes[state.index];
  const isOnInstagram = focusedRoute.name === "Instagram";
  const systemScheme = useColorScheme();

  // Listen to bridge state for Instagram mode
  const [igState, setIgState] = useState(getIgBridgeState());
  useEffect(() => {
    return onIgBridgeChange(setIgState);
  }, []);

  const isInstagramMode = isOnInstagram && igState.unlocked;

  // Compute tab bar background: match Instagram's bg when on IG tab
  const igTabBarStyle = isOnInstagram ? (() => {
    const theme = igState.igTheme;
    const isDark = theme === "dark" || (theme === "system" && systemScheme !== "light");
    return {
      backgroundColor: isDark ? "#000000" : "#FFFFFF",
      borderTopColor: isDark ? "#262626" : "#DBDBDB",
    };
  })() : null;

  if (isInstagramMode) {
    // Instagram-mode tab bar
    const activeTab = igState.activeTab;
    const isDark = igTabBarStyle?.backgroundColor === "#000000";
    const color = isDark ? "#8E8E8E" : "#737373";
    const activeColor = isDark ? "#FFFFFF" : "#000000";

    return (
      <View style={[styles.tabBar, igTabBarStyle]}>
        {/* Home */}
        <TouchableOpacity
          style={styles.tabButton}
          onPress={() => triggerIgAction("home")}
          activeOpacity={0.7}
        >
          <IgHomeIcon active={activeTab === "home"} color={activeTab === "home" ? activeColor : color} />
          <Text style={[styles.tabLabel, { color: activeTab === "home" ? activeColor : color }]}>Home</Text>
        </TouchableOpacity>

        {/* DoomGuard — navigate back to Today tab */}
        <TouchableOpacity
          style={styles.tabButton}
          onPress={() => navigation.navigate("Today")}
          activeOpacity={0.7}
        >
          <IgShieldIcon color={color} />
          <Text style={[styles.tabLabel, { color }]}>DoomGuard</Text>
        </TouchableOpacity>

        {/* Messages */}
        <TouchableOpacity
          style={styles.tabButton}
          onPress={() => triggerIgAction("messages")}
          activeOpacity={0.7}
        >
          <View>
            <IgMessagesIcon active={activeTab === "messages"} color={activeTab === "messages" ? activeColor : color} />
            {igState.unreadCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {igState.unreadCount > 99 ? "99+" : String(igState.unreadCount)}
                </Text>
              </View>
            )}
          </View>
          <Text style={[styles.tabLabel, { color: activeTab === "messages" ? activeColor : color }]}>Messages</Text>
        </TouchableOpacity>

        {/* Profile */}
        <TouchableOpacity
          style={styles.tabButton}
          onPress={() => triggerIgAction("profile")}
          activeOpacity={0.7}
        >
          <IgProfileIcon color={activeTab === "profile" ? activeColor : color} picUrl={igState.profilePicUrl} />
          <Text style={[styles.tabLabel, { color: activeTab === "profile" ? activeColor : color }]}>Profile</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Normal tab bar
  const normalTabs: { name: keyof DoomGuardTabParamList; label: string }[] = [
    { name: "Today", label: "Today" },
    { name: "Bible", label: "Bible" },
    { name: "Instagram", label: "Instagram" },
    { name: "Settings", label: "Settings" },
  ];

  return (
    <View style={[styles.tabBar, igTabBarStyle]}>
      {normalTabs.map((tab, idx) => {
        const focused = state.index === idx;
        const color = focused ? "#C4A97D" : "#6B5E50";

        let icon: React.ReactNode;
        switch (tab.name) {
          case "Today":
            icon = <SunIcon color={color} />;
            break;
          case "Bible":
            icon = <BookIcon color={color} />;
            break;
          case "Instagram":
            icon = <InstagramTabIcon focused={focused} />;
            break;
          case "Settings":
            icon = <GearIcon color={color} />;
            break;
        }

        return (
          <TouchableOpacity
            key={tab.name}
            style={styles.tabButton}
            onPress={() => navigation.navigate(tab.name)}
            activeOpacity={0.7}
          >
            {icon}
            <Text style={[styles.tabLabel, focused && styles.tabLabelActive]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ── Pending nav handler (checks native overlay target) ──

function usePendingNavTarget(navigate: (name: string) => void) {
  const { consumePendingNavTarget, available } = useAppBlocker();
  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    if (!available) return;

    // Check immediately on mount (app just came to foreground from overlay)
    const target = consumePendingNavTarget();
    if (target === "instagram") {
      navigate("Instagram");
    }

    // Also check when app returns to foreground
    const sub = AppState.addEventListener("change", (nextState) => {
      if (appStateRef.current !== "active" && nextState === "active") {
        const t = consumePendingNavTarget();
        if (t === "instagram") {
          navigate("Instagram");
        }
      }
      appStateRef.current = nextState;
    });

    return () => sub.remove();
  }, [available]);
}

// ── DoomGuard Tabs ─────────────────────────────────────

function DoomGuardTabs() {
  const navRef = useRef<any>(null);

  usePendingNavTarget((name: string) => {
    navRef.current?.navigate(name);
  });

  return (
    <Tab.Navigator
      tabBar={(props) => {
        // Capture the navigation object from the tab bar props
        if (!navRef.current) navRef.current = props.navigation;
        return <UnifiedTabBar {...props} />;
      }}
      screenOptions={{
        headerShown: false,
        headerStyle: { backgroundColor: "#151210" },
        headerTintColor: "#C4A97D",
        headerTitleStyle: { color: "#E8E0D4", fontWeight: "700" as const, fontSize: 18 },
        animation: "shift",
      }}
    >
      <Tab.Screen
        name="Today"
        component={DoomGuardScreen as any}
        options={{ headerShown: false }}
      />
      <Tab.Screen
        name="Bible"
        component={BibleBrowserScreen as any}
        options={{ headerShown: true, headerTitle: "Bible", headerRight: () => <HeaderChatButton /> }}
      />
      <Tab.Screen
        name="Instagram"
        component={InstagramTabScreen as any}
        options={{ headerShown: false }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen as any}
        options={{ headerShown: true, headerTitle: "Settings", headerRight: () => <HeaderChatButton /> }}
      />
    </Tab.Navigator>
  );
}

// ── Root Stack ─────────────────────────────────────────

interface AppNavigatorProps {
  initialRoute: keyof RootStackParamList;
}

export function AppNavigator({ initialRoute }: AppNavigatorProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const [chatContext, setChatContext] = useState<ChatContext | null>(null);

  const openChat = useCallback((ctx?: ChatContext | null) => {
    setChatContext(ctx ?? null);
    setChatOpen(true);
  }, []);

  const closeChat = useCallback(() => {
    setChatOpen(false);
  }, []);

  return (
    <ChatOverlayContext.Provider value={{ openChat, closeChat }}>
      <View style={{ flex: 1 }}>
        <Stack.Navigator
          initialRouteName={initialRoute}
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: "#121010" },
            animation: "slide_from_right",
          }}
        >
          <Stack.Screen name="Welcome" component={WelcomeScreen} />
          <Stack.Screen name="Home" component={HomeScreen} />
          <Stack.Screen name="DoomGuard" component={DoomGuardTabs} />
          <Stack.Screen
            name="Reading"
            component={ReadingScreen}
            options={{
              headerShown: true,
              headerStyle: { backgroundColor: "#151210" },
              headerTintColor: "#C4A97D",
              headerTitleStyle: { color: "#E8E0D4", fontWeight: "700" as const, fontSize: 18 },
              headerTitle: "Reading",
              headerRight: () => <HeaderChatButton />,
            }}
          />
          <Stack.Screen
            name="PlanViewer"
            component={PlanViewerScreen}
            options={{
              headerShown: true,
              headerStyle: { backgroundColor: "#151210" },
              headerTintColor: "#C4A97D",
              headerTitleStyle: { color: "#E8E0D4", fontWeight: "700" as const, fontSize: 18 },
              headerTitle: "Reading Plan",
            }}
          />
        </Stack.Navigator>
        <ChatOverlay visible={chatOpen} context={chatContext} onClose={closeChat} />
      </View>
    </ChatOverlayContext.Provider>
  );
}

// ── Styles ──────────────────────────────────────────────

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#151210",
    borderTopColor: "#2D2620",
    borderTopWidth: StyleSheet.hairlineWidth,
    height: 64 + BOTTOM_INSET,
    paddingBottom: BOTTOM_INSET,
    paddingTop: 6,
    alignItems: "center",
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#6B5E50",
    marginTop: 2,
  },
  tabLabelActive: {
    color: "#C4A97D",
  },
  lockBadge: {
    position: "absolute",
    bottom: -2,
    right: -4,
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
  profileRing: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#C4A97D",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  profilePic: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
});
