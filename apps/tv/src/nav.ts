import type { NavigatorScreenParams } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { DetailsParams } from "@reclinarr/native-ui";
import type { MediaIdentity, PlaybackSource } from "@reclinarr/shared";

export type LiveChannelRef = {
  uuid: string;
  name: string;
  number?: number;
};

export type PlayParams = {
  source: PlaybackSource;
  title?: string;
  live?: boolean;
  identity?: MediaIdentity;
  channelUuid?: string;
  liveChannels?: LiveChannelRef[];
};

export type MainTabParamList = {
  Home: undefined;
  Movies: undefined;
  Series: undefined;
  Live: undefined;
};

export type RootStackParamList = {
  Boot: undefined;
  Server: { change?: boolean } | undefined;
  Profiles: undefined;
  Login: undefined;
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
  Search: undefined;
  Downloads: undefined;
  MyList: undefined;
  Requests: undefined;
  Settings: undefined;
  Details: DetailsParams;
  Player: PlayParams;
};

export type Nav = NativeStackNavigationProp<RootStackParamList>;
