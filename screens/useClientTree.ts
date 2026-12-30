import { useEffect, useState } from "react";
import { canPreview, isReadmeOnly } from "./sourcePreview";

export const clients = ["Web", "Mobile", "TV", "Xbox"] as const;
export type Client = typeof clients[number];
type Entry = { name: string; type: string; size: number };
type View = { rows?: Entry[]; text?: string; notice?: string; error?: boolean };

export function useClientTree() {
  const [client, setClient] = useState<Client>("Web");
  const [path, setPath] = useState<Entry[]>([]);
  const [retry, refresh] = useState(0);
  const [loaded, show] = useState<{ path: Entry[]; retry: number; view: View }>();
  const current = path[path.length - 1];
  const root = "https://git.riftn.com/api/v1/repos/RiftnApps/" + client.toLowerCase();
  const filename = path.map(item => encodeURIComponent(item.name)).join("/");
  const blocked = current?.type === "file" && !canPreview(filename, current.size);
  // A new path must never show the previous directory or file for one frame.
  const view: View = blocked ? { notice: "Preview unavailable for this file type or size." }
    : loaded?.path === path && loaded.retry === retry ? loaded.view : {};
  useEffect(() => {
    if (blocked) return;
    const controller = new AbortController();
    const file = current?.type === "file";
    const url = root + (file ? "/raw/" : "/contents" + (filename ? "/" : "")) + filename + "?ref=main";
    async function read(): Promise<View> {
      const response = await fetch(url, { credentials: "omit", signal: controller.signal });
      if (!response.ok) throw new Error("Source unavailable");
      if (file) return { text: await response.text() };
      const rows: Entry[] = await response.json();
      return { rows: rows.filter(row => ["dir", "file"].includes(row.type) && !/[\\/]/.test(row.name) && !/^\.{1,2}$/.test(row.name))
        .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name)) };
    }
    void read().then(result => { if (!controller.signal.aborted) show({ path, retry, view: result }); })
      .catch(() => { if (!controller.signal.aborted) show({ path, retry, view: { error: true } }); });
    return () => controller.abort();
  }, [root, filename, current, retry, path, blocked]);
  const docsOnly = client === "Xbox" && !path.length && isReadmeOnly(view.rows);
  return { client, path, view, docsOnly, up: () => setPath(path.slice(0, -1)),
    open: (row: Entry) => setPath([...path, row]), retry: () => refresh(n => n + 1),
    select: (name: Client) => { if (name !== client || path.length) { setClient(name); setPath([]); } } };
}
