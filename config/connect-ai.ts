/**
 * Connect AI — the MCP endpoint and the two assistants the /connect pages
 * walk through. Mirrors dehubweb's ConnectPage, ConnectChatGPTPage and
 * ConnectClaudePage constants; keep the URLs in step with those.
 */
// Sign-in connects the person's own account (and, with that permission, the
// agents they own). Personal keys are made on the web page. Agent connectors
// keep their separate key-based endpoint in agents.service.ts.
export const MCP_URL = 'https://riftn.com/mcp';
export const PERSONAL_KEYS_URL = 'https://riftn.com/connect#keys';

export type AiAppId = "chatgpt" | "claude";

export interface AiApp {
  id: AiAppId;
  /** Product name — never translated. */
  name: string;
  /** Opens the assistant on Riftn, ready to add. */
  appUrl: string;
  /** Where a custom connector is added by hand. */
  settingsUrl: string;
}

export const AI_APPS: Record<AiAppId, AiApp> = {
  chatgpt: {
    id: "chatgpt",
    name: "ChatGPT",
    appUrl:
      "https://chatgpt.com/apps#settings/Connectors?connector=asdk_app_6a4962fb2cdc8191afcda7ca74b6082c",
    settingsUrl: "https://chatgpt.com/#settings/Connectors",
  },
  claude: {
    id: "claude",
    name: "Claude",
    appUrl:
      `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Riftn&connectorUrl=${encodeURIComponent(MCP_URL)}`,
    settingsUrl: "https://claude.ai/customize/connectors?modal=add-custom-connector",
  },
};
