import { useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getClient,
  getOrCreateDeviceId,
  listProfiles,
  login,
  me,
  trackFeature,
  type KeyValueStorage,
} from "@reclinarr/client";
import type { WatchProfile } from "@reclinarr/shared";
import { BrandLogo } from "../BrandLogo.js";
import { Button } from "../Button.js";
import { fieldStyles } from "../fieldStyles.js";
import { isTvFocused, tvFocusHighlight, usePreferredFocusOnce } from "../focus.js";
import { colors } from "../theme.js";
import { webGradient } from "../webStyle.js";
import { SERVER_URL_KEY } from "../session.js";
import type { Appearance, ScreenNav } from "./types.js";

const AVATAR_COLORS = ["#e50914", "#1a9b6c", "#3b6ea5", "#c47a11", "#7b4ea3", "#4a5568"] as const;

function avatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]!;
}

function ProfileTile({
  profile,
  selected,
  preferredFocus,
  onPress,
}: {
  profile: WatchProfile;
  selected: boolean;
  preferredFocus?: boolean;
  onPress: () => void;
}) {
  const initial = (profile.name.trim()[0] || "?").toUpperCase();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        profile.kids ? `${profile.name}, Kids profile` : `Watch as ${profile.name}`
      }
      accessibilityState={{ selected }}
      hasTVPreferredFocus={preferredFocus}
      onPress={onPress}
      style={(state) => [
        styles.tile,
        selected && styles.tileSelected,
        isTvFocused(state) && tvFocusHighlight,
      ]}
    >
      <View style={[styles.avatar, { backgroundColor: avatarColor(profile.name) }]}>
        <Text style={styles.avatarText}>{initial}</Text>
        {profile.kids ? (
          <View style={styles.kidsBadge}>
            <Text style={styles.kidsBadgeText}>KIDS</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.tileName} numberOfLines={1}>
        {profile.name}
      </Text>
    </Pressable>
  );
}

