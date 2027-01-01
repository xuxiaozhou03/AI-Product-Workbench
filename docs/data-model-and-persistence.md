# 本地数据模型与持久化方案 v0.1

- 状态：核心存储决策已确认；实现持续推进中
- 对应阶段：I-1 / I-2
- 依据：产品基线 D-001、D-002、D-008、D-009、D-013
- 本文不代表已经完成数据库实现；字段可在实现前根据验收反馈调整。

## 1. 本轮要解决的问题

当前主要业务数据由 React 组件状态承载，刷新或关闭应用后无法可靠恢复。与此同时，需求、PRD、设计规范、原型和 Agent 执行记录尚未形成稳定的数据归属关系。

本方案先定义持久化边界和领域实体，再选择具体存储实现。目标不是提前建设复杂多租户平台，而是让第一期单项目工作台的数据可靠、可迁移、可追踪。

## 2. 已确认的存储方向

**本地持久化采用 SQLite + 文件资产目录。** SQLite 是业务数据的正式存储，不使用 localStorage 作为事实数据源。

原因：
- 第一阶段虽然只有一个项目，但需求、需求单元、版本、映射和 Agent 运行记录之间存在明确关系。
- PRD / 原型版本需要追加保存、事务提交和可靠回滚语义。
- 未来需要按需求、版本、状态和关联关系查询，关系型结构更容易保持一致性。
- SQLite 可作为桌面应用本地单文件数据库，不需要第一期部署服务端。

已落地的技术基线：
- Tauri 2 SQL 插件负责前端数据库访问，Rust 侧注册 SQLite v1/v2 migrations。
- 数据库和资产统一放在 Tauri app_data_dir 下，避免不同访问层指向不同文件。
- Rust 命令使用 rusqlite transaction 处理项目当前指针和 PRD 版本追加等关键写入。
- 原型等文件型资产存放在 app_data_dir/assets 下；SQLite asset_files 表登记相对路径、版本归属、文件大小和 SHA-256。

建议采用“SQLite 元数据 + 文件资产目录”的组合：
- SQLite 保存实体、关系、状态、版本元数据和小型结构化内容。
- 大型原型源码包、导入文件、图片等放在应用管理的项目资产目录。
- 数据库记录资产相对路径、内容摘要、媒体类型和大小。
- 项目备份必须同时包含数据库和资产目录，不能只备份数据库。

该组合已由产品负责人确认。当前已接入 Tauri 2 SQL 插件、SQLite v1/v2 schema migrations、项目/需求 Repository、PRD 版本追加入口和文件资产 Repository。资产写入后登记 SHA-256 索引，读取时校验摘要。备份恢复、文件资产孤儿清理和重启验收仍待实现。

## 3. 领域关系

第一期的逻辑关系：

```text
Project (唯一)
├── Requirements (多个)
│   ├── RequirementUnits (多个)
│   ├── PRD
│   │   └── PRDVersions (多个，不可覆盖)
│   ├── Prototype
│   │   └── PrototypeVersions (多个，不可覆盖)
│   ├── Conversations
│   │   └── Messages
│   └── AgentRuns
├── DesignSystem (唯一)
│   └── DesignSystemVersions (多个，不可覆盖)
└── TechConfig (唯一)
    └── TechConfigVersions (多个，不可覆盖)
```

关系约束：
- Project 是第一期唯一项目，不建设多项目 UI，但数据结构保留 project_id，避免未来实体归属不清。
- Requirement 必须属于 Project。
- PRD 和 Prototype 各自属于一个 Requirement；两者版本独立。
- RequirementUnit 属于 Requirement，ID 创建后稳定。
- DesignSystem 和 TechConfig 是 Project 级唯一配置。
- AgentRun 记录其输入使用的需求、PRD、设计规范和技术配置版本，避免无法复现上下文。
- PrototypeVersion 保存生成时使用的 PRD / DesignSystem / TechConfig 基线版本。

## 4. 实体字段建议

以下为第一版逻辑字段，不要求数据库列名与本文完全一致。

### 4.1 Project

