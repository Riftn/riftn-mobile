import { AI_APPS } from "../config/connect-ai";
import type { Connection } from "../services/connector.service";

/** The apps on the connect page"s line, in order. Any other linked app follows them. */
export const CONNECT_APPS = [
  { id: "chatgpt", name: "ChatGPT", url: AI_APPS.chatgpt.appUrl, hosts: /(^|\.)(chatgpt|openai)\.com$/, called: /^chatgpt$/i },
  { id: "claude", name: "Claude", url: AI_APPS.claude.appUrl, hosts: /(^|\.)claude\.(ai|com)$/, called: /^claude$/i },
  // These two run on a computer and mostly answer there, so a phone can't open them.
  { id: "cursor", name: "Cursor", desktop: true, hosts: /(^|\.)cursor\.(com|sh)$|^anysphere\.cursor-[a-z]+$/, called: /^cursor\b/i },
  { id: "vscode", name: "VS Code", desktop: true, hosts: /(^|\.)vscode\.dev$/, called: /^(visual studio code|vs ?code)\b/i },
] as const;
export type ConnectAppId = (typeof CONNECT_APPS)[number]["id"];

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/** Which app on the line a connection belongs to. A name alone is not enough: any website can call itself Cursor. */
export function appOf({ client_name, host, chatgpt }: Connection): ConnectAppId | undefined {
  if (chatgpt) return "chatgpt";
  const name = host?.replace(/:\d+$/, "").toLowerCase();
  return CONNECT_APPS.find(app => (name && app.hosts.test(name)) || (app.called.test(client_name) && (!name || LOCAL.test(name))))?.id;
}

export interface ConnectRow { key: string; app?: ConnectAppId; name: string; connection?: Connection }

/** One row for each known app, then every other connection: further ones of the same app, and apps Riftn doesn't know. */
export function connectRows(connections: Connection[]): ConnectRow[] {
  const linked = connections.filter(item => item.kind !== "key").sort((a, b) => (b.used_at ?? 0) - (a.used_at ?? 0));
  const taken = new Set<Connection>();
  const known = CONNECT_APPS.map(({ id, name }): ConnectRow => {
    const connection = linked.find(item => appOf(item) === id);
    if (connection) taken.add(connection);
    return { key: id, app: id, name, connection };
  });
  return [...known, ...linked.filter(item => !taken.has(item)).map(item => ({ key: item.id, app: appOf(item), name: item.client_name, connection: item }))];
}

/** The switches shown for a connected app. One switch can hold a few permissions that belong together. */
export const CONNECT_SWITCHES = [
  { id: "account", scopes: ["dehub:read", "dehub:money"] },
  { id: "post", scopes: ["dehub:social", "dehub:profile", "dehub:moderation"] },
  { id: "community", scopes: ["dehub:community"] },
  { id: "create", scopes: ["dehub:generate"] },
  { id: "messages", scopes: ["dehub:messages"] },
  { id: "agents", scopes: ["dehub:agents"] },
  { id: "gpu", scopes: ["dehub:gpu"] },
  { id: "pay", scopes: ["dehub:spend", "dehub:ads"] },
] as const;
export type ConnectSwitch = (typeof CONNECT_SWITCHES)[number];

/** On as soon as the app holds any part of it, so a switch never says "off" about something the app can still do. */
export const isOn = ({ scopes }: ConnectSwitch, held: string[]) => scopes.some(scope => held.includes(scope));
export const switched = ({ scopes }: ConnectSwitch, held: string[], on: boolean) => [...held.filter(scope => !scopes.some(own => own === scope)), ...(on ? scopes : [])];
