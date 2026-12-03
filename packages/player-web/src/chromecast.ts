/**
 * Google Cast Web Sender (CAF) helpers for Reclinarr VOD.
 * Loads the official sender script on demand — no npm Cast dependency.
 */

const CAST_SENDER_SRC =
  "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";

/** Default Media Receiver — supports HLS + progressive MP4 over HTTPS/LAN. */
export const DEFAULT_MEDIA_RECEIVER_APP_ID = "CC1AD845";

type CastListener = () => void;

const listeners = new Set<CastListener>();
let frameworkReady: Promise<boolean> | null = null;
let configured = false;

function notify() {
  for (const listener of listeners) listener();
}

function castNs(): CastFrameworkNamespace | null {
  const w = globalThis as unknown as { cast?: CastFrameworkNamespace };
  return w.cast ?? null;
}

function chromeCastNs(): ChromeCastNamespace | null {
  const w = globalThis as unknown as { chrome?: { cast?: ChromeCastNamespace } };
  return w.chrome?.cast ?? null;
}

export function subscribeCastState(listener: CastListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True once CAF reports the browser can cast (Chrome / Edge with Cast). */
export function isCastApiAvailable(): boolean {
  return Boolean(castNs()?.framework && chromeCastNs());
}

export function isCastSessionActive(): boolean {
  try {
    const state = castNs()?.framework?.CastContext.getInstance().getCastState();
    return state === "CONNECTED";
  } catch {
    return false;
  }
}

/**
 * Load CAF if needed and configure the Default Media Receiver.
 * Resolves false when Cast is unavailable (Safari, Firefox, no extension, etc.).
 */
export function ensureCastFramework(opts?: {
  receiverApplicationId?: string;
}): Promise<boolean> {
  if (typeof document === "undefined") return Promise.resolve(false);
  if (frameworkReady) return frameworkReady;

  frameworkReady = new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      if (ok) configureCast(opts?.receiverApplicationId);
      resolve(ok);
      notify();
    };

    if (isCastApiAvailable()) {
      finish(true);
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${CAST_SENDER_SRC}"]`,
    );
    const w = globalThis as unknown as {
      __onGCastApiAvailable?: (available: boolean, errorInfo?: unknown) => void;
    };
    const previous = w.__onGCastApiAvailable;
    w.__onGCastApiAvailable = (available) => {
      previous?.(available);
      finish(Boolean(available) && isCastApiAvailable());
    };

    if (!existing) {
      const script = document.createElement("script");
      script.src = CAST_SENDER_SRC;
      script.async = true;
      script.onerror = () => finish(false);
      document.head.appendChild(script);
    }

    // CAF never calling back (blocked script / offline) → soft fail.
    window.setTimeout(() => {
      if (!configured && !isCastApiAvailable()) finish(false);
    }, 8_000);
  });

  return frameworkReady;
}

function configureCast(receiverApplicationId?: string) {
  if (configured) return;
  const cast = castNs();
  const chromeCast = chromeCastNs();
  if (!cast?.framework || !chromeCast) return;
  try {
    cast.framework.CastContext.getInstance().setOptions({
      receiverApplicationId: receiverApplicationId || DEFAULT_MEDIA_RECEIVER_APP_ID,
      autoJoinPolicy: chromeCast.AutoJoinPolicy.ORIGIN_SCOPED,
      resumeSavedSession: true,
    });
    cast.framework.CastContext.getInstance().addEventListener(
      cast.framework.CastContextEventType.CAST_STATE_CHANGED,
      () => notify(),
    );
    cast.framework.CastContext.getInstance().addEventListener(
      cast.framework.CastContextEventType.SESSION_STATE_CHANGED,
      () => notify(),
    );
    configured = true;
  } catch {
    /* ignore misconfigured environments */
  }
}

export type CastMediaLoadOpts = {
  contentUrl: string;
  contentType: string;
  title?: string;
  startSeconds?: number;
  posterUrl?: string;
};

/** Open the system Cast picker when no session exists. */
export async function requestCastSession(): Promise<boolean> {
  const ok = await ensureCastFramework();
  if (!ok) return false;
  const ctx = castNs()?.framework?.CastContext.getInstance();
  if (!ctx) return false;
  try {
    if (ctx.getCurrentSession()) return true;
    await ctx.requestSession();
    return Boolean(ctx.getCurrentSession());
  } catch {
    return false;
  }
}

