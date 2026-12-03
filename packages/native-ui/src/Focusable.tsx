import {
  Pressable,
  Text,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { isTvFocused, tvFocusFill, useTvFocusAllowed } from "./focus.js";
import { colors } from "./theme.js";

/** TV-style focusable control (D-pad). Prefer `Button` with `showFocusRing` for shared CTAs. */
export function Focusable({
  label,
  style,
  focusedStyle,
  children,
  hasTVPreferredFocus,
  focusable,
  disabled,
  ...rest
}: PressableProps & { label?: string; focusedStyle?: StyleProp<ViewStyle> }) {
  const focusAllowed = useTvFocusAllowed();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      {...rest}
      focusable={focusAllowed && focusable !== false && !disabled}
      hasTVPreferredFocus={focusAllowed && !disabled ? hasTVPreferredFocus : undefined}
      style={(state) => [
        styles.base,
        disabled ? styles.disabled : null,
        typeof style === "function" ? style(state) : style,
        !disabled && isTvFocused(state) ? [tvFocusFill, focusedStyle] : null,
      ]}
    >
      {children ??
        ((state) => (
          <Text style={[styles.label, !disabled && isTvFocused(state) ? styles.labelFocused : null]}>
            {label}
          </Text>
        ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 4,
    borderWidth: 2,
    borderColor: "transparent",
  },
  disabled: {
    opacity: 0.45,
  },
  label: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "600",
  },
  labelFocused: {
    color: colors.bg,
  },
});