// src/components/ChatButton.tsx
// ---------------------------------------------------------
// Top-right chat bubble button. Only renders when AI is
// enabled and an API key is configured.
// ---------------------------------------------------------

import React from "react";
import { StyleSheet, TouchableOpacity } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useAIEnabled } from "../hooks/useAIEnabled";
import { getChatService } from "../services/factory";

interface Props {
  onPress: () => void;
}

export function ChatButton({ onPress }: Props) {
  const { aiEnabled } = useAIEnabled();
  const available = getChatService().isAvailable();

  if (!aiEnabled || !available) return null;

  return (
    <TouchableOpacity
      style={styles.button}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
        <Path
          d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"
          stroke="#C4A97D"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    padding: 4,
  },
});