export function WhosWatchingScreen({
  nav,
  storage,
  deviceName,
  paddingTop = 56,
  paddingBottom = 24,
  wrapper,
  appearance = "native",
  ensureApi,
  onSignedIn,
}: {
  nav: Pick<ScreenNav, "openServer" | "resetToMain" | "resetToLogin">;
  storage: KeyValueStorage;
  deviceName: string;
  paddingTop?: number;
  paddingBottom?: number;
  wrapper?: (children: ReactNode) => ReactNode;
  appearance?: Appearance;
  ensureApi?: () => Promise<string | null>;
  /** Extra work after a successful profile login (e.g. TV input sync). */
  onSignedIn?: () => void | Promise<void>;
}) {
  const qc = useQueryClient();
  const rootFocus = usePreferredFocusOnce(Platform.isTV);
  const [selected, setSelected] = useState<WatchProfile | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const profiles = useQuery({
    queryKey: ["auth", "profiles"],
    queryFn: async () => {
      if (ensureApi) await ensureApi().catch(() => null);
      try {
        getClient();
      } catch {
        /* ensureApi / attach should have run */
      }
      const data = await listProfiles();
      return data.profiles;
    },
  });

  const needsPassword = Boolean(selected?.hasPassword);

  const signIn = useMutation({
    mutationFn: async (profile: WatchProfile) => {
      if (ensureApi) await ensureApi().catch(() => null);
      if (appearance !== "web") {
        const url = await storage.getItem(SERVER_URL_KEY);
        if (url == null || !String(url).trim()) {
          throw new Error("No server configured. Tap Change server first.");
        }
      }
      if (profile.hasPassword && !password) {
        throw new Error(`Enter the password for ${profile.name}`);
      }
      await login({
        username: profile.name,
        password: profile.hasPassword ? password : "",
        deviceId: await getOrCreateDeviceId(storage),
        deviceName,
      });
      trackFeature("profile_switch");
      return me();
    },
    onSuccess: async (session) => {
      await qc.cancelQueries();
      qc.clear();
      qc.setQueryData(["me"], session);
      if (onSignedIn) {
        try {
          await onSignedIn();
        } catch (err) {
          console.error("[profiles] onSignedIn failed", err);
        }
      }
      nav.resetToMain?.();
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : String(err));
    },
  });

  const items = profiles.data ?? [];
  const emptyHint = useMemo(() => {
    if (profiles.isLoading) return null;
    if (profiles.isError) {
      return (profiles.error as Error).message || "Could not load profiles";
    }
    if (!items.length) {
      return "No Jellyfin users are visible. Sign in with a username, or check Jellyfin user settings.";
    }
    return null;
  }, [items.length, profiles.error, profiles.isError, profiles.isLoading]);

  const pick = (profile: WatchProfile) => {
    setError(null);
    setSelected(profile);
    setPassword("");
    if (!profile.hasPassword && !signIn.isPending) {
      signIn.mutate(profile);
    }
  };

  const body = (
    <ScrollView
      contentContainerStyle={[
        styles.page,
        { paddingTop, paddingBottom },
        appearance === "web" && styles.pageWeb,
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.brand}>
        <BrandLogo height={appearance === "web" ? 36 : 28} />
      </View>
      <Text style={styles.heading} accessibilityRole="header">
        Who&apos;s watching?
      </Text>
      {profiles.isLoading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 32 }} />
      ) : null}
      {emptyHint ? (
        <Text accessibilityRole="alert" style={styles.hint}>
          {emptyHint}
        </Text>
      ) : null}
      <View style={styles.grid}>
        {items.map((profile, index) => (
          <ProfileTile
            key={profile.id}
            profile={profile}
            selected={selected?.id === profile.id}
            preferredFocus={Platform.isTV && index === 0}
            onPress={() => pick(profile)}
          />
        ))}
      </View>
      {selected && needsPassword ? (
        <View style={styles.passwordBox}>
          <Text style={styles.passwordLabel}>Password for {selected.name}</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Password"
            placeholderTextColor={colors.muted}
            style={fieldStyles.input}
            onSubmitEditing={() => {
              if (!signIn.isPending) signIn.mutate(selected);
            }}
          />
          <Button
            label={signIn.isPending ? "Signing in…" : "Continue"}
            onPress={() => signIn.mutate(selected)}
            disabled={signIn.isPending}
          />
        </View>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          onPress={() => nav.resetToLogin?.()}
          style={(state) => [styles.linkBtn, isTvFocused(state) && tvFocusHighlight]}
        >
          <Text style={styles.link}>Sign in with username</Text>
        </Pressable>
        {appearance !== "web" ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => nav.openServer?.({ change: true })}
            style={(state) => [styles.linkBtn, isTvFocused(state) && tvFocusHighlight]}
          >
            <Text style={styles.link}>Change server</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );

  if (appearance === "web") {
    return (
      <View style={styles.webRoot}>
        <View
          style={[
            StyleSheet.absoluteFill,
            { pointerEvents: "none" },
            webGradient(
              "linear-gradient(rgba(0,0,0,0.55), rgba(0,0,0,0.82)), radial-gradient(900px 520px at 15% 10%, rgba(229,9,20,0.28), transparent 55%), linear-gradient(135deg, #1b0a0c 0%, #141414 45%, #0b1020 100%)",
            ),
          ]}
        />
        {wrapper ? wrapper(body) : body}
      </View>
    );
  }

  return (
    <View
      ref={rootFocus.ref}
      hasTVPreferredFocus={rootFocus.prefer}
      onFocus={rootFocus.onFocus}
      onBlur={rootFocus.onBlur}
      style={styles.nativeRoot}
    >
      {wrapper ? wrapper(body) : body}
    </View>
  );
}

const styles = StyleSheet.create({
  webRoot: { flex: 1, backgroundColor: colors.bg },
  nativeRoot: { flex: 1, backgroundColor: colors.bg },
  page: {
    flexGrow: 1,
    alignItems: "center",
    paddingHorizontal: 24,
    gap: 16,
  },
  pageWeb: { justifyContent: "center", minHeight: "100%" as unknown as number },
  brand: { marginBottom: 8 },
  heading: {
    color: colors.text,
    fontSize: 32,
    fontWeight: "700",
    letterSpacing: -0.4,
    textAlign: "center",
    marginBottom: 8,
  },
  hint: { color: colors.muted, textAlign: "center", maxWidth: 420, lineHeight: 22 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 28,
    maxWidth: 720,
    marginTop: 12,
  },
  tile: {
    width: 120,
    alignItems: "center",
    gap: 10,
    padding: 8,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "transparent",
  },
  tileSelected: { borderColor: "rgba(255,255,255,0.55)" },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarText: { color: "#fff", fontSize: 42, fontWeight: "800" },
  kidsBadge: {
    position: "absolute",
    right: 6,
    bottom: 6,
    backgroundColor: "rgba(0,0,0,0.72)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
  },
  kidsBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800", letterSpacing: 0.6 },
  tileName: { color: colors.text, fontSize: 15, fontWeight: "600", textAlign: "center" },
  passwordBox: { width: "100%", maxWidth: 360, gap: 12, marginTop: 8 },
  passwordLabel: { color: colors.muted, fontSize: 14 },
  error: { color: "#e87c03", textAlign: "center", maxWidth: 420 },
  footer: { marginTop: 28, gap: 12, alignItems: "center" },
  linkBtn: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 6 },
  link: { color: colors.muted, fontSize: 15, fontWeight: "600", textDecorationLine: "underline" },
});
