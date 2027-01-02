import type { AgentRunBaseline } from "./model";

export type ProposalArtifactType = "prd" | "prototype";
export interface AgentProposalChange {
  op: "replace" | "add" | "remove";
  path: string;
  value?: unknown;
  reason: string;
}
export interface AgentProposal {
  schemaVersion: 1;
  runId: string;
  requirementId: string;
  artifactType: ProposalArtifactType;
  baselineVersionIds: AgentRunBaseline;
  summary: string;
  rationale: string;
  changes: AgentProposalChange[];
  risks: string[];
  questions: string[];
}

export type ProposalParseResult =
  | { ok: true; proposal: AgentProposal }
  | { ok: false; errors: string[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  if (/^\\s*\\{[\\s\\S]*\\}\\s*$/.test(trimmed)) return JSON.parse(trimmed) as unknown;

  // Codex --json and Claude stream-json emit JSONL events; keep assistant-authored content only.
  const assistantText: string[] = [];
  for (const line of trimmed.split(/\\r?\\n/)) {
    try {
      const event: unknown = JSON.parse(line);
      if (!isRecord(event)) continue;
      const item = isRecord(event.item) ? event.item : undefined;
      if (item?.type === "agent_message" && typeof item.text === "string") assistantText.push(item.text);
      if (event.type === "result" && typeof event.result === "string") assistantText.push(event.result);
      if (event.type === "assistant" && isRecord(event.message) && Array.isArray(event.message.content)) {
        for (const part of event.message.content) {
          if (isRecord(part) && part.type === "text" && typeof part.text === "string") assistantText.push(part.text);
        }
      }
    } catch { /* Ignore progress and incomplete JSONL lines. */ }
  }
  const extracted = assistantText.join("\\n").trim();
  const fenced = extracted.match(/```(?:json)?\\s*([\\s\\S]*?)\\s*```/i);
  return JSON.parse(fenced?.[1] ?? extracted) as unknown;
}

/** Parse and validate an Agent proposal without applying any change to persisted artifacts. */
export function parseAgentProposal(
  output: string,
  expected: { runId: string; requirementId: string; baseline: AgentRunBaseline },
): ProposalParseResult {
  let value: unknown;
  try {
    value = extractJson(output);
  } catch {
    return { ok: false, errors: ["输出不是单一有效 JSON；原始结果已保留，未形成可审批提案。"] };
  }
  if (!isRecord(value)) return { ok: false, errors: ["提案根节点必须是 JSON 对象。"] };

  const errors: string[] = [];
  if (value.schemaVersion !== 1) errors.push("schemaVersion 必须为 1。");
  if (value.runId !== expected.runId) errors.push("runId 与当前任务不匹配。");
  if (value.requirementId !== expected.requirementId) errors.push("requirementId 与当前需求不匹配。");
  if (value.artifactType !== "prd" && value.artifactType !== "prototype") errors.push("artifactType 仅支持 prd 或 prototype。");
  if (!isRecord(value.baselineVersionIds) || JSON.stringify(value.baselineVersionIds) !== JSON.stringify(expected.baseline)) {
    errors.push("提案基线与任务启动时记录的版本基线不一致。");
  }
  if (typeof value.summary !== "string" || !value.summary.trim()) errors.push("summary 必须是非空字符串。");
  if (typeof value.rationale !== "string" || !value.rationale.trim()) errors.push("rationale 必须是非空字符串。");
  if (!Array.isArray(value.changes) || value.changes.length === 0) errors.push("changes 必须至少包含一项变更。");
  else value.changes.forEach((change, index) => {
    if (!isRecord(change)) { errors.push(`changes[${index}] 必须是对象。`); return; }
    if (!["replace", "add", "remove"].includes(String(change.op))) errors.push(`changes[${index}].op 不受支持。`);
    if (typeof change.path !== "string" || !change.path.startsWith("/")) errors.push(`changes[${index}].path 必须是以 / 开头的 JSON Pointer。`);
    if (typeof change.reason !== "string" || !change.reason.trim()) errors.push(`changes[${index}].reason 必须说明变更原因。`);
    if (change.op !== "remove" && !("value" in change)) errors.push(`changes[${index}] 缺少 value。`);
    if (change.op === "remove" && "value" in change) errors.push(`changes[${index}] 的 remove 操作不能包含 value。`);
  });
  if (!isStringArray(value.risks)) errors.push("risks 必须是字符串数组。");
  if (!isStringArray(value.questions)) errors.push("questions 必须是字符串数组。");
  if (errors.length) return { ok: false, errors };

  return { ok: true, proposal: value as unknown as AgentProposal };
}
