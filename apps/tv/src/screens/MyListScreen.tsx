import { MyListScreen as SharedMyList } from "@reclinarr/native-ui";
import { Chrome } from "../components/Chrome";
import { PageHeading } from "../components/PageHeading";
import { useTvLayout } from "../layout";
import { useScreenNav } from "../useScreenNav";

export function MyListScreen({ username }: { username: string }) {
  const layout = useTvLayout();
  const nav = useScreenNav();
  return (
    <Chrome username={username}>
      <SharedMyList
        layout={layout}
        nav={nav}
        header={<PageHeading title="My List" />}
        focusMode="tv"
        appearance="web"
      />
    </Chrome>
  );
}
