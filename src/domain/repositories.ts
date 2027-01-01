import type {
  AgentRun,
  Conversation,
  ConversationMessage,
  DesignSystem,
  DesignSystemVersion,
  PRD,
  PRDVersion,
  Project,
  Prototype,
  PrototypeVersion,
  Requirement,
  RequirementUnit,
  RequirementUnitRelation,
  TechConfig,
  TechConfigVersion,
} from "./model";

/**
 * Repository contracts are persistence-agnostic.
 * Implementations must preserve the invariants documented in
 * docs/data-model-and-persistence.md.
 */

export interface ProjectRepository {
  getCurrent(): Promise<Project | null>;
  save(project: Project): Promise<void>;
}

export interface RequirementRepository {
  listByProject(projectId: string): Promise<Requirement[]>;
  getById(requirementId: string): Promise<Requirement | null>;
  create(requirement: Requirement): Promise<void>;
  update(requirement: Requirement): Promise<void>;
}

export interface RequirementUnitRepository {
  listByRequirement(requirementId: string): Promise<RequirementUnit[]>;
  saveMany(requirementId: string, units: RequirementUnit[]): Promise<void>;
  listRelations(requirementId: string): Promise<RequirementUnitRelation[]>;
  saveRelations(
    requirementId: string,
    relations: RequirementUnitRelation[],
  ): Promise<void>;
}

export interface PRDRepository {
  getByRequirement(requirementId: string): Promise<PRD | null>;
  listVersions(prdId: string): Promise<PRDVersion[]>;
  getVersion(versionId: string): Promise<PRDVersion | null>;

  /**
   * Creates an immutable version and updates the PRD current-version pointer
   * in one transaction. Must reject duplicate version numbers.
   */
  appendVersion(prdId: string, version: PRDVersion): Promise<number>;
}

export interface PrototypeRepository {
  ensureForRequirement(requirementId: string, prototypeId: string, now: string): Promise<Prototype>;
  getByRequirement(requirementId: string): Promise<Prototype | null>;
  listVersions(prototypeId: string): Promise<PrototypeVersion[]>;
  getVersion(versionId: string): Promise<PrototypeVersion | null>;

  /**
   * Commits the asset manifest, immutable version and current-version pointer
   * atomically. The asset adapter must have verified the files beforehand.
   */
  appendVersion(
    prototypeId: string,
    version: PrototypeVersion,
  ): Promise<number>;
}

export interface DesignSystemRepository {
  ensureForProject(projectId: string, designSystemId: string, now: string): Promise<DesignSystem>;
  getByProject(projectId: string): Promise<DesignSystem | null>;
  listVersions(designSystemId: string): Promise<DesignSystemVersion[]>;
  appendVersion(
    designSystemId: string,
    version: DesignSystemVersion,
  ): Promise<number>;
}

export interface TechConfigRepository {
  ensureForProject(projectId: string, techConfigId: string, now: string): Promise<TechConfig>;
  getByProject(projectId: string): Promise<TechConfig | null>;
  listVersions(techConfigId: string): Promise<TechConfigVersion[]>;
  appendVersion(
    techConfigId: string,
    version: TechConfigVersion,
  ): Promise<number>;
}

export interface ConversationRepository {
  listByRequirement(requirementId: string): Promise<Conversation[]>;
  create(conversation: Conversation): Promise<void>;
  listMessages(conversationId: string): Promise<ConversationMessage[]>;
  appendMessage(message: ConversationMessage): Promise<void>;
}

export interface AgentRunRepository {
  listByRequirement(requirementId: string): Promise<AgentRun[]>;
  getById(runId: string): Promise<AgentRun | null>;
  create(run: AgentRun): Promise<void>;
  update(run: AgentRun): Promise<void>;
  /** Atomically update only when the persisted status still matches the caller snapshot. */
  updateIfStatus(run: AgentRun, expectedStatus: AgentRun["status"]): Promise<boolean>;
}

/** File assets live outside the relational metadata store. */
export interface AssetRepository {
  put(
    requirementId: string,
    versionId: string,
    relativePath: string,
    contents: Uint8Array,
  ): Promise<{ relativePath: string; sizeBytes: number; sha256: string }>;
  read(relativePath: string): Promise<Uint8Array>;
  removeTemporaryAssets(): Promise<void>;
}

export interface WorkspaceRepositories {
  projects: ProjectRepository;
  requirements: RequirementRepository;
  requirementUnits: RequirementUnitRepository;
  prds: PRDRepository;
  prototypes: PrototypeRepository;
  designSystems: DesignSystemRepository;
  techConfigs: TechConfigRepository;
  conversations: ConversationRepository;
  agentRuns: AgentRunRepository;
  assets: AssetRepository;
}
