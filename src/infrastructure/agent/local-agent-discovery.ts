import { invoke } from "@tauri-apps/api/core";

export type LocalAgentStatus = {
  id: "codex" | "claude-code";
  name: string;
  status: "not_installed" | "unavailable" | "ready" | "not_authenticated" | "check_failed";
  installed: boolean;
  authenticated: boolean;
  executablePath: string | null;
  version: string | null;
  detail: string;
};

/** Uses official CLI status commands; never reads or copies their credential files. */
export function discoverLocalAgents(): Promise<LocalAgentStatus[]> {
  return invoke<LocalAgentStatus[]>("discover_local_agents");
}
