/**
 * What the overlay engine needs from a phone: typefaces, pictures, sounds,
 * words and a clock. The app's side of dehubweb src/lib/live-overlay/fx-web.ts.
 *
 * Only load this through `optionalSkia` (libs/skia).
 */
import { AccessibilityInfo } from "react-native";
import { Skia, type SkAnimatedImage, type SkImage } from "@shopify/react-native-skia";
import { Asset } from "expo-asset";
import i18n from "i18next";
import { Manrope_800ExtraBold } from "@expo-google-fonts/manrope";
import { formatCount } from "../../../libs/format-count";
import { getAvatarUrl } from "../../../libs/misc";
import { personName } from "../../../libs/person-name";
import { tokenLabel } from "../../../libs/token-label";
import { RULE_SOUND_FILES } from "../../../libs/live-overlay/rules";
import { isCreatorMedia, isMovingMedia } from "../../../libs/live-overlay/fx/config";
import type { Host, Translate } from "../../../libs/live-overlay/fx/kit";
import type { FontId, Picture, Pictures } from "../../../libs/live-overlay/fx/pen";
import { addTypeface, hasTypeface } from "../../../libs/live-overlay/skia-pen";
import { playSound } from "../ruleBus";

const FONT_FILES: Record<FontId, number> = {
  Manrope: Manrope_800ExtraBold as unknown as number,
  OverlayAnton: require("../../../assets/fonts/overlay/OverlayAnton.ttf"),
  OverlayMichroma: require("../../../assets/fonts/overlay/OverlayMichroma.ttf"),
  OverlayTiltNeon: require("../../../assets/fonts/overlay/OverlayTiltNeon.ttf"),
  OverlayCinzel: require("../../../assets/fonts/overlay/OverlayCinzel.ttf"),
  OverlayChakraPetch: require("../../../assets/fonts/overlay/OverlayChakraPetch.ttf"),
  OverlayJosefinSans: require("../../../assets/fonts/overlay/OverlayJosefinSans.ttf"),
  OverlayBarlowCondensed: require("../../../assets/fonts/overlay/OverlayBarlowCondensed.ttf"),
  OverlayDelaGothicOne: require("../../../assets/fonts/overlay/OverlayDelaGothicOne.ttf"),
  OverlayTeko: require("../../../assets/fonts/overlay/OverlayTeko.ttf"),
  OverlayUnbounded: require("../../../assets/fonts/overlay/OverlayUnbounded.ttf"),
  OverlayDMSerifDisplay: require("../../../assets/fonts/overlay/OverlayDMSerifDisplay.ttf"),
  OverlayPressStart: require("../../../assets/fonts/PressStart2P-Regular.ttf"),
};
const asked = new Set<FontId>();

/** Load the typefaces an overlay uses, and only those. */
export function loadOverlayFonts(ids: Iterable<FontId>) {
  for (const id of new Set<FontId>(["Manrope", ...ids])) {
    if (asked.has(id) || hasTypeface(id)) continue;
    asked.add(id);
    Asset.fromModule(FONT_FILES[id])
      .downloadAsync()
      .then((asset) => Skia.Data.fromURI(asset.localUri ?? asset.uri))
      .then((data) => {
        if (!addTypeface(id, data)) asked.delete(id);
      })
      // Tried again the next time it is asked for.
      .catch(() => asked.delete(id));
  }
}

const MAX_PICTURES = 32;
const RETRY_MS = 20_000;

interface Entry {
  picture: Picture | null;
  failedAt: number;
  stop: () => void;
}

const still = (image: SkImage): Picture => ({ source: image, width: image.width(), height: image.height() });

/** Pictures by address, moving ones included. The oldest goes when there are too many. */
export class PictureStore implements Pictures {
  private entries = new Map<string, Entry>();
  private closed = false;

