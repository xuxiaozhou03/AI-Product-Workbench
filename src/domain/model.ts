/**
 * Domain contract for the first-phase single-project workspace.
 *
 * This file intentionally contains no persistence implementation. Keep UI state,
 * storage adapters and Agent orchestration outside this domain contract.
 * Changes to persisted shapes must be accompanied by a schema migration.
 */

export const PROJECT_SCHEMA_VERSION = 1 as const;

export type EntityId = string;
export type ISODateTime = string;

export type RequirementStatus =
  | "draft"
  | "in_progress"
  | "pending_confirmation"
  | "completed"
  | "archived";

export type Certainty = "confirmed" | "pending" | "blocked";

export type RequirementUnitType =
  | "scenario"
  | "page"
  | "action"
  | "rule"
  | "data_field"
  | "state"
  | "exception"
  | "acceptance";

export type RequirementUnitRelationType =
  | "contains"
  | "depends_on"
  | "constrains"
  | "reads"
  | "writes"
  | "transitions"
  | "verifies"
  | "derived_from";

export type ArtifactStatus =
  | "draft"
  | "pending_confirmation"
  | "confirmed"
  | "superseded";

export interface Project {
  id: EntityId;
  name: string;
  description?: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Requirement {
  id: EntityId;
  projectId: EntityId;
  key: string;
  title: string;
  description: string;
  status: RequirementStatus;
  currentPrdVersionId?: EntityId;
  currentPrototypeVersionId?: EntityId;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface RequirementUnit {
  id: EntityId;
  requirementId: EntityId;
  key: string;
  type: RequirementUnitType;
  title: string;
  description: string;
  certainty: Certainty;
  priority?: string;
  sourceRef?: string;
  lifecycleStatus: "active" | "deprecated";
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface RequirementUnitRelation {
  id: EntityId;
  requirementId: EntityId;
  sourceUnitId: EntityId;
  targetUnitId: EntityId;
  type: RequirementUnitRelationType;
  createdAt: ISODateTime;
}

export interface VersionedArtifact {
  id: EntityId;
  versionNumber: number;
  changeSummary: string;
  status: ArtifactStatus;
  createdAt: ISODateTime;
  createdBy: "user" | "agent";
  restoreFromVersionId?: EntityId;
}

export interface PRDVersion extends VersionedArtifact {
  prdId: EntityId;
  contentFormat: "markdown";
  content: string;
  /** Structured source of truth used for traceability and Agent context. */
  structuredSnapshot: RequirementUnit[];
}

export interface PRD {
  id: EntityId;
  requirementId: EntityId;
  currentVersionId?: EntityId;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface AssetManifestEntry {
  relativePath: string;
  mediaType: string;
  sizeBytes: number;
  sha256: string;
}

export interface PrototypeVersion extends VersionedArtifact {
  prototypeId: EntityId;
  assetManifest: AssetManifestEntry[];
  entryPath: string;
  prdVersionId?: EntityId;
  designSystemVersionId?: EntityId;
  techConfigVersionId?: EntityId;
  validationSummary?: string;
}

export interface Prototype {
  id: EntityId;
  requirementId: EntityId;
  currentVersionId?: EntityId;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface DesignSystemVersion extends VersionedArtifact {
  designSystemId: EntityId;
  structuredContent: Record<string, unknown>;
  sourceRefs: string[];
}

export interface DesignSystem {
  id: EntityId;
  projectId: EntityId;
  currentVersionId?: EntityId;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface TechConfigVersion extends VersionedArtifact {
  techConfigId: EntityId;
  structuredContent: Record<string, unknown>;
}

export interface TechConfig {
  id: EntityId;
  projectId: EntityId;
  currentVersionId?: EntityId;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type ConversationRole = "user" | "assistant" | "system" | "agent";

export interface Conversation {
  id: EntityId;
  requirementId: EntityId;
  title: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface ConversationMessage {
  id: EntityId;
  conversationId: EntityId;
  role: ConversationRole;
  content: string;
  attachmentRefs: string[];
  createdAt: ISODateTime;
}

export type AgentRunStatus =
  | "queued"
  | "running"
  | "waiting_confirmation"
  | "succeeded"
  | "failed"
  | "cancelled";

export interface AgentRunBaseline {
  prdVersionId?: EntityId;
  prototypeVersionId?: EntityId;
  designSystemVersionId?: EntityId;
  techConfigVersionId?: EntityId;
}

export interface AgentRun {
  id: EntityId;
  requirementId: EntityId;
  conversationId?: EntityId;
  agentType: "product" | "designer" | "prototype";
  taskType: string;
  status: AgentRunStatus;
  inputBaseline: AgentRunBaseline;
  outputArtifactIds: EntityId[];
  modelProvider?: string;
  modelName?: string;
  error?: string;
  startedAt?: ISODateTime;
  finishedAt?: ISODateTime;
  createdAt: ISODateTime;
}

export interface ProjectBackupManifest {
  format: "ai-product-workbench-project";
  schemaVersion: typeof PROJECT_SCHEMA_VERSION;
  exportedAt: ISODateTime;
  projectId: EntityId;
  assetCount: number;
}
