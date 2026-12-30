import { z } from "zod";

export const JellyfinUserSchema = z
  .object({
    Id: z.string(),
    Name: z.string(),
  })
  .passthrough();

export const JellyfinUserPolicyFieldsSchema = z
  .object({
    IsAdministrator: z.boolean().optional(),
    IsDisabled: z.boolean().optional(),
    MaxParentalRating: z.number().nullable().optional(),
  })
  .passthrough();

export const JellyfinUserPolicySchema = z
  .object({
    Policy: JellyfinUserPolicyFieldsSchema.optional(),
  })
  .passthrough();

/** `GET /Users/Public` — visible login-screen users. */
export const JellyfinPublicUserSchema = z
  .object({
    Id: z.string(),
    Name: z.string(),
    HasPassword: z.boolean().optional(),
    PrimaryImageTag: z.string().optional().nullable(),
    Policy: JellyfinUserPolicyFieldsSchema.optional(),
  })
  .passthrough();

export const JellyfinPublicUsersSchema = z.array(JellyfinPublicUserSchema);

export const JellyfinAuthResultSchema = z
  .object({
    User: JellyfinUserSchema,
    AccessToken: z.string(),
    SessionInfo: z
      .object({
        Id: z.string().optional(),
        DeviceId: z.string().optional(),
      })
      .passthrough()
      .optional(),
    ServerId: z.string().optional(),
  })
  .passthrough();

export const JellyfinUserDataSchema = z
  .object({
    PlaybackPositionTicks: z.number().optional(),
    PlayedPercentage: z.number().optional(),
    Played: z.boolean().optional(),
  })
  .passthrough()
  .optional();

export const JellyfinItemSchema = z
  .object({
    Id: z.string(),
    Name: z.string().optional(),
    Type: z.string().optional(),
    Overview: z.string().optional().nullable(),
    ProductionYear: z.number().optional().nullable(),
    RunTimeTicks: z.number().optional().nullable(),
    Path: z.string().optional().nullable(),
    SeriesName: z.string().optional().nullable(),
    ParentIndexNumber: z.number().optional().nullable(),
    IndexNumber: z.number().optional().nullable(),
    SeriesId: z.string().optional().nullable(),
    ProviderIds: z.record(z.string(), z.string().nullable()).optional().nullable(),
    MediaSources: z
      .array(
        z
          .object({
            Id: z.string().optional(),
            Path: z.string().optional().nullable(),
            Container: z.string().optional().nullable(),
            SupportsDirectPlay: z.boolean().optional(),
            SupportsDirectStream: z.boolean().optional(),
            SupportsTranscoding: z.boolean().optional(),
            TranscodingUrl: z.string().optional().nullable(),
          })
          .passthrough(),
      )
      .optional()
      .nullable(),
    ImageTags: z.record(z.string(), z.string()).optional().nullable(),
    BackdropImageTags: z.array(z.string()).optional().nullable(),
    Chapters: z
      .array(
        z
          .object({
            StartPositionTicks: z.number().optional().nullable(),
            Name: z.string().optional().nullable(),
            MarkerType: z.string().optional().nullable(),
          })
          .passthrough(),
      )
      .optional()
      .nullable(),
    UserData: JellyfinUserDataSchema,
  })
  .passthrough();

export type JellyfinItem = z.infer<typeof JellyfinItemSchema>;

export const JellyfinMediaSegmentSchema = z
  .object({
    Type: z.string().optional().nullable(),
    StartTicks: z.number().optional().nullable(),
    EndTicks: z.number().optional().nullable(),
  })
  .passthrough();

export const JellyfinMediaSegmentsResponseSchema = z
  .object({
    Items: z.array(JellyfinMediaSegmentSchema).default([]),
  })
  .passthrough();

export const JellyfinItemsResponseSchema = z
  .object({
    Items: z.array(JellyfinItemSchema).default([]),
    TotalRecordCount: z.number().optional(),
  })
  .passthrough();

export const JellyfinSystemInfoSchema = z
  .object({
    ServerName: z.string().optional(),
    Version: z.string().optional(),
    Id: z.string().optional(),
  })
  .passthrough();

export const JellyfinPlaybackInfoSchema = z
  .object({
    MediaSources: z
      .array(
        z
          .object({
            Id: z.string(),
            Container: z.string().optional().nullable(),
            Bitrate: z.number().optional().nullable(),
            SupportsDirectPlay: z.boolean().optional(),
            SupportsDirectStream: z.boolean().optional(),
            SupportsTranscoding: z.boolean().optional(),
            TranscodingUrl: z.string().optional().nullable(),
            TranscodingSubProtocol: z.string().optional().nullable(),
            TranscodingContainer: z.string().optional().nullable(),
            DefaultAudioStreamIndex: z.number().optional().nullable(),
            MediaStreams: z
              .array(
                z
                  .object({
                    Type: z.string().optional(),
                    Codec: z.string().optional().nullable(),
                    Index: z.number().optional(),
                    Width: z.number().optional().nullable(),
                    Height: z.number().optional().nullable(),
                    BitRate: z.number().optional().nullable(),
                    IsDefault: z.boolean().optional(),
                    IsExternal: z.boolean().optional(),
                    IsTextSubtitleStream: z.boolean().optional(),
                    IsForced: z.boolean().optional(),
                    IsHearingImpaired: z.boolean().optional(),
                    Language: z.string().optional().nullable(),
                    DisplayTitle: z.string().optional().nullable(),
                  })
                  .passthrough(),
              )
              .optional()
              .nullable(),
          })
          .passthrough(),
      )
      .default([]),
    PlaySessionId: z.string().optional(),
  })
  .passthrough();