  get(url: string): Picture | null {
    if (this.closed || isMovingMedia(url)) return null;
    const hit = this.entries.get(url);
    if (hit && !(hit.failedAt && Date.now() - hit.failedAt > RETRY_MS)) return hit.picture;
    if (!hit && this.entries.size >= MAX_PICTURES) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.get(oldest)?.stop();
      this.entries.delete(oldest);
    }
    const entry: Entry = { picture: null, failedAt: 0, stop: () => undefined };
    this.entries.set(url, entry);
    this.load(url, entry).catch(() => {
      entry.failedAt = Date.now();
    });
    return null;
  }

  private async load(url: string, entry: Entry) {
    let over = false;
    entry.stop = () => {
      over = true;
      entry.picture = null;
    };
    const data = await Skia.Data.fromURI(url);
    if (over) return;
    const film = /\.(gif|webp)$/i.test(url) && isCreatorMedia(url) ? Skia.AnimatedImage.MakeAnimatedImageFromEncoded(data) : null;
    if (film && film.getFrameCount() > 1) return this.roll(film, entry);
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) throw new Error("not a picture");
    entry.picture = still(image);
  }

  /** Animated GIF and WebP, one frame held at a time. */
  private roll(film: SkAnimatedImage, entry: Entry) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    entry.stop = () => {
      over = true;
      if (timer) clearTimeout(timer);
      entry.picture = null;
    };
    const show = () => {
      if (over) return;
      const frame = film.getCurrentFrame();
      if (frame) entry.picture = still(frame);
      const wait = Math.max(33, film.currentFrameDuration() || 100);
      timer = setTimeout(() => {
        film.decodeNextFrame();
        show();
      }, wait);
    };
    show();
  }

  close() {
    this.closed = true;
    this.entries.forEach((e) => e.stop());
    this.entries.clear();
  }
}

/** Play an overlay's sound: one of the built-in ones, or a file the creator uploaded. */
export function playOverlaySound(name: string, volume: number) {
  const uri = RULE_SOUND_FILES[name] ?? (isCreatorMedia(name) ? name : null);
  if (uri && volume > 0) playSound(uri, Math.min(1, volume));
}

// Asked once, then kept: the engine reads it on every frame.
let reduced = false;
let listening = false;
function followReduceMotion() {
  if (listening) return;
  listening = true;
  AccessibilityInfo.isReduceMotionEnabled().then((on) => (reduced = on), () => undefined);
  AccessibilityInfo.addEventListener("reduceMotionChanged", (on) => (reduced = on));
}

export function phoneHost(options: { t?: Translate; pictures: Pictures; reduced?: () => boolean; play?: Host["play"] }): Host {
  followReduceMotion();
  return {
    t: options.t ?? ((key, o) => String(i18n.t(key, o as never))),
    count: formatCount,
    money: (n) => Math.round(n).toLocaleString(i18n.language || undefined),
    tokens: () => tokenLabel(),
    name: (user) => personName(user),
    avatarUrl: (user) => {
      const url = user?.avatarImageUrl ? getAvatarUrl(user.avatarImageUrl) : "";
      return /^(https?|file):/.test(url) ? url : null;
    },
    pictures: options.pictures,
    reduced: options.reduced ?? (() => reduced),
    play: options.play,
  };
}

const FULL_MS = 31;
const EASY_MS = 62;

/**
 * One clock for every canvas of an overlay: 30 frames a second, dropping to 15
 * on a phone that cannot keep up, so the video under it always comes first.
 */
export class FrameClock {
  private jobs = new Set<(now: number) => void>();
  private raf = 0;
  private last = -1e9;
  private cost = 0;
  private gap = FULL_MS;

  add(job: (now: number) => void): () => void {
    this.jobs.add(job);
    if (!this.raf) this.raf = requestAnimationFrame(this.run);
    return () => {
      this.jobs.delete(job);
      if (!this.jobs.size && this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
    };
  }

  private run = () => {
    this.raf = this.jobs.size ? requestAnimationFrame(this.run) : 0;
    const now = performance.now();
    if (now - this.last < this.gap) return;
    this.last = now;
    this.jobs.forEach((job) => job(now));
    this.cost = this.cost * 0.9 + (performance.now() - now) * 0.1;
    if (this.cost > 14) this.gap = EASY_MS;
    else if (this.cost < 7) this.gap = FULL_MS;
  };
}
