import type { AgentRun, ConversationMessage } from "./model";

/**
 * Host-local Agent execution contract.
 * Implementations invoke an installed, user-authenticated local Agent runtime (for example
 * Claude Code CLI or OpenAI Codex CLI); the workbench does not own model credentials
 * or call provider APIs directly. Adapters must honor AbortSignal and must not persist
 * workspace changes directly.
 */
export interface AgentExecutionRequest {
  run: AgentRun;
  instruction: string;
  messages: ConversationMessage[];
  context: {
    requirement: Record<string, unknown>;
    baseline: AgentRun["inputBaseline"];
    artifacts: Record<string, unknown>;
  };
  responseFormat: "text" | "json";
}

export interface AgentExecutionResult {
  assistantMessage: string;
  /** Structured proposals are reviewed and persisted by the application layer. */
  proposedChanges: Array<{
    artifactType: "prd" | "prototype" | "design_system" | "tech_config";
    payload: Record<string, unknown>;
    rationale: string;
  }>;
  /** Identifies the local runtime adapter, not a hosted API provider. */
  runtime?: "claude-code" | "codex" | string;
  model?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}

export interface AgentExecutor {
  execute(
    request: AgentExecutionRequest,
    signal: AbortSignal,
  ): Promise<AgentExecutionResult>;
}
