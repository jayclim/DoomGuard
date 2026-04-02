// src/navigation/igNavBridge.ts
// ---------------------------------------------------------
// Module-level bridge for Instagram WebView ↔ tab bar.
// The custom tab bar reads state from here; the WebView
// and InstagramTabScreen write to it.
// ---------------------------------------------------------

export type IgNavAction = "home" | "messages" | "profile";
export type IgActiveTab = "home" | "messages" | "profile";

// ── Action handler (WebView registers, tab bar triggers) ──

let actionHandler: ((action: IgNavAction) => void) | null = null;

export function registerIgActionHandler(fn: (action: IgNavAction) => void): () => void {
  actionHandler = fn;
  return () => {
    if (actionHandler === fn) actionHandler = null;
  };
}

export function triggerIgAction(action: IgNavAction): void {
  actionHandler?.(action);
}

// ── Shared state ──────────────────────────────────────────

interface IgBridgeState {
  unlocked: boolean;
  activeTab: IgActiveTab;
  profilePicUrl: string | null;
  unreadCount: number;
  dialogOpen: boolean;
  igTheme: "dark" | "light" | "system";
}

let state: IgBridgeState = {
  unlocked: false,
  activeTab: "home",
  profilePicUrl: null,
  unreadCount: 0,
  dialogOpen: false,
  igTheme: "system",
};

type StateListener = (s: IgBridgeState) => void;
const listeners = new Set<StateListener>();

function notify(): void {
  const snapshot = { ...state };
  listeners.forEach((fn) => fn(snapshot));
}

export function updateIgBridge(partial: Partial<IgBridgeState>): void {
  state = { ...state, ...partial };
  notify();
}

export function getIgBridgeState(): IgBridgeState {
  return { ...state };
}

export function onIgBridgeChange(fn: StateListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
