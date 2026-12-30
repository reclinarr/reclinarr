import { MyListScreen as SharedMyList } from "@reclinarr/native-ui";
import { ScreenHeader } from "../components/ScreenHeader";
import { useMobileLayout } from "../layout";
import { useScreenNav } from "../useScreenNav";

export function MyListScreen({ username }: { username: string }) {
  const layout = useMobileLayout();
  const nav = useScreenNav();
  return (
    <SharedMyList
      layout={layout}
      nav={nav}
      header={<ScreenHeader username={username} title="My List" showBack />}
    />
  );
}
