import type { AgentRun, AgentRunStatus } from "./model";

const allowedTransitions: Record<AgentRunStatus, readonly AgentRunStatus[]> = {
  queued: ["running", "cancelled"],
  running: ["waiting_confirmation", "succeeded", "failed", "cancelled"],
  waiting_confirmation: ["running", "succeeded", "failed", "cancelled"],
  succeeded: [],
  failed: ["queued"],
  cancelled: [],
};

/**
 * Pure lifecycle transition guard. Persistence adapters must save the returned
 * record only after the transition has been accepted.
 */
export function transitionAgentRun(
  run: AgentRun,
  nextStatus: AgentRunStatus,
  now: string,
  details: Pick<Partial<AgentRun>, "error" | "modelProvider" | "modelName" | "outputArtifactIds"> = {},
): AgentRun {
  if (!allowedTransitions[run.status].includes(nextStatus)) {
    throw new Error(`不允许 Agent 任务从 ${run.status} 转换为 ${nextStatus}`);
  }

  const retryReset = nextStatus === "queued"
    ? { startedAt: undefined, finishedAt: undefined, error: undefined }
    : {};
  const starts = nextStatus === "running" && !run.startedAt
    ? { startedAt: now }
    : {};
  const finishes = ["succeeded", "failed", "cancelled"].includes(nextStatus)
    ? { finishedAt: now }
    : {};
  const error = nextStatus === "failed"
    ? details.error ?? run.error ?? "任务执行失败"
    : nextStatus === "running" || nextStatus === "succeeded" || nextStatus === "queued"
      ? undefined
      : run.error;

  return {
    ...run,
    ...details,
    ...retryReset,
    ...starts,
    ...finishes,
    status: nextStatus,
    ...(error ? { error } : { error: undefined }),
  };
}
