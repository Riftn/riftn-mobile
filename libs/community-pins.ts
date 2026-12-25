/* Pure helpers for the group chat pins list (kept apart from the component). */

export interface PinsPanelItem {
  id: string;
  sender: string;
  preview: string;
  message_type: string;
  image_url: string | null;
  pinned_at: string | null;
  pinned_by: string | null;
  reactionCount: number;
}

export type PinsFilter = "all" | "text" | "media" | "links";
const LINK = /https?:\/\/\S+/i;

export function filterPins(items: PinsPanelItem[], query: string, filter: PinsFilter): PinsPanelItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((p) => {
    if (filter === "text" && (p.message_type !== "text" || p.image_url)) return false;
    if (filter === "media" && !(p.image_url || p.message_type !== "text")) return false;
    if (filter === "links" && !LINK.test(p.preview)) return false;
    return !q || p.preview.toLowerCase().includes(q) || p.sender.toLowerCase().includes(q);
  });
}
