import AsyncStorage from "@react-native-async-storage/async-storage";
import { WhosWatchingScreen } from "@reclinarr/native-ui";
import { ensureClient, syncTvInput } from "../session";
import { useScreenNav } from "../useScreenNav";

export function ProfilesScreen() {
  const nav = useScreenNav();
  return (
    <WhosWatchingScreen
      nav={nav}
      storage={AsyncStorage}
      deviceName="Reclinarr Google TV"
      ensureApi={ensureClient}
      paddingTop={64}
      paddingBottom={48}
      onSignedIn={() =>
        syncTvInput().catch((err) => console.error("[tv-input] sync failed", err))
      }
    />
  );
}
