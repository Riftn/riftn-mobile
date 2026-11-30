/**
 * Filters people make and share. Same API as web's `lib/made-filters`.
 *
 * A filter is a colour look (the post composer's photo filter numbers), an
 * optional colour wash, a vignette and an optional frame picture laid over the
 * whole Moment. Filters are public: anyone can use, share or report one, and
 * three reports hide it until a moderator looks. Face props only work on web
 * video calls, so the app keeps the field but does not draw it.
 */
import { apiClient } from "../libs";
import { xhrUploadFormData } from "../libs/xhr-upload";

export interface MadeFilterLook {
  brightness: number;
  contrast: number;
  saturation: number;
  grayscale: number;
  sepia: number;
  hueRotate: number;
}

export interface MadeFilterRecipe {
  name: string;
  look: MadeFilterLook;
  tint: { color: string; amount: number } | null;
  vignette: number;
  face: string;
}

export interface MadeFilter extends MadeFilterRecipe {
  id: string;
  frameUrl: string | null;
  uses: number;
  author: { address: string | null; username: string | null; displayName: string | null; avatarImageUrl: string | null };
  mine: boolean;
  hidden: boolean;
  createdAt: string;
}

export const NEUTRAL_LOOK: MadeFilterLook = { brightness: 100, contrast: 100, saturation: 100, grayscale: 0, sepia: 0, hueRotate: 0 };

/** Slider ranges, as the server clamps them. */
export const LOOK_RANGES: Record<keyof MadeFilterLook, [number, number]> = {
  brightness: [50, 150],
  contrast: [50, 150],
  saturation: [0, 200],
  grayscale: [0, 100],
  sepia: [0, 100],
  hueRotate: [-180, 180],
};

/** Wash colours to pick from (one tap, no colour wheel). */
export const TINT_COLORS = ["#ff8a3d", "#ff4f8b", "#a66bff", "#3d8bff", "#2fd4a7", "#ffd84d", "#ffffff", "#000000"] as const;

/** The link people share. Opens the filter's page, where anyone can use it. */
export function filterLink(id: string): string {
  return `https://riftn.com/filter/${id}`;
}

export function isFilterId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

/** The wash as rgba with its strength, or null. */
export function tintRgba(tint: MadeFilterRecipe["tint"]): string | null {
  if (!tint || !(tint.amount > 0) || !/^#[0-9a-f]{6}$/i.test(tint.color)) return null;
  const n = parseInt(tint.color.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.min(0.6, tint.amount / 100)})`;
}

/** Vignette edge darkness, 0..0.85. */
export function vignetteAlpha(vignette: number): number {
  return vignette > 0 ? Math.min(1, vignette / 100) * 0.85 : 0;
}

/** True when the filter has something to lay over a picture (wash, vignette or frame). */
export function hasOverlay(filter: Pick<MadeFilter, "tint" | "vignette" | "frameUrl"> | null | undefined): boolean {
  return !!filter && (!!tintRgba(filter.tint) || filter.vignette > 0 || !!filter.frameUrl);
}

export function isNeutralLook(look: MadeFilterLook | null | undefined): boolean {
  return !look || (Object.keys(NEUTRAL_LOOK) as (keyof MadeFilterLook)[]).every((k) => look[k] === NEUTRAL_LOOK[k]);
}

const enc = encodeURIComponent;

export function listFilters(sort: "popular" | "new" = "popular", signedIn = false): Promise<{ items: MadeFilter[]; nextPage: number | null }> {
  return apiClient.get("/filters", { isAuthRequired: signedIn, quiet: true, params: { sort } });
}

export function myFilters(): Promise<{ items: MadeFilter[] }> {
  return apiClient.get("/filters/mine", { quiet: true });
}

export function getFilter(id: string, signedIn = false): Promise<{ filter: MadeFilter }> {
  return apiClient.get(`/filters/${enc(id)}`, { isAuthRequired: signedIn, quiet: true });
}

export function createFilter(recipe: MadeFilterRecipe, frame?: { uri: string; mimeType: string } | null): Promise<{ filter: MadeFilter }> {
  const fd = new FormData();
  fd.append("spec", JSON.stringify(recipe));
  if (frame) {
    const ext = frame.mimeType.includes("png") ? "png" : "jpg";
    // @ts-ignore React Native FormData file shape
    fd.append("frame", { uri: frame.uri, name: `frame.${ext}`, type: frame.mimeType } as any);
  }
  return xhrUploadFormData<{ filter: MadeFilter }>({ endpoint: "/filters", formData: fd });
}

export function deleteFilter(id: string): Promise<{ ok: boolean }> {
  return apiClient.delete(`/filters/${enc(id)}`);
}

export function countFilterUse(id: string): Promise<{ uses: number }> {
  return apiClient.post(`/filters/${enc(id)}/use`, {}, { quiet: true });
}

export function reportFilter(id: string, reason: string): Promise<{ ok: boolean }> {
  return apiClient.post(`/filters/${enc(id)}/report`, { reason });
}
