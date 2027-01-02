import { describe, expect, it } from "vitest";
import type { AgentRun } from "../src/domain/model";
import { transitionAgentRun } from "../src/domain/agent-run-lifecycle";

const makeRun = (overrides: Partial<AgentRun> = {}): AgentRun => ({
  id: "run-1",
  requirementId: "req-1",
  agentType: "product",
  taskType: "draft_prd",
  status: "queued",
  inputBaseline: {},
  outputArtifactIds: [],
  createdAt: "2027-01-01T00:00:00.000Z",
  ...overrides,
});

describe("transitionAgentRun", () => {
  it("starts a queued run and records its first start time", () => {
    const next = transitionAgentRun(makeRun(), "running", "2027-01-01T00:01:00.000Z");
    expect(next.status).toBe("running");
    expect(next.startedAt).toBe("2027-01-01T00:01:00.000Z");
    expect(next.finishedAt).toBeUndefined();
  });

  it("does not overwrite the original start time when resuming confirmation", () => {
    const next = transitionAgentRun(
      makeRun({ status: "waiting_confirmation", startedAt: "2027-01-01T00:01:00.000Z" }),
      "running",
      "2027-01-01T00:02:00.000Z",
    );
    expect(next.startedAt).toBe("2027-01-01T00:01:00.000Z");
  });

  it("records failure details and finish time", () => {
    const next = transitionAgentRun(makeRun({ status: "running" }), "failed", "2027-01-01T00:03:00.000Z", { error: "provider unavailable" });
    expect(next.error).toBe("provider unavailable");
    expect(next.finishedAt).toBe("2027-01-01T00:03:00.000Z");
  });

  it("clears stale execution metadata when retrying a failed run", () => {
    const next = transitionAgentRun(
      makeRun({ status: "failed", startedAt: "old-start", finishedAt: "old-finish", error: "old error" }),
      "queued",
      "2027-01-01T00:04:00.000Z",
    );
    expect(next.status).toBe("queued");
    expect(next.startedAt).toBeUndefined();
    expect(next.finishedAt).toBeUndefined();
    expect(next.error).toBeUndefined();
  });

  it("rejects transitions from terminal states", () => {
    expect(() => transitionAgentRun(makeRun({ status: "cancelled" }), "running", "now")).toThrow();
    expect(() => transitionAgentRun(makeRun({ status: "succeeded" }), "queued", "now")).toThrow();
  });

  it("does not mutate the original run", () => {
    const original = makeRun();
    transitionAgentRun(original, "cancelled", "now");
    expect(original.status).toBe("queued");
  });
});
