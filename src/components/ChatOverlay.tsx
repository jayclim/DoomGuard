// src/components/ChatOverlay.tsx
// ---------------------------------------------------------
// Full-screen chat overlay with clickable verse citations,
// streaming responses, and context badges on user messages.
// ---------------------------------------------------------

import React, { useState, useCallback, useRef, useEffect } from "react";
import {
  Alert,
  Animated,
  Dimensions,
  FlatList,
  Keyboard,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Path, Line } from "react-native-svg";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";
import type { ChatMessage, ChatContext } from "../domain/models";
import { useChat } from "../hooks/useChat";
import { parseCitations, isCitation } from "../utils/citationParser";
import type { CitationRef } from "../utils/citationParser";

const SERIF = Platform.select({ ios: "Georgia", default: "NotoSerif_400Regular" });
const statusBarHeight = StatusBar.currentHeight ?? 44;

// ── Props ────────────────────────────────────────────────

interface Props {
  visible: boolean;
  context?: ChatContext | null;
  onClose: () => void;
}

// ── Component ────────────────────────────────────────────

const SCREEN_HEIGHT = Dimensions.get("window").height;

export function ChatOverlay({ visible, context, onClose }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { messages, loading, error, streamingContent, sendMessage, clearChat } = useChat();
  const [input, setInput] = useState("");
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [shouldRender, setShouldRender] = useState(false);
  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const dotAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  const lastScrollRef = useRef(0);

  // Slide in/out animation
  useEffect(() => {
    if (visible) {
      setShouldRender(true);
      Animated.timing(slideAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }).start();
    } else if (shouldRender) {
      Keyboard.dismiss();
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setShouldRender(false);
      });
    }
  }, [visible]);

  // Keyboard tracking
  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, (e) => setKeyboardHeight(e.endCoordinates.height));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  // Typing indicator animation
  useEffect(() => {
    if (!loading) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(dotAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
        Animated.timing(dotAnim, { toValue: 0, duration: 600, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [loading, dotAnim]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages.length]);

  // Auto-scroll during streaming (throttled)
  useEffect(() => {
    if (streamingContent !== null) {
      const now = Date.now();
      if (now - lastScrollRef.current > 300) {
        lastScrollRef.current = now;
        flatListRef.current?.scrollToEnd({ animated: false });
      }
    }
  }, [streamingContent]);

  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    sendMessage(text, context ?? undefined);
  }, [input, loading, sendMessage, context]);

  const handleClear = useCallback(() => {
    Alert.alert(
      "Clear Chat",
      "This will delete all messages. Continue?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Clear", style: "destructive", onPress: clearChat },
      ]
    );
  }, [clearChat]);

  const handleCitationPress = useCallback((ref: CitationRef) => {
    // Navigate first while overlay still covers the screen (avoids home page flash),
    // then close overlay after a short delay so the Reading screen is already mounting.
    navigation.navigate("Reading", {
      dayNumber: -1,
      book: ref.book,
      bookDisplay: ref.bookDisplay,
      chapter: ref.chapter,
      fromCitation: true,
    });
    setTimeout(onClose, 80);
  }, [navigation, onClose]);

  if (!shouldRender) return null;

  const translateY = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [SCREEN_HEIGHT, 0],
  });

  // ── Render message with clickable citations ────────────

  /** Render inline markdown: **bold**, *italic*, ### headings */
  const renderMarkdown = (text: string, key: number) => {
    // Split on bold (**...**) and italic (*...*) patterns
    const parts: React.ReactNode[] = [];
    // Regex: bold first (greedy), then italic
    const re = /(\*\*(.+?)\*\*|\*(.+?)\*)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = re.exec(text)) !== null) {
      // Text before the match
      if (match.index > lastIndex) {
        parts.push(text.slice(lastIndex, match.index));
      }
      if (match[2]) {
        // Bold
        parts.push(
          <Text key={`b${match.index}`} style={styles.bold}>{match[2]}</Text>
        );
      } else if (match[3]) {
        // Italic
        parts.push(
          <Text key={`i${match.index}`} style={styles.italic}>{match[3]}</Text>
        );
      }
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      parts.push(text.slice(lastIndex));
    }

    return <Text key={key}>{parts}</Text>;
  };

  /** Render a line, detecting heading prefixes */
  const renderLine = (line: string, key: number) => {
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      return (
        <Text key={key} style={styles.heading}>
          {renderMarkdown(headingMatch[2], key)}
        </Text>
      );
    }
    return renderMarkdown(line, key);
  };

  const renderMessageText = (text: string, isUser: boolean) => {
    if (isUser) {
      return <Text style={styles.userText}>{text}</Text>;
    }

    const segments = parseCitations(text);
    return (
      <Text style={styles.assistantText}>
        {segments.map((seg, i) => {
          if (isCitation(seg)) {
            return (
              <Text
                key={i}
                style={styles.citation}
                onPress={() => handleCitationPress(seg)}
              >
                {seg.raw}
              </Text>
            );
          }
          // Render plain text segments with markdown formatting
          const str = seg as string;
          const lines = str.split("\n");
          return (
            <Text key={i}>
              {lines.map((line, j) => (
                <Text key={`${i}-${j}`}>
                  {j > 0 ? "\n" : null}
                  {renderLine(line, j)}
                </Text>
              ))}
            </Text>
          );
        })}
      </Text>
    );
  };

  // ── Format context label ───────────────────────────────

  const formatContext = (ctx: ChatContext): string => {
    let label = ctx.bookDisplay ?? "";
    if (ctx.chapter) label += ` ${ctx.chapter}`;
    return label;
  };

  // ── Render message bubble ──────────────────────────────

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isUser = item.role === "user";

    if (isUser) {
      return (
        <View style={[styles.bubble, styles.userBubble]}>
          {item.context?.bookDisplay ? (
            <View style={styles.msgContextBadge}>
              <Text style={styles.msgContextText}>
                {formatContext(item.context)}
              </Text>
            </View>
          ) : null}
          {renderMessageText(item.content, true)}
        </View>
      );
    }

    // Assistant bubble — loading dots or text
    const isEmpty = item.content === "";
    return (
      <View style={[styles.bubble, styles.assistantBubble]}>
        {isEmpty && loading ? (
          <Animated.Text style={[styles.typingDots, { opacity: dotAnim }]}>
            ● ● ●
          </Animated.Text>
        ) : (
          renderMessageText(item.content, false)
        )}
      </View>
    );
  };

  // ── Empty state ────────────────────────────────────────

  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <Svg width={48} height={48} viewBox="0 0 24 24" fill="none" style={styles.emptyIcon}>
        <Path
          d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"
          stroke="#4A3F34"
          strokeWidth={1.5}
        />
      </Svg>
      <Text style={styles.emptyTitle}>Bible Chat</Text>
      <Text style={styles.emptyText}>
        Ask me anything about the Bible — passages, theology, historical context, or what you're reading today.
      </Text>
    </View>
  );

  return (
    <Animated.View style={[styles.overlay, { paddingTop: statusBarHeight, transform: [{ translateY }] }]}>
      {/* ── Header ── */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Bible Chat</Text>
        <View style={styles.headerRight}>
          <TouchableOpacity onPress={handleClear} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Path
                d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"
                stroke="#8B7D6B"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose} activeOpacity={0.7} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
              <Line x1={18} y1={6} x2={6} y2={18} stroke="#E8E0D4" strokeWidth={2} strokeLinecap="round" />
              <Line x1={6} y1={6} x2={18} y2={18} stroke="#E8E0D4" strokeWidth={2} strokeLinecap="round" />
            </Svg>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Context badge ── */}
      {context?.bookDisplay && context.chapter ? (
        <View style={styles.contextBadge}>
          <Text style={styles.contextText}>
            Reading: {context.bookDisplay} {context.chapter}
          </Text>
        </View>
      ) : null}

      {/* ── Messages ── */}
      <View style={[styles.flex, keyboardHeight > 0 && { paddingBottom: keyboardHeight }]}>
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          ListEmptyComponent={renderEmpty}
          contentContainerStyle={messages.length === 0 ? styles.emptyList : styles.messageList}
          showsVerticalScrollIndicator={false}
          extraData={streamingContent}
        />

        {/* ── Error ── */}
        {error && (
          <View style={styles.errorRow}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* ── Input ── */}
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Ask about the Bible..."
            placeholderTextColor="#8B7D6B"
            multiline
            maxLength={2000}
            returnKeyType="default"
            editable={!loading}
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!input.trim() || loading) && styles.sendBtnDisabled]}
            onPress={handleSend}
            disabled={!input.trim() || loading}
            activeOpacity={0.7}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Path
                d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z"
                stroke={!input.trim() || loading ? "#4A3F34" : "#C4A97D"}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
}

