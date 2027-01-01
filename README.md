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
- [第一阶段实现路线图](docs/implementation-roadmap.md)
- [本地数据模型与持久化方案](docs/data-model-and-persistence.md)
- [领域模型类型定义](src/domain/model.ts)
- [结构化 PRD 模型与 Markdown 渲染器](src/domain/prd-document.ts)
- [持久化 Repository 接口](src/domain/repositories.ts)
- [SQLite 初始化入口](src/infrastructure/persistence/sqlite.ts)
- [SQLite 工作区 Repository](src/infrastructure/persistence/workspace-repository.ts)
- [文件资产 Repository](src/infrastructure/persistence/asset-repository.ts)
- [SQLite 资产索引迁移](src-tauri/migrations/002_asset_files.sql)
- [SQLite 初始迁移](src-tauri/migrations/001_initial.sql)

## 已确认的技术决策

- 本地持久化采用 **SQLite + 文件资产目录**。SQLite 保存业务实体、关系、版本索引和 Agent 运行记录；原型文件等大型资产存放在应用数据目录。
- PRD 采用 **结构化 JSON 为唯一事实源，Markdown 为阅读呈现**。所有 Agent 修改、版本比较和校验以结构化 JSON 为准；Markdown 由结构化文档确定性生成，不反向解析写入。
- SQLite 通过 Tauri 2 SQL 插件访问，数据库文件为应用本地 `workbench.db`，数据库迁移由 Rust 侧注册。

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

## 本地运行原型

当前仓库已包含 Tauri 2 + React + Vite + Tailwind CSS 的桌面原型骨架。

环境要求：Node.js（建议 20+）、Rust stable（当前 Tauri SQL 插件文档要求 Rust 1.94+），以及 Tauri 对应平台的系统依赖。

```bash
npm install
npm run dev
```

浏览器开发预览地址默认为 `http://localhost:1420`。启动桌面端：

```bash
npm run tauri dev
```

构建前端：

```bash
npm run build
```

SQLite 已接入桌面端初始化和 v1/v2 schema migrations；项目/需求基础工作流已接入本地数据库，文件资产读写和 SHA-256 校验已实现。PRD 编辑器、需求单元、设计规范、对话、原型版本、备份恢复和重启验收仍在实施中。
