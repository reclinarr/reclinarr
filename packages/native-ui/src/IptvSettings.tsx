import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  getClient,
  getIptvEnabled,
  loadIptvEnabled,
  saveIptvEnabled,
  subscribeIptvEnabled,
  tryGetClient,
} from "@reclinarr/client";
import { isTvFocused } from "./focus.js";
import { colors } from "./theme.js";

/** Reactive Live TV / IPTV feature flag from device storage (default on). */
export function useIptvEnabled(): boolean {
  const [enabled, setEnabled] = useState(() => getIptvEnabled());

  useEffect(() => {
    let cancelled = false;
    const storage = tryGetClient()?.storage;
    void loadIptvEnabled(storage).then((value) => {
      if (!cancelled) setEnabled(value);
    });
    const unsubscribe = subscribeIptvEnabled(() => {
      setEnabled(getIptvEnabled());
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return enabled;
}

export function IptvSettings() {
  const enabled = useIptvEnabled();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function update(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      await saveIptvEnabled(next, getClient().storage);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.setting}>
      <Text style={styles.title}>Live TV / IPTV</Text>
      <Text style={styles.copy}>
        {enabled
          ? "IPTV is on. Live TV, on-demand IPTV playback, and IPTV caching are available."
          : "IPTV is off. Live TV, on-demand Play, IPTV cache downloads, and related entry points are hidden."}
      </Text>
      {error ? <Text style={styles.error}>Couldn't save: {error}</Text> : null}
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: enabled, disabled: busy }}
        accessibilityLabel="Live TV / IPTV"
        disabled={busy}
        onPress={() => void update(!enabled)}
        style={(state) => [
          styles.button,
          enabled ? null : styles.buttonOff,
          isTvFocused(state) ? styles.buttonFocused : null,
          state.pressed ? styles.buttonPressed : null,
          busy ? styles.buttonDisabled : null,
        ]}
      >
        {(state) => (
          <Text
            style={[
              styles.buttonText,
              enabled ? null : styles.buttonTextOff,
              isTvFocused(state) ? styles.buttonTextFocused : null,
            ]}
          >
            {busy ? "Saving…" : enabled ? "Turn off IPTV" : "Turn on IPTV"}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  setting: { gap: 10, paddingVertical: 18, flexGrow: 1, flexBasis: 340 },
  title: { color: colors.text, fontSize: 16, fontWeight: "700" },
  copy: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  error: { color: "#e87c03", fontSize: 14, lineHeight: 20 },
  button: {
    alignSelf: "flex-start",
    minHeight: 46,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
    borderRadius: 7,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: "transparent",
  },
  buttonOff: { backgroundColor: colors.bg, borderColor: "rgba(255,255,255,0.2)" },
  buttonFocused: { borderColor: colors.text },
  buttonPressed: { opacity: 0.82 },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: colors.bg, fontSize: 14, fontWeight: "700" },
  buttonTextOff: { color: colors.text },
  buttonTextFocused: { textDecorationLine: "underline" },
});
