import { useEffect } from "react";
import { View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { LiveScreen as SharedLive, useIptvEnabled } from "@reclinarr/native-ui";
import { ScreenHeader } from "../components/ScreenHeader";
import type { MainTabParamList } from "../nav";
import { useScreenNav } from "../useScreenNav";

export function LiveScreen({ username }: { username: string }) {
  const navigation = useNavigation<BottomTabNavigationProp<MainTabParamList>>();
  const nav = useScreenNav();
  const iptvEnabled = useIptvEnabled();

  useEffect(() => {
    if (!iptvEnabled) navigation.navigate("Home");
  }, [iptvEnabled, navigation]);

  if (!iptvEnabled) return <View />;

  return (
    <SharedLive nav={nav} header={<ScreenHeader username={username} title="Live TV" />} />
  );
}
