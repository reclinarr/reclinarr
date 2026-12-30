import { useNavigation } from "@react-navigation/native";
import type { ScreenNav } from "@reclinarr/native-ui";
import type { Nav } from "./nav";

export function useScreenNav(): ScreenNav {
  const navigation = useNavigation<Nav>();
  return {
    openDetails: (params) => navigation.navigate("Details", params),
    openPlayer: (params) => navigation.navigate("Player", params),
    openMyList: () => navigation.navigate("MyList"),
    goBack: () => navigation.goBack(),
    openServer: (opts) => navigation.navigate("Server", opts),
    resetToLogin: () => navigation.reset({ index: 0, routes: [{ name: "Login" }] }),
    resetToProfiles: () => navigation.reset({ index: 0, routes: [{ name: "Profiles" }] }),
    resetToMain: () => navigation.reset({ index: 0, routes: [{ name: "Main" }] }),
  };
}
