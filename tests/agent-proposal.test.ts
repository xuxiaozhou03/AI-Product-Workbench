import { describe, expect, it } from "vitest";
import { parseAgentProposal } from "../src/domain/agent-proposal";

const expected = { runId: "run-1", requirementId: "req-1", baseline: { prdVersionId: "prd-v1" } };
const valid = {
  schemaVersion: 1,
  runId: "run-1",
  requirementId: "req-1",
  artifactType: "prd",
  baselineVersionIds: { prdVersionId: "prd-v1" },
  summary: "补充搜索验收标准",
  rationale: "让验收条件可测试",
  changes: [{ op: "replace", path: "/acceptanceCriteria/0", value: "输入关键词后展示匹配结果", reason: "明确可验证行为" }],
  risks: [],
  questions: [],
};

describe("parseAgentProposal", () => {
  it("accepts a well-formed proposal", () => {
    expect(parseAgentProposal(JSON.stringify(valid), expected).ok).toBe(true);
  });
  it("accepts a JSON fenced response", () => {
    expect(parseAgentProposal("```json\n" + JSON.stringify(valid) + "\n```", expected).ok).toBe(true);
  });
  it("rejects mismatched baseline and identity", () => {
    const result = parseAgentProposal(JSON.stringify({ ...valid, runId: "other", baselineVersionIds: {} }), expected);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toContain("基线");
  });
  it("rejects unsupported artifact and unsafe malformed operations", () => {
    const result = parseAgentProposal(JSON.stringify({ ...valid, artifactType: "shell", changes: [{ op: "exec", path: "rm -rf", reason: "" }] }), expected);
    expect(result.ok).toBe(false);
  });
  it("extracts assistant proposal text from Codex JSONL events", () => {
    const stream = JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: JSON.stringify(valid) } });
    expect(parseAgentProposal(stream, expected).ok).toBe(true);
  });
  it("extracts final result from Claude stream-json events", () => {
    const stream = JSON.stringify({ type: "result", result: JSON.stringify(valid) });
    expect(parseAgentProposal(stream, expected).ok).toBe(true);
  });
  it("preserves invalid plain-text output as non-proposal", () => {
    expect(parseAgentProposal("分析完成，建议优化搜索", expected).ok).toBe(false);
  });
});
