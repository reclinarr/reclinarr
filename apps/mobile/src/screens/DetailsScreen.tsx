import { useCallback } from "react";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Media, MediaIdentity, PlaybackSource } from "@reclinarr/shared";
import { DetailsScreen as SharedDetails } from "@reclinarr/native-ui";
import type { RootStackParamList } from "../nav";
import { useScreenNav } from "../useScreenNav";
import { OfflineDownloadAction } from "../offline/OfflineDownloadAction";
import { findReadyOfflineSource } from "../offline/manager";
import { offlinePlaybackSource } from "../offline/playback";

export function DetailsScreen() {
  const nav = useScreenNav();
  const route = useRoute<RouteProp<RootStackParamList, "Details">>();
  const insets = useSafeAreaInsets();

  const preferLocalPlayback = useCallback(
    async (identity: MediaIdentity): Promise<PlaybackSource | null> => {
      const ready = await findReadyOfflineSource(identity);
      if (!ready) return null;
      return offlinePlaybackSource(ready.item);
    },
    [],
  );

  const renderExtraActions = useCallback(({ media }: { media: Media }) => {
    return <OfflineDownloadAction media={media} />;
  }, []);

  return (
    <SharedDetails
      nav={nav}
      params={route.params}
      paddingTop={insets.top}
      renderExtraActions={renderExtraActions}
      preferLocalPlayback={preferLocalPlayback}
    />
  );
}
