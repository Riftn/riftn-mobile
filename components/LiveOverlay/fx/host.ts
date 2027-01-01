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
import { isCreatorMedia, isOverlayFont, isSheet, type OwnFont } from "../../../libs/live-overlay/fx/config";
import type { Host, Translate } from "../../../libs/live-overlay/fx/kit";
import { ownFamily, sheetFacts, type FontId, type Picture, type Pictures } from "../../../libs/live-overlay/fx/pen";
import { addOwnTypeface, addTypeface, hasTypeface } from "../../../libs/live-overlay/skia-pen";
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
const asked = new Set<string>();

/** Load the typefaces an overlay uses, and only those. */
export function loadOverlayFonts(ids: Iterable<FontId>, own: Iterable<OwnFont> = []) {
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
  for (const font of own) {
    if (asked.has(font.url) || hasTypeface(ownFamily(font.id)) || !isOverlayFont(font.url)) continue;
    asked.add(font.url);
    // Until it is here, and if it never comes, the look's own typeface stands in.
    Skia.Data.fromURI(font.url)
      .then((data) => {
        if (!addOwnTypeface(font.id, data)) asked.delete(font.url);
      })
      .catch(() => asked.delete(font.url));
  }
}

const MAX_PICTURES = 32;
/** A sheet is a large picture once it is opened, so only a few are held. */
const MAX_SHEETS = 3;
const RETRY_MS = 20_000;

interface Entry {
  picture: Picture | null;
  failedAt: number;
  stop: () => void;
}

const still = (image: SkImage): Picture => ({ source: image, width: image.width(), height: image.height() });

/** What only a browser plays. GIF and WebP run here as they are. */
const isClip = (url: string) => /\.webm$/i.test(url);

/** Pictures by address, moving ones included. The oldest goes when there are too many. */
export class PictureStore implements Pictures {
  private entries = new Map<string, Entry>();
  private closed = false;

  /** `holds`: keep moving pictures on their first frame, for someone who asked for less motion. */
  constructor(private holds: () => boolean = () => reduced) {}

  get(url: string, sheet?: string): Picture | null {
    // A clip is shown from its sheet of frames. One saved without a sheet has nothing to show here.
    if (!isClip(url)) return this.open(url);
    if (!sheet || !isSheet(sheet)) return null;
    if (!this.entries.has(sheet) && [...this.entries.keys()].filter(isSheet).length >= MAX_SHEETS) return null;
    const facts = sheetFacts(sheet)!;
    const whole = this.open(sheet);
    if (!whole) return null;
    const frame = this.holds() ? 0 : Math.floor(performance.now() / facts.frameMs) % facts.frames;
    return { source: whole.source, width: facts.width, height: facts.height, sheet: { columns: facts.columns, rows: facts.rows, frame } };
  }

  private open(url: string): Picture | null {
    if (this.closed) return null;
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
    const facts = isSheet(url) ? sheetFacts(url) : null;
    if (facts && (image.width() !== facts.width * facts.columns || image.height() !== facts.height * facts.rows)) throw new Error("not the sheet it says it is");
    entry.picture = still(image);
  }

  /** Animated GIF and WebP, one frame held at a time. */
  private roll(film: SkAnimatedImage, entry: Entry) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    let held: SkImage | null = null;
    entry.stop = () => {
      over = true;
      if (timer) clearTimeout(timer);
      entry.picture = null;
      held?.dispose();
      film.dispose();
    };
    const show = () => {
      if (over) return;
      const frame = film.getCurrentFrame();
      if (frame) {
        entry.picture = still(frame);
        // Given back at once: waiting for the collector would pile up whole frames.
        held?.dispose();
        held = frame;
      }
      if (this.holds()) return;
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
export const prefersReduced = () => reduced;
let listening = false;
function followReduceMotion() {
  if (listening) return;
  listening = true;
  AccessibilityInfo.isReduceMotionEnabled().then((on) => (reduced = on), () => undefined);
  AccessibilityInfo.addEventListener("reduceMotionChanged", (on) => (reduced = on));
}

export function phoneHost(options: { t?: Translate; pictures: Pictures; reduced?: () => boolean; still?: () => boolean; play?: Host["play"] }): Host {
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
    still: options.still,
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
