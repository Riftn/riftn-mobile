/**
 * Apps connected to an account (ChatGPT, Claude and other MCP apps): what each
 * may do, and the calls Riftn makes to show, change and end them. Mirrors web's
 * `src/lib/account-connector.ts`; the rules live on the server.
 */
import i18n from "i18next";
import { getAuthToken } from "../libs/auth.utils";
import { tokenRefreshManager } from "../libs/token-refresh";

const SITE = "https://riftn.com";

export interface Connection {
  id: string;
  client_name: string;
  scopes: string[];
  expires_at: number;
  kind?: string;
  host?: string;
  /** ChatGPT connections can't pay. */
  chatgpt?: boolean;
  used_at?: number;
  daily_tokens?: number;
  spent_today?: number;
}
export interface ConnectionRequest {
  client_name: string;
  callback_origin: string;
  scopes: string[];
  trusted?: boolean;
  on_device?: boolean;
  client_host?: string;
  suggested?: string[];
  token_limits?: number[];
  token_limit?: number;
}
export interface PaymentRequest {
  id: string;
  app: string;
  what: string;
  to: string;
  tokens: number;
  status: "needs_approval" | "ready" | "paying" | "done" | "failed" | "unknown";
  error?: string;
}
export interface ConnectorActivity { at: number; app: string; title: string; ok: boolean; as?: string; url?: string; tokens?: number }

/** How many Tokens a day a connection may spend without asking on Riftn. 0 asks every time. */
export const TOKEN_LIMITS = [0, 1_000, 5_000, 10_000, 50_000, 100_000, 500_000];
export const TOKEN_LIMIT = 5_000;
const SPENDING = ["dehub:spend", "dehub:ads"];
export const paysWithTokens = (scopes: string[]) => scopes.some((scope) => SPENDING.includes(scope));

/** Every permission, in the order it is shown: the everyday ones first, private and paying ones last. */
export const PERMISSIONS = [
  { scope: "dehub:read", title: "accountConnect.canRead" },
  { scope: "dehub:social", title: "accountConnect.canSocial" },
  { scope: "dehub:profile", title: "accountConnect.canProfile" },
  { scope: "dehub:community", title: "accountConnect.canCommunity" },
  { scope: "dehub:generate", title: "accountConnect.canGenerate" },
  { scope: "dehub:moderation", title: "accountConnect.canModeration" },
  { scope: "dehub:agents", title: "accountConnect.canAgents" },
  { scope: "dehub:money", title: "accountConnect.canMoney" },
  { scope: "dehub:messages", title: "accountConnect.canMessages" },
  { scope: "dehub:gpu", title: "accountConnect.canGpu" },
  { scope: "dehub:spend", title: "accountConnect.canSpend" },
  { scope: "dehub:ads", title: "accountConnect.canAds" },
] as const;
async function read<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error_description || data.error || i18n.t("accountConnect.failed"));
  return data as T;
}

async function call<T>(route: string, wallet: string | undefined, body: object = {}): Promise<T> {
  await tokenRefreshManager.ensureFreshToken();
  const token = await getAuthToken();
  return read<T>(await fetch(`${SITE}/mcp/oauth/${route}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: SITE,
      "x-dehub-token": token ?? "",
      ...(wallet ? { "x-wallet-address": wallet.toLowerCase() } : {}),
    },
    body: JSON.stringify(body),
  }));
}

/** What an app asked for. Open to anyone holding the link, so it shows before sign-in too. */
export const getConnectionRequest = async (id: string) =>
  read<ConnectionRequest>(await fetch(`${SITE}/mcp/oauth/request?id=${encodeURIComponent(id)}`));

/** Says yes or no, and returns the address that takes the person back to the app. */
export const answerConnection = async (request: ConnectionRequest, wallet: string | undefined, answer: { request_id: string; approve: boolean; scopes: string[]; daily_tokens: number }) => {
  const { redirect } = await call<{ redirect: string }>("approve", wallet, answer);
  if (callbackOrigin(redirect) !== request.callback_origin) throw new Error(i18n.t("accountConnect.failed"));
  return redirect;
};

export const getConnections = async (wallet: string | undefined) =>
  (await call<{ connections: Connection[] }>("connections", wallet)).connections;
export const getConnectorActivity = async (wallet: string | undefined) =>
  (await call<{ activity: ConnectorActivity[] }>("activity", wallet)).activity;
export const endConnection = (wallet: string | undefined, id: string) => call("disconnect", wallet, { id });
export const setConnectionLimit = (wallet: string | undefined, id: string, daily_tokens: number) => call("limit", wallet, { id, daily_tokens });

/** Replaces what an app may do. It counts from its next call. */
export const setConnectionPermissions = (wallet: string | undefined, id: string, scopes: string[]) => call("permissions", wallet, { id, scopes });

/** Reads a payment an app asked for; with `approve`, answers it. */
export const connectorPayment = (wallet: string | undefined, id: string, approve?: boolean) =>
  call<PaymentRequest>("payment", wallet, { id, ...(approve === undefined ? {} : { approve }) });

/** Where an app wants people sent back to, written the way the server shows it. */
export function callbackOrigin(address: string) {
  const [, scheme = "", host = ""] = /^([a-z][a-z\d+.-]*:)(?:\/\/([^/?#]*))?/i.exec(address) ?? [];
  return host ? `${scheme}//${host}` : scheme;
}
