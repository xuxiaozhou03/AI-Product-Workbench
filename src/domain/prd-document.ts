/**
 * Structured PRD is the canonical source of truth.
 * Markdown is a deterministic reading projection and must never be parsed
 * back into this document to perform writes.
 */
export interface PRDDocument {
  schemaVersion: 1;
  title: string;
  summary: string;
  goals: string[];
  nonGoals: string[];
  userRoles: Array<{ id: string; name: string; description: string }>;
  scenarios: Array<{
    id: string;
    title: string;
    actor: string;
    preconditions: string[];
    steps: string[];
    expectedOutcome: string;
  }>;
  functionalRequirements: Array<{
    id: string;
    title: string;
    description: string;
    priority: "must" | "should" | "could" | "wont";
    acceptanceCriteria: string[];
    sourceUnitIds: string[];
  }>;
  businessRules: Array<{ id: string; rule: string; sourceUnitIds: string[] }>;
  dataDefinitions: Array<{
    id: string;
    name: string;
    description: string;
    fields: Array<{ name: string; type: string; required: boolean; description?: string }>;
  }>;
  exceptions: Array<{ id: string; condition: string; expectedHandling: string }>;
  openQuestions: Array<{ id: string; question: string; impact: string }>;
  updatedAt: string;
}

function bullets(items: string[]): string {
  return items.length ? items.map((item) => `- ${item}`).join("\n") : "- 暂无";
}

/** Render a stable Markdown view from the canonical structured PRD. */
export function renderPRDMarkdown(document: PRDDocument): string {
  const sections = [
    `# ${document.title || "未命名需求"}`,
    `## 需求概述\n${document.summary || "待补充"}`,
    `## 产品目标\n${bullets(document.goals)}`,
    `## 非目标\n${bullets(document.nonGoals)}`,
    `## 用户角色\n${document.userRoles.length ? document.userRoles.map((role) => `### ${role.name}\n${role.description}`).join("\n\n") : "暂无"}`,
    `## 使用场景\n${document.scenarios.length ? document.scenarios.map((scenario) => `### ${scenario.title}\n**角色：** ${scenario.actor}\n\n**前置条件**\n${bullets(scenario.preconditions)}\n\n**操作步骤**\n${scenario.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}\n\n**预期结果：** ${scenario.expectedOutcome}`).join("\n\n") : "暂无"}`,
    `## 功能需求\n${document.functionalRequirements.length ? document.functionalRequirements.map((item) => `### ${item.id} ${item.title}\n**优先级：** ${item.priority}\n\n${item.description}\n\n**验收标准**\n${bullets(item.acceptanceCriteria)}`).join("\n\n") : "暂无"}`,
    `## 业务规则\n${document.businessRules.length ? document.businessRules.map((item) => `- **${item.id}** ${item.rule}`).join("\n") : "暂无"}`,
    `## 数据定义\n${document.dataDefinitions.length ? document.dataDefinitions.map((item) => `### ${item.name}\n${item.description}\n\n${item.fields.map((field) => `- ${field.name}（${field.type}，${field.required ? "必填" : "选填"}）：${field.description ?? ""}`).join("\n")}`).join("\n\n") : "暂无"}`,
    `## 异常处理\n${document.exceptions.length ? document.exceptions.map((item) => `- **${item.condition}**：${item.expectedHandling}`).join("\n") : "暂无"}`,
    `## 待确认问题\n${document.openQuestions.length ? document.openQuestions.map((item) => `- **${item.question}**：${item.impact}`).join("\n") : "- 暂无"}`,
  ];
  return sections.join("\n\n").trim() + "\n";
}
