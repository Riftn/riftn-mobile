import { useEffect, useState } from "react";
import { canPreview, isReadmeOnly } from "./sourcePreview";

export const clients = ["Web", "Mobile", "TV", "Xbox"] as const;
export type Client = typeof clients[number];
type Entry = { name: string; type: string; size: number };
type View = { rows?: Entry[]; text?: string; error?: boolean };

export function useClientTree() {
  const [client, setClient] = useState<Client>("Web");
  const [path, setPath] = useState<Entry[]>([]);
  const [retry, refresh] = useState(0);
  const [view, show] = useState<View>({});
  const current = path[path.length - 1];
  const root = "https://git.riftn.com/api/v1/repos/RiftnApps/" + client.toLowerCase();
  const filename = path.map(item => encodeURIComponent(item.name)).join("/");
  useEffect(() => {
    const controller = new AbortController();
    const file = current?.type === "file";
    const url = root + (file ? "/raw/" : "/contents" + (filename ? "/" : "")) + filename + "?ref=main";
    async function read(): Promise<View> {
      if (file && !canPreview(filename, current.size)) {
        return { text: "Preview unavailable for this file type or size." };
      }
      const response = await fetch(url, { credentials: "omit", signal: controller.signal });
      if (!response.ok) throw new Error("Source unavailable");
      if (file) return { text: await response.text() };
      const rows: Entry[] = await response.json();
      return { rows: rows.filter(row => ["dir", "file"].includes(row.type) && !/[\\/]/.test(row.name) && !/^\.{1,2}$/.test(row.name))
        .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name)) };
    }
    show({});
    void read().then(result => { if (!controller.signal.aborted) show(result); })
      .catch(() => { if (!controller.signal.aborted) show({ error: true }); });
    return () => controller.abort();
  }, [root, filename, current, retry]);
  const docsOnly = client === "Xbox" && !path.length && isReadmeOnly(view.rows);
  return { client, path, view, docsOnly, up: () => setPath(path.slice(0, -1)),
    open: (row: Entry) => setPath([...path, row]), retry: () => refresh(n => n + 1),
    select: (name: Client) => { setClient(name); setPath([]); } };
}