| 字段 | 说明 |
|---|---|
| id | 稳定 ID |
| name | 项目名称 |
| description | 项目描述，可为空 |
| created_at / updated_at | ISO 8601 时间 |
| schema_version | 数据结构版本 |

### 4.2 Requirement

| 字段 | 说明 |
|---|---|
| id | 稳定 ID |
| project_id | 所属项目 |
| key | 展示编号，如 REQ-001，在项目内唯一 |
| title | 需求名称 |
| description | 需求背景 / 简述 |
| status | draft / in_progress / pending_confirmation / completed / archived |
| current_prd_version_id | 当前 PRD 版本，可为空 |
| current_prototype_version_id | 当前原型版本，可为空 |
| created_at / updated_at | 时间 |

需求状态与需求单元的确定性状态是不同概念，不得混用。

### 4.3 RequirementUnit

| 字段 | 说明 |
|---|---|
| id | 稳定 ID，如 RU-001 |
| requirement_id | 所属需求 |
| type | scenario / page / action / rule / data_field / state / exception / acceptance |
| title | 名称 |
| description | 具体内容 |
| certainty | confirmed / pending / blocked |
| priority | 可为空，未提供时不推断 |
| source_ref | 来源对话、附件或上游单元引用 |
| lifecycle_status | active / deprecated |
| created_at / updated_at | 时间 |

需求单元关系单独存储，至少包含 source_unit_id、target_unit_id、relation_type。允许 contains、depends_on、constrains、reads、writes、transitions、verifies、derived_from 等关系。

### 4.4 PRD 与版本

**已确认：结构化 JSON 是唯一事实源，Markdown 是阅读呈现层。** Agent 修改、校验、版本比较和追踪均以 JSON 结构化文档为准；Markdown 由结构化文档确定性生成，不允许解析 Markdown 后反向写入 JSON。

PRD 逻辑主体：
- id
- requirement_id
- current_version_id
- created_at / updated_at

PRDVersion：
- id
- prd_id
- version_number
- structured_json（规范化 PRDDocument，唯一事实源）
- markdown_content（由 JSON 生成的阅读投影，不作为写入事实源）
- change_summary
- status（draft / pending_confirmation / confirmed / superseded）
- created_at
- created_by（user / agent）

版本内容一经创建不可原地覆盖。编辑应创建新版本；确认动作更新当前版本指针，不修改历史版本。

### 4.5 Prototype 与版本

Prototype 逻辑主体：
- id
- requirement_id
- current_version_id
- created_at / updated_at

PrototypeVersion：
- id
- prototype_id
- version_number
- asset_manifest
- entry_path
- requirement_baseline_version_id
- prd_version_id
- design_system_version_id
- tech_config_version_id
- change_summary
- validation_summary
- status（draft / pending_confirmation / confirmed / superseded）
- created_at
- created_by（user / agent）

asset_manifest 描述原型版本包含的文件资产及其相对路径、摘要和媒体类型。原型版本不应只保存一个可变目录路径，否则历史版本可能被后续修改污染。

### 4.6 DesignSystem / TechConfig

两者均采用“唯一主体 + 不可覆盖版本”：
- 主体保存当前版本 ID。
- 版本保存结构化内容、来源和变更说明。
- 设计规范版本还应记录来源文件 / URL 的引用及解析状态。
- 技术配置版本记录框架、组件库、路由、样式和运行约束；具体值以用户确认内容为准。

### 4.7 Conversation / Message / AgentRun

Conversation：
- id、requirement_id、title、created_at、updated_at。

Message：
- id、conversation_id、role、content、attachments、created_at。
- role 至少区分 user、assistant、system、agent。

AgentRun：
- id、requirement_id、conversation_id、agent_type、task_type、status。
- input_baseline：本次任务使用的 PRD、设计规范、技术配置和原型版本 ID。
- output_artifact_ids：输出的提案或版本引用。
- error、started_at、finished_at、model_provider、model_name。
- status 至少包含 queued、running、waiting_confirmation、succeeded、failed、cancelled。

Agent 生成的内容先作为草稿或变更提案，用户确认后才推进正式版本指针。

## 5. 版本和确认规则

