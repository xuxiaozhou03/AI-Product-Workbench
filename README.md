# AI 产品设计工作台

面向产品经理、设计师和技术团队的 AI 产品设计协作工作台。

第一期目标：通过 Agent 协作，将产品经理的想法转化为完整、可确认的 PRD，并进一步生成符合统一设计规范的高保真 PC 交互原型。

原型由设计稿、交互、动效和 Mock 数据组成，是可运行的纯前端演示，不是生产级前端工程。

## 当前产品基线

- [产品基线与范围](docs/product-baseline.md)
- [Agent 角色与职责](docs/agent-roles.md)
- [核心工作流](docs/workflows.md)
- [PRD 结构化需求模型与追踪机制（方案稿）](docs/prd-requirement-model.md)
- [产品 Agent 工作规范（阶段方案）](docs/prd-agent-workflow.md)

- [设计师 Agent 工作规范（阶段方案）](docs/design-agent-workflow.md)
- [原型专家 Agent 工作规范（阶段方案）](docs/prototype-agent-workflow.md)
- [高保真原型质量标准](docs/prototype-quality.md)
- [决策记录](docs/decisions/decision-log.md)

## 第一期边界

- 一个项目。
- 一套设计规范。
- 一份轻量技术配置。
- 一个项目下包含多个需求。
- 每个需求绑定自己的 PRD、原型及版本。
- 通过 Agent 对话创建、修改和优化需求及原型。
- 不提供可视化拖拽编辑器。
- 不生成生产级前端工程，不建设后端研发交付平台。

## 文档约定

本文档记录已确认的产品决策。尚未确定的事项必须明确标注为“待决策”，不得将建议或假设写成已确认需求。产品讨论形成新结论后，先更新本仓库，再以仓库文档作为后续讨论基线。