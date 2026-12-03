import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  useFocusEffect,
  useNavigation,
  useRoute,
  type RouteProp,
} from "@react-navigation/native";
import * as ScreenOrientation from "expo-screen-orientation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PlayerScreen as SharedPlayer, useIptvEnabled } from "@reclinarr/native-ui";
import type { PlayerRouteParams } from "@reclinarr/native-ui";
import { NativeVideoSurface } from "../NativeVideoSurface";
import type { RootStackParamList } from "../nav";
import { findReadyOfflineSource } from "../offline/manager";
import { offlinePlaybackSource } from "../offline/playback";

/** Restore app orientations so the UI tracks the device again after landscape playback. */
async function restoreAppOrientation() {
  // iOS can no-op unlock-to-DEFAULT right after LANDSCAPE; bounce via portrait first.
  await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(
    () => null,
  );
  await ScreenOrientation.unlockAsync().catch(() => null);
}

function isLocalFileUrl(url: string | undefined): boolean {
  return Boolean(url && /^(file|content):/i.test(url));
}

export function PlayerScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, "Player">>();
  const insets = useSafeAreaInsets();
  const params = route.params;
  const iptvEnabled = useIptvEnabled();
  const iptvPlayback = Boolean(params?.live) || params?.source?.provider === "dispatcharr";
  const [resolvedParams, setResolvedParams] = useState<PlayerRouteParams | null>(null);

  useEffect(() => {
    if (iptvPlayback && !iptvEnabled) navigation.goBack();
  }, [iptvPlayback, iptvEnabled, navigation]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!params) {
        if (!cancelled) setResolvedParams(null);
        return;
      }
      if (isLocalFileUrl(params.source?.delivery?.url) || !params.identity) {
        if (!cancelled) setResolvedParams(params);
        return;
      }
      try {
        const ready = await findReadyOfflineSource(params.identity);
        if (cancelled) return;
        if (ready) {
          setResolvedParams({
            ...params,
            source: offlinePlaybackSource(ready.item),
          });
          return;
        }
      } catch {
        /* fall through to network source */
      }
      if (!cancelled) setResolvedParams(params);
    })();
    return () => {
      cancelled = true;
    };
  }, [params]);

  useFocusEffect(
    useCallback(() => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(
        () => null,
      );
      return () => {
        void restoreAppOrientation();
      };
    }, []),
  );

  if (iptvPlayback && !iptvEnabled) return null;
  if (!resolvedParams) return null;

  return (
    <SharedPlayer
      params={resolvedParams}
      storage={AsyncStorage}
      VideoSurface={NativeVideoSurface}
      onClose={() => navigation.goBack()}
      onReplaceParams={(next) => navigation.setParams(next as never)}
      liveZapEnabled
      userAgent={Platform.OS === "ios" ? "ReclinarrMobile/1.0" : "ExoPlayerLib/2.19.1"}
      chromeInsets={insets}
    />
  );
}