1. 版本号按所属产物单独递增，例如同一需求的 PRD v1、v2 与原型 v1、v2 独立编号。
2. 版本记录不可覆盖；更正通过创建新版本完成。
3. “当前版本”由主体上的 current_version_id 指针表达。
4. 恢复历史版本不删除新版本，也不回写历史版本；应创建一个新的版本，内容基于被恢复版本，并记录 restore_from_version_id。
5. Agent 提案未确认前，不修改当前正式版本指针。
6. PRD 版本变化后，记录与当前原型基线的差异状态；不得默认原型已同步。
7. 每次原型版本必须记录其依赖的 PRD、设计规范和技术配置版本。

## 6. 持久化与一致性要求

- 所有时间使用带时区的 ISO 8601 时间。
- 所有实体使用稳定 ID，不依赖数组下标或列表顺序。
- 关键写操作使用数据库事务：新增版本与更新 current_version_id 必须原子提交。当前 PRD 版本写入由 Tauri Rust command 使用 rusqlite transaction 完成；不得用连接池上多次独立 execute 模拟事务。
- 文件资产写入应用数据目录，采用临时文件后 rename 的方式落盘，并在 SQLite 中登记 SHA-256；读取时重新计算摘要校验。
- 读取失败、数据库损坏或迁移失败时，必须提示用户并保留原始数据；禁止静默初始化空项目覆盖旧数据。
- 数据库迁移按 schema_version 顺序执行，并在迁移前创建备份。
- 自动保存需要明确“已保存 / 保存中 / 保存失败”状态。
- 项目导出备份包含数据库、资产目录、manifest 和版本信息；导入前校验结构及摘要。
- 第一阶段单机本地使用，不引入用户账号、云同步和协作冲突解决。

## 7. 建议的数据访问边界

React 页面不得直接操作 SQL、文件系统或散落的 localStorage key。

建议分层：

```text
React Pages / Components
        |
Application Services
        |
Domain Repositories (Requirement, PRD, Prototype, DesignSystem...)
        |
Persistence Adapters
   ├── SQLite adapter
   └── Asset file adapter
```

约束：
- UI 通过 application service 执行业务动作。
- service 负责事务边界、状态转换和版本指针更新。
- repository 负责实体读写，不承载页面展示逻辑。
- Agent 未来也调用相同的 application service，不允许绕过业务规则直接写库。
- Mock 数据作为开发 fixture，不与用户真实项目数据混用。

## 8. 迁移现有原型的建议顺序

1. 定义 TypeScript domain types 和 schemaVersion。
2. 实现 repository 接口与内存 adapter，先把 UI 与存储解耦。
3. 将当前 Mock 数据转换为初始化 fixture，明确标记为示例项目。
4. 接入 SQLite 和资产文件 adapter。
5. 实现项目、需求、对话、PRD 和设计规范的保存恢复。
6. 再迁移原型快照和原型资产。
7. 最后实现导入导出、备份恢复和升级迁移测试。

不要在同一个迭代同时重构全部 UI、引入真实 Agent 和重写原型运行环境。

## 9. 本方案验收清单

- [ ] 一个项目下可创建多个需求，需求之间数据隔离。
- [ ] 每个需求可独立保存 PRD 和原型版本。
- [ ] 需求单元 ID 稳定，需求关系可持久化。
- [ ] 设计规范与技术配置各自只有一个当前主体版本。
- [ ] 版本创建不可覆盖历史版本，恢复会产生新版本。
- [ ] Agent 运行能记录输入基线和输出引用。
- [ ] 页面不直接依赖具体数据库实现。
- [ ] 关闭重启后可恢复项目数据。
- [ ] 数据库和文件资产可以完整备份、校验和恢复。
- [ ] 迁移失败不会静默覆盖用户数据。

## 10. 仍需确认的决策

1. 需求生命周期状态是否采用本文建议枚举，或继续沿用当前界面状态文案。
2. 原型版本资产采用完整文件快照，还是内容寻址的增量存储（第一期建议先完整快照，避免复杂化）。
3. 资产目录的具体布局、清理策略、备份恢复与导入校验细节。
