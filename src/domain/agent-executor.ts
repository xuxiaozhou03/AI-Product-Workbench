import type { AgentRun, ConversationMessage } from "./model";

/**
 * Provider-neutral contract for one model execution.
 * Implementations own provider credentials, transport, retries and response parsing.
 * They must honor AbortSignal and must not persist workspace changes directly.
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
  provider?: string;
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
