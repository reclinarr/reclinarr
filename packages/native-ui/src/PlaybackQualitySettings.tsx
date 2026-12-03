import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getClient, trackFeature } from "@reclinarr/client";
import {
  VIDEO_QUALITY_OPTIONS,
  videoQualityLabel,
  type VideoQuality,
} from "@reclinarr/shared";
import { isTvFocused } from "./focus.js";
import { colors } from "./theme.js";

export function PlaybackQualitySettings() {
  const [ready, setReady] = useState(false);
  const [quality, setQuality] = useState<VideoQuality>("auto");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getClient()
      .syncPreferences()
      .then((prefs) => {
        if (cancelled) return;
        setQuality(prefs.videoQuality ?? "auto");
        setReady(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function choose(next: VideoQuality) {
    const previous = quality;
    setQuality(next);
    setError(null);
    try {
      await getClient().updatePreferences({ videoQuality: next });
      trackFeature("video_quality_change");
    } catch (err) {
      setQuality(previous);
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (error && !ready) {
    return <Text style={styles.error}>Couldn't load quality settings: {error}</Text>;
  }
  if (!ready) return null;

  return (
    <View style={styles.setting}>
      <Text style={styles.title}>Video quality</Text>
      <Text style={styles.copy}>
        Default maximum for playback. Auto adapts to your connection up to this cap and never
        above what the title offers.
      </Text>
      {error ? <Text style={styles.error}>Couldn't save: {error}</Text> : null}
      <View style={styles.choices}>
        {VIDEO_QUALITY_OPTIONS.map((option) => (
          <Choice
            key={option}
            label={videoQualityLabel(option)}
            selected={quality === option}
            onPress={() => void choose(option)}
          />
        ))}
      </View>
    </View>
  );
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={(state) => [
        styles.chip,
        selected ? styles.chipSelected : null,
        isTvFocused(state) ? styles.chipFocused : null,
      ]}
    >
      <Text style={[styles.chipText, selected ? styles.chipTextSelected : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  setting: { gap: 10, paddingVertical: 12, flexGrow: 1, flexBasis: 340 },
  title: { color: colors.text, fontSize: 16, fontWeight: "700" },
  copy: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  error: { color: "#e87c03", fontSize: 14, lineHeight: 20, width: "100%" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: colors.bg2,
  },
  chipSelected: { backgroundColor: colors.accent },
  chipFocused: { borderColor: colors.text },
  chipText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  chipTextSelected: { color: colors.text },
});
