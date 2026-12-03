import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  getClient,
  getOfflineDownloadsEnabled,
  loadOfflineDownloadsEnabled,
  saveOfflineDownloadsEnabled,
  subscribeOfflineDownloadsEnabled,
} from "@reclinarr/client";
import { colors } from "../theme";

export function useOfflineDownloadsEnabled(): boolean {
  const [enabled, setEnabled] = useState(() => getOfflineDownloadsEnabled());

  useEffect(() => {
    let cancelled = false;
    void loadOfflineDownloadsEnabled(getClient().storage).then((value) => {
      if (!cancelled) setEnabled(value);
    });
    const stop = subscribeOfflineDownloadsEnabled(() => {
      setEnabled(getOfflineDownloadsEnabled());
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  return enabled;
}

export function OfflineDownloadsSettings() {
  const enabled = useOfflineDownloadsEnabled();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function update(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      await saveOfflineDownloadsEnabled(next, getClient().storage);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.setting}>
      <Text style={styles.title}>Offline downloads</Text>
      <Text style={styles.copy}>
        {enabled
          ? "Save playable Jellyfin library titles to this device for offline watching."
          : "Off. Turn on to download Jellyfin library titles for offline playback on this phone."}
      </Text>
      {error ? <Text style={styles.error}>Couldn't save: {error}</Text> : null}
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: enabled, disabled: busy }}
        accessibilityLabel="Offline downloads"
        disabled={busy}
        onPress={() => void update(!enabled)}
        style={({ pressed }) => [
          styles.button,
          enabled ? null : styles.buttonOff,
          pressed ? styles.buttonPressed : null,
          busy ? styles.buttonDisabled : null,
        ]}
      >
        <Text style={[styles.buttonText, enabled ? null : styles.buttonTextOff]}>
          {busy ? "Saving…" : enabled ? "Turn off offline downloads" : "Turn on offline downloads"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  setting: { gap: 10, paddingVertical: 18 },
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
  },
  buttonOff: { backgroundColor: colors.bg, borderWidth: 2, borderColor: "rgba(255,255,255,0.2)" },
  buttonPressed: { opacity: 0.82 },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: colors.bg, fontSize: 14, fontWeight: "700" },
  buttonTextOff: { color: colors.text },
});
