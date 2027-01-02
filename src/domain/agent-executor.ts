import type { AgentRun, ConversationMessage } from "./model";

/** A normalized request independent of vendor, model and transport. */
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

/** Capabilities vary by adapter; the orchestrator must not assume universal support. */
export interface AgentExecutorCapabilities {
  streaming: boolean;
  cancellation: boolean;
  structuredOutput: boolean;
  toolCalling: boolean;
  workspaceAccess: boolean;
  authenticationCheck: boolean;
  modelDiscovery: boolean;
}

export interface AgentExecutionResult {
  assistantMessage: string;
  /** Proposed changes are reviewed and persisted by the application layer. */
  proposedChanges: Array<{
    artifactType: "prd" | "prototype" | "design_system" | "tech_config";
    payload: Record<string, unknown>;
    rationale: string;
  }>;
  /** Actual adapter/runtime and model identifiers reported by the execution endpoint. */
  executorId: string;
  modelId?: string;
  modelName?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
  rawMetadata?: Record<string, unknown>;
}

export interface AgentExecutor {
  readonly id: string;
  readonly capabilities: AgentExecutorCapabilities;
  execute(
    request: AgentExecutionRequest,
    signal: AbortSignal,
  ): Promise<AgentExecutionResult>;
}
