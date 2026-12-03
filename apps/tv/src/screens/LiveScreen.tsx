import { useEffect } from "react";
import { View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { LiveScreen as SharedLive, useIptvEnabled } from "@reclinarr/native-ui";
import { Chrome } from "../components/Chrome";
import { PageHeading } from "../components/PageHeading";
import { useTvLayout } from "../layout";
import type { MainTabParamList } from "../nav";
import { useScreenNav } from "../useScreenNav";

export function LiveScreen({ username }: { username: string }) {
  const navigation = useNavigation<BottomTabNavigationProp<MainTabParamList>>();
  const nav = useScreenNav();
  const layout = useTvLayout();
  const iptvEnabled = useIptvEnabled();

  useEffect(() => {
    if (!iptvEnabled) navigation.navigate("Home");
  }, [iptvEnabled, navigation]);

  if (!iptvEnabled) return <View />;

  return (
    <Chrome username={username}>
      <SharedLive
        nav={nav}
        header={<PageHeading title="Live TV" compact />}
        focusMode="tv"
        insetX={layout.pageX}
      />
    </Chrome>
  );
}