export async function endCastSession(): Promise<void> {
  const ctx = castNs()?.framework?.CastContext.getInstance();
  try {
    await ctx?.endCurrentSession(true);
  } catch {
    /* ignore */
  }
  notify();
}

/**
 * Load VOD onto the connected receiver (or request a session first).
 * Media URL must be reachable by the Chromecast (public/LAN HTTPS, session query OK).
 */
export async function loadCastMedia(opts: CastMediaLoadOpts): Promise<boolean> {
  const ok = await ensureCastFramework();
  if (!ok) return false;
  const cast = castNs();
  const chromeCast = chromeCastNs();
  if (!cast?.framework || !chromeCast) return false;

  const connected = await requestCastSession();
  if (!connected) return false;

  const session = cast.framework.CastContext.getInstance().getCurrentSession();
  if (!session) return false;

  const mediaInfo = new chromeCast.media.MediaInfo(opts.contentUrl, opts.contentType);
  mediaInfo.metadata = new chromeCast.media.GenericMediaMetadata();
  mediaInfo.metadata.metadataType = chromeCast.media.MetadataType.GENERIC;
  mediaInfo.metadata.title = opts.title || "Reclinarr";
  if (opts.posterUrl) {
    mediaInfo.metadata.images = [{ url: opts.posterUrl }];
  }
  mediaInfo.streamType = chromeCast.media.StreamType.BUFFERED;
  mediaInfo.hlsSegmentFormat = chromeCast.media.HlsSegmentFormat.TS;
  mediaInfo.hlsVideoSegmentFormat = chromeCast.media.HlsVideoSegmentFormat.MPEG2_TS;

  const request = new chromeCast.media.LoadRequest(mediaInfo);
  request.autoplay = true;
  if (opts.startSeconds != null && opts.startSeconds > 0) {
    request.currentTime = opts.startSeconds;
  }

  try {
    await session.loadMedia(request);
    notify();
    return true;
  } catch {
    return false;
  }
}

/** Mime type for the Default Media Receiver from Reclinarr playback kind. */
export function castContentTypeForSource(opts: {
  hls?: boolean;
  mimeType?: string | null;
  url: string;
}): string | null {
  const mime = opts.mimeType ?? "";
  const url = opts.url;
  if (opts.hls || url.includes(".m3u8") || mime.includes("mpegurl")) {
    return "application/vnd.apple.mpegurl";
  }
  if (mime.includes("mp2t") || (url.includes("/live/") && !url.includes("/hls/"))) {
    // Default Media Receiver cannot play raw MPEG-TS live remux.
    return null;
  }
  if (mime.startsWith("video/")) return mime;
  return "video/mp4";
}

/* Minimal CAF typings — avoid pulling @types that fight RN-web DOM libs. */

type CastFrameworkNamespace = {
  framework: {
    CastContext: {
      getInstance: () => {
        setOptions: (opts: Record<string, unknown>) => void;
        getCastState: () => string;
        getCurrentSession: () => {
          loadMedia: (req: unknown) => Promise<unknown>;
        } | null;
        requestSession: () => Promise<void>;
        endCurrentSession: (stopCasting: boolean) => Promise<void> | void;
        addEventListener: (type: string, listener: () => void) => void;
      };
    };
    CastContextEventType: {
      CAST_STATE_CHANGED: string;
      SESSION_STATE_CHANGED: string;
    };
  };
};

type ChromeCastNamespace = {
  AutoJoinPolicy: { ORIGIN_SCOPED: string };
  media: {
    MediaInfo: new (contentId: string, contentType: string) => {
      metadata: {
        metadataType: number;
        title?: string;
        images?: Array<{ url: string }>;
      };
      streamType: string;
      hlsSegmentFormat?: string;
      hlsVideoSegmentFormat?: string;
    };
    GenericMediaMetadata: new () => {
      metadataType: number;
      title?: string;
      images?: Array<{ url: string }>;
    };
    MetadataType: { GENERIC: number };
    StreamType: { BUFFERED: string };
    HlsSegmentFormat: { TS: string };
    HlsVideoSegmentFormat: { MPEG2_TS: string };
    LoadRequest: new (mediaInfo: unknown) => {
      autoplay: boolean;
      currentTime?: number;
    };
  };
};
