import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type LocalAgentId = "codex" | "claude-code";

export type AgentProcessEvent = {
  runId: string;
  kind: "started" | "output" | "output_truncated" | "stream_error" | "succeeded" | "failed" | "cancelled" | "timed_out";
  stream: "stdout" | "stderr" | null;
  text: string | null;
  exitCode: number | null;
  message: string | null;
};

/** Starts the official CLI in an isolated, empty task directory. */
export function startLocalAgentProcess(
  runId: string,
  agentId: LocalAgentId,
  prompt: string,
): Promise<void> {
  return invoke("start_agent_process", {
    input: { runId, agentId, prompt },
  });
}

export function cancelLocalAgentProcess(runId: string): Promise<boolean> {
  return invoke<boolean>("cancel_agent_process", { runId });
}

export function subscribeToAgentProcessEvents(
  handler: (event: AgentProcessEvent) => void,
): Promise<UnlistenFn> {
  return listen<AgentProcessEvent>("agent-process-event", (event) => handler(event.payload));
}