// ── Styles ───────────────────────────────────────────────

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#121010",
    zIndex: 999,
  },
  flex: { flex: 1 },

  // Header
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#2D2620",
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#E8E0D4",
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  closeBtn: {
    marginLeft: 4,
  },

  // Context badge (top of overlay)
  contextBadge: {
    alignSelf: "center",
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  contextText: {
    fontSize: 12,
    color: "#C4A97D",
  },

  // Message list
  messageList: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  emptyList: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },

  // Bubbles
  bubble: {
    maxWidth: "80%",
    marginVertical: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: "#C4A97D",
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    alignSelf: "flex-start",
    backgroundColor: "#1C1814",
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  userText: {
    fontFamily: SERIF,
    fontSize: 15,
    color: "#121010",
    lineHeight: 22,
  },
  assistantText: {
    fontFamily: SERIF,
    fontSize: 15,
    color: "#E8E0D4",
    lineHeight: 22,
  },
  citation: {
    color: "#C4A97D",
    textDecorationLine: "underline",
  },
  bold: {
    fontFamily: Platform.select({ ios: "Georgia-Bold", default: "NotoSerif_700Bold" }),
    fontWeight: Platform.OS === "ios" ? ("700" as const) : undefined,
  },
  italic: {
    fontStyle: "italic" as const,
  },
  heading: {
    fontFamily: Platform.select({ ios: "Georgia-Bold", default: "NotoSerif_700Bold" }),
    fontWeight: Platform.OS === "ios" ? ("700" as const) : undefined,
    fontSize: 16,
    color: "#C4A97D",
  },

  // Context badge on user message
  msgContextBadge: {
    alignSelf: "flex-start",
    marginBottom: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "rgba(18, 16, 16, 0.2)",
  },
  msgContextText: {
    fontSize: 11,
    color: "#121010",
    opacity: 0.7,
  },

  // Typing indicator (inside assistant bubble)
  typingDots: {
    fontSize: 14,
    color: "#8B7D6B",
  },

  // Error
  errorRow: {
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  errorText: {
    fontSize: 13,
    color: "#CF6679",
  },

  // Empty state
  emptyContainer: {
    alignItems: "center",
  },
  emptyIcon: {
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#E8E0D4",
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: "#8B7D6B",
    textAlign: "center",
    lineHeight: 20,
  },

  // Input area
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: "#2D2620",
    backgroundColor: "#151210",
  },
  input: {
    flex: 1,
    fontFamily: SERIF,
    fontSize: 15,
    color: "#E8E0D4",
    backgroundColor: "#1C1814",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  sendBtn: {
    marginLeft: 8,
    padding: 10,
    borderRadius: 20,
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  sendBtnDisabled: {
    opacity: 0.5,
  },
});
