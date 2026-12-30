import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import { logout, me } from "@reclinarr/client";
import { Button } from "../components/Button";
import { ScreenHeader } from "../components/ScreenHeader";
import { OfflineDownloadsSettings } from "../offline/OfflineDownloadsSettings";
import { clearSession } from "../session";
import { colors } from "../theme";
import type { Nav } from "../nav";
import {
  AnalyticsConsentSettings,
  IptvSettings,
  PlaybackLanguageSettings,
  PlaybackQualitySettings,
} from "@reclinarr/native-ui";

export function ProfileScreen() {
  const navigation = useNavigation<Nav>();
  const qc = useQueryClient();
  const session = useQuery({ queryKey: ["me"], queryFn: () => me() });
  const username = session.data?.user.username ?? "";

  const leaveSession = useMutation({
    mutationFn: async () => {
      try {
        await logout();
      } catch {
        /* ignore */
      }
      await clearSession();
    },
    onSuccess: async () => {
      await qc.clear();
      navigation.reset({ index: 0, routes: [{ name: "Profiles" }] });
    },
  });

  return (
    <View style={styles.page}>
      <ScreenHeader title="Profile" showBack />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body}>
        <Text style={styles.name}>{username || "Signed in"}</Text>
        <Text style={styles.copy}>
          Offline downloads, My List, cache, requests, playback languages, and Live TV.
        </Text>

        <PlaybackLanguageSettings />
        <PlaybackQualitySettings />
        <IptvSettings />
        <OfflineDownloadsSettings />
        {session.data?.user.id ? <AnalyticsConsentSettings userId={session.data.user.id} /> : null}
        <Button label="My List" variant="ghost" onPress={() => navigation.navigate("MyList")} />
        <View style={{ height: 10 }} />
        {session.data?.user.demo ? null : (
          <>
            <Button
              label="Downloads"
              variant="ghost"
              onPress={() => navigation.navigate("OfflineDownloads")}
            />
            <View style={{ height: 10 }} />
            <Button label="Cache" variant="ghost" onPress={() => navigation.navigate("Downloads")} />
            <View style={{ height: 10 }} />
            <Button label="Requests" variant="ghost" onPress={() => navigation.navigate("Requests")} />
            <View style={{ height: 10 }} />
          </>
        )}
        <Button
          label="Change server"
          variant="ghost"
          onPress={() => navigation.navigate("Server", { change: true })}
        />
        <View style={{ height: 24 }} />
        <Button
          label={leaveSession.isPending ? "Switching…" : "Switch profile"}
          variant="ghost"
          onPress={() => leaveSession.mutate()}
          disabled={leaveSession.isPending}
        />
        <View style={{ height: 10 }} />
        <Button
          label={leaveSession.isPending ? "Signing out…" : "Sign out"}
          variant="danger"
          onPress={() => leaveSession.mutate()}
          disabled={leaveSession.isPending}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 4 },
  name: { color: colors.text, fontSize: 22, fontWeight: "800", marginBottom: 6 },
  copy: { color: colors.muted, fontSize: 14, marginBottom: 20 },
});
