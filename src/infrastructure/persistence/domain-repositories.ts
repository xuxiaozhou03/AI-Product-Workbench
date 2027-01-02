import type {
  AgentRun, Conversation, ConversationMessage, RequirementUnit,
  RequirementUnitRelation, Prototype, PrototypeVersion, DesignSystem, DesignSystemVersion,
  TechConfig, TechConfigVersion,
} from "../../domain/model";
import type {
  AgentRunRepository, ConversationRepository, RequirementUnitRepository,
  PrototypeRepository, DesignSystemRepository, TechConfigRepository,
} from "../../domain/repositories";
import { invoke } from "@tauri-apps/api/core";
import { getDatabase } from "./sqlite";

type UnitRow = {
  id: string; requirement_id: string; unit_key: string; unit_type: RequirementUnit["type"];
  title: string; description: string; certainty: RequirementUnit["certainty"];
  priority: string | null; source_ref: string | null;
  acceptance_criteria_json: string; prototype_mapping_json: string;
  lifecycle_status: RequirementUnit["lifecycleStatus"]; created_at: string; updated_at: string;
};
type RelationRow = {
  id: string; requirement_id: string; source_unit_id: string; target_unit_id: string;
  relation_type: RequirementUnitRelation["type"]; created_at: string;
};
type ConversationRow = { id: string; requirement_id: string; title: string; created_at: string; updated_at: string };
type MessageRow = {
  id: string; conversation_id: string; role: ConversationMessage["role"]; content: string;
  attachment_refs_json: string; created_at: string;
};
type AgentRunRow = {
  id: string; requirement_id: string; conversation_id: string | null;
  agent_type: AgentRun["agentType"]; task_type: string; status: AgentRun["status"];
  input_prompt: string; output_text: string | null; input_baseline_json: string; output_artifact_ids_json: string; model_provider: string | null;
  model_name: string | null; error: string | null; started_at: string | null;
  finished_at: string | null; created_at: string;
};

const mapUnit = (r: UnitRow): RequirementUnit => ({
  id:r.id, requirementId:r.requirement_id, key:r.unit_key, type:r.unit_type,
  title:r.title, description:r.description, certainty:r.certainty,
  acceptanceCriteria:JSON.parse(r.acceptance_criteria_json || "[]") as string[],
  prototypeMapping:JSON.parse(r.prototype_mapping_json || "[]") as string[],
  ...(r.priority ? {priority:r.priority}:{}), ...(r.source_ref ? {sourceRef:r.source_ref}:{}),
  lifecycleStatus:r.lifecycle_status, createdAt:r.created_at, updatedAt:r.updated_at,
});
const mapRelation = (r: RelationRow): RequirementUnitRelation => ({
  id:r.id, requirementId:r.requirement_id, sourceUnitId:r.source_unit_id,
  targetUnitId:r.target_unit_id, type:r.relation_type, createdAt:r.created_at,
});
const mapConversation = (r: ConversationRow): Conversation => ({
  id:r.id, requirementId:r.requirement_id, title:r.title, createdAt:r.created_at, updatedAt:r.updated_at,
});
const mapMessage = (r: MessageRow): ConversationMessage => ({
  id:r.id, conversationId:r.conversation_id, role:r.role, content:r.content,
  attachmentRefs:JSON.parse(r.attachment_refs_json) as string[], createdAt:r.created_at,
});
const mapAgentRun = (r: AgentRunRow): AgentRun => ({
  id:r.id, requirementId:r.requirement_id, ...(r.conversation_id ? {conversationId:r.conversation_id}:{}),
  agentType:r.agent_type, taskType:r.task_type, status:r.status, inputPrompt:r.input_prompt, ...(r.output_text ? {outputText:r.output_text}:{}),
  inputBaseline:JSON.parse(r.input_baseline_json) as AgentRun["inputBaseline"],
  outputArtifactIds:JSON.parse(r.output_artifact_ids_json) as string[],
  ...(r.model_provider ? {modelProvider:r.model_provider}:{}), ...(r.model_name ? {modelName:r.model_name}:{}),
  ...(r.error ? {error:r.error}:{}), ...(r.started_at ? {startedAt:r.started_at}:{}),
  ...(r.finished_at ? {finishedAt:r.finished_at}:{}), createdAt:r.created_at,
});

/** SQLite adapters for requirement traceability and durable agent history. */
export class SQLiteRequirementUnitRepository implements RequirementUnitRepository {
  async listByRequirement(requirementId:string):Promise<RequirementUnit[]> {
    const db=await getDatabase();
    const rows=await db.select<UnitRow[]>("SELECT * FROM requirement_units WHERE requirement_id=$1 ORDER BY created_at,id",[requirementId]);
    return rows.map(mapUnit);
  }
  async saveMany(requirementId:string, units:RequirementUnit[]):Promise<void> {
    const db=await getDatabase();
    // Upsert by stable ID: omitted units are retained so history/relations are not silently destroyed.
    for (const u of units) {
      if (u.requirementId!==requirementId) throw new Error("需求单元归属与保存目标不一致");
      await db.execute(`INSERT INTO requirement_units
        (id,requirement_id,unit_key,unit_type,title,description,certainty,priority,source_ref,acceptance_criteria_json,prototype_mapping_json,lifecycle_status,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        ON CONFLICT(id) DO UPDATE SET unit_key=excluded.unit_key,unit_type=excluded.unit_type,
        title=excluded.title,description=excluded.description,certainty=excluded.certainty,
        priority=excluded.priority,source_ref=excluded.source_ref,
        acceptance_criteria_json=excluded.acceptance_criteria_json,
        prototype_mapping_json=excluded.prototype_mapping_json,
        lifecycle_status=excluded.lifecycle_status,updated_at=excluded.updated_at`,
        [u.id,u.requirementId,u.key,u.type,u.title,u.description,u.certainty,u.priority??null,u.sourceRef??null,JSON.stringify(u.acceptanceCriteria ?? []),JSON.stringify(u.prototypeMapping ?? []),u.lifecycleStatus,u.createdAt,u.updatedAt]);
    }
  }
  async listRelations(requirementId:string):Promise<RequirementUnitRelation[]> {
    const db=await getDatabase();
    const rows=await db.select<RelationRow[]>("SELECT * FROM requirement_unit_relations WHERE requirement_id=$1 ORDER BY created_at,id",[requirementId]);
    return rows.map(mapRelation);
  }
  async saveRelations(requirementId:string, relations:RequirementUnitRelation[]):Promise<void> {
    const db=await getDatabase();
    for (const r of relations) {
      if (r.requirementId!==requirementId) throw new Error("需求单元关系归属与保存目标不一致");
      await db.execute(`INSERT INTO requirement_unit_relations
        (id,requirement_id,source_unit_id,target_unit_id,relation_type,created_at)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING`,
        [r.id,r.requirementId,r.sourceUnitId,r.targetUnitId,r.type,r.createdAt]);
    }
  }
}

export class SQLiteConversationRepository implements ConversationRepository {
  async listByRequirement(requirementId:string):Promise<Conversation[]> {
    const db=await getDatabase();
    const rows=await db.select<ConversationRow[]>("SELECT * FROM conversations WHERE requirement_id=$1 ORDER BY updated_at DESC",[requirementId]);
    return rows.map(mapConversation);
  }
  async create(c:Conversation):Promise<void> {
    const db=await getDatabase();
    await db.execute("INSERT INTO conversations(id,requirement_id,title,created_at,updated_at) VALUES($1,$2,$3,$4,$5)",
      [c.id,c.requirementId,c.title,c.createdAt,c.updatedAt]);
  }
  async listMessages(conversationId:string):Promise<ConversationMessage[]> {
    const db=await getDatabase();
    const rows=await db.select<MessageRow[]>("SELECT * FROM conversation_messages WHERE conversation_id=$1 ORDER BY created_at,id",[conversationId]);
    return rows.map(mapMessage);
  }
  async appendMessage(m:ConversationMessage):Promise<void> {
    const db=await getDatabase();
    await db.execute(`INSERT INTO conversation_messages(id,conversation_id,role,content,attachment_refs_json,created_at)
      VALUES($1,$2,$3,$4,$5,$6)`,
      [m.id,m.conversationId,m.role,m.content,JSON.stringify(m.attachmentRefs),m.createdAt]);
    await db.execute("UPDATE conversations SET updated_at=$1 WHERE id=$2",[m.createdAt,m.conversationId]);
  }
}

export class SQLiteAgentRunRepository implements AgentRunRepository {
  async listByRequirement(requirementId:string):Promise<AgentRun[]> {
    const db=await getDatabase();
    const rows=await db.select<AgentRunRow[]>("SELECT * FROM agent_runs WHERE requirement_id=$1 ORDER BY created_at DESC",[requirementId]);
    return rows.map(mapAgentRun);
  }
  async getById(runId:string):Promise<AgentRun|null> {
    const db=await getDatabase();
    const rows=await db.select<AgentRunRow[]>("SELECT * FROM agent_runs WHERE id=$1 LIMIT 1",[runId]);
    return rows[0]?mapAgentRun(rows[0]):null;
  }
  async create(r:AgentRun):Promise<void> {
    const db=await getDatabase();
    await db.execute(`INSERT INTO agent_runs
      (id,requirement_id,conversation_id,agent_type,task_type,status,input_prompt,output_text,input_baseline_json,
       output_artifact_ids_json,model_provider,model_name,error,started_at,finished_at,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [r.id,r.requirementId,r.conversationId??null,r.agentType,r.taskType,r.status,r.inputPrompt,r.outputText??null,
       JSON.stringify(r.inputBaseline),JSON.stringify(r.outputArtifactIds),r.modelProvider??null,
       r.modelName??null,r.error??null,r.startedAt??null,r.finishedAt??null,r.createdAt]);
  }
  async update(r:AgentRun):Promise<void> {
    const db=await getDatabase();
    await db.execute(`UPDATE agent_runs SET conversation_id=$1,status=$2,input_prompt=$3,output_text=$4,input_baseline_json=$5,
      output_artifact_ids_json=$6,model_provider=$7,model_name=$8,error=$9,started_at=$10,finished_at=$11
      WHERE id=$12`,
      [r.conversationId??null,r.status,r.inputPrompt,r.outputText??null,JSON.stringify(r.inputBaseline),JSON.stringify(r.outputArtifactIds),
       r.modelProvider??null,r.modelName??null,r.error??null,r.startedAt??null,r.finishedAt??null,r.id]);
  }
  async updateIfStatus(r:AgentRun,expectedStatus:AgentRun["status"]):Promise<boolean> {
    const db=await getDatabase();
    const result=await db.execute(`UPDATE agent_runs SET conversation_id=$1,status=$2,input_prompt=$3,output_text=$4,input_baseline_json=$5,
      output_artifact_ids_json=$6,model_provider=$7,model_name=$8,error=$9,started_at=$10,finished_at=$11
      WHERE id=$12 AND status=$13`,
      [r.conversationId??null,r.status,r.inputPrompt,r.outputText??null,JSON.stringify(r.inputBaseline),JSON.stringify(r.outputArtifactIds),
       r.modelProvider??null,r.modelName??null,r.error??null,r.startedAt??null,r.finishedAt??null,r.id,expectedStatus]);
    return result.rowsAffected===1;
  }
}

export const sqliteRequirementUnitRepository = new SQLiteRequirementUnitRepository();
export const sqliteConversationRepository = new SQLiteConversationRepository();
export const sqliteAgentRunRepository = new SQLiteAgentRunRepository();


type VersionBaseRow = {
  id:string; version_number:number; change_summary:string; status:"draft"|"pending_confirmation"|"confirmed"|"superseded";
  created_at:string; created_by:"user"|"agent"; restore_from_version_id:string|null;
};
const mapVersionBase = (r:VersionBaseRow) => ({
  id:r.id, versionNumber:r.version_number, changeSummary:r.change_summary,
  status:r.status, createdAt:r.created_at, createdBy:r.created_by,
  ...(r.restore_from_version_id?{restoreFromVersionId:r.restore_from_version_id}:{}),
});
type ParentRow = {id:string; requirement_id?:string; project_id?:string; current_version_id:string|null; created_at:string; updated_at:string};

export class SQLitePrototypeRepository implements PrototypeRepository {
  async ensureForRequirement(requirementId:string, prototypeId:string, now:string):Promise<Prototype> {
    const db=await getDatabase();
    await db.execute("INSERT INTO prototypes(id,requirement_id,current_version_id,created_at,updated_at) VALUES($1,$2,NULL,$3,$3) ON CONFLICT(requirement_id) DO NOTHING",[prototypeId,requirementId,now]);
    const parent=await this.getByRequirement(requirementId);
    if(!parent) throw new Error("无法初始化需求原型记录");
    return parent;
  }
  async getByRequirement(requirementId:string):Promise<Prototype|null> {
    const db=await getDatabase();
    const rows=await db.select<ParentRow[]>("SELECT * FROM prototypes WHERE requirement_id=$1 LIMIT 1",[requirementId]);
    const r=rows[0]; return r?{id:r.id,requirementId:r.requirement_id!,...(r.current_version_id?{currentVersionId:r.current_version_id}:{}),createdAt:r.created_at,updatedAt:r.updated_at}:null;
  }
  async listVersions(id:string):Promise<PrototypeVersion[]> {
    const db=await getDatabase();
    const rows=await db.select<Array<VersionBaseRow & {prototype_id:string;asset_manifest_json:string;entry_path:string;prd_version_id:string|null;design_system_version_id:string|null;tech_config_version_id:string|null;validation_summary:string|null}>>("SELECT * FROM prototype_versions WHERE prototype_id=$1 ORDER BY version_number DESC",[id]);
    return rows.map(r=>({...mapVersionBase(r),prototypeId:r.prototype_id,assetManifest:JSON.parse(r.asset_manifest_json) as PrototypeVersion["assetManifest"],entryPath:r.entry_path,...(r.prd_version_id?{prdVersionId:r.prd_version_id}:{}),...(r.design_system_version_id?{designSystemVersionId:r.design_system_version_id}:{}),...(r.tech_config_version_id?{techConfigVersionId:r.tech_config_version_id}:{}),...(r.validation_summary?{validationSummary:r.validation_summary}:{})}));
  }
  async getVersion(id:string):Promise<PrototypeVersion|null> {
    const db=await getDatabase();
    const rows=await db.select<Array<VersionBaseRow & {prototype_id:string;asset_manifest_json:string;entry_path:string;prd_version_id:string|null;design_system_version_id:string|null;tech_config_version_id:string|null;validation_summary:string|null}>>("SELECT * FROM prototype_versions WHERE id=$1 LIMIT 1",[id]);
    const r=rows[0]; return r?{...mapVersionBase(r),prototypeId:r.prototype_id,assetManifest:JSON.parse(r.asset_manifest_json) as PrototypeVersion["assetManifest"],entryPath:r.entry_path,...(r.prd_version_id?{prdVersionId:r.prd_version_id}:{}),...(r.design_system_version_id?{designSystemVersionId:r.design_system_version_id}:{}),...(r.tech_config_version_id?{techConfigVersionId:r.tech_config_version_id}:{}),...(r.validation_summary?{validationSummary:r.validation_summary}:{})}:null;
  }
  async appendVersion(id:string,v:PrototypeVersion):Promise<number> {
    if(v.prototypeId!==id) throw new Error("原型版本归属与保存目标不一致");
    await getDatabase();
    return await invoke<number>("append_artifact_version",{input:{kind:"prototype",parentId:id,version:v}});
  }
}

export class SQLiteDesignSystemRepository implements DesignSystemRepository {
  async ensureForProject(projectId:string, designSystemId:string, now:string):Promise<DesignSystem> {
    const db=await getDatabase();
    await db.execute("INSERT INTO design_systems(id,project_id,current_version_id,created_at,updated_at) VALUES($1,$2,NULL,$3,$3) ON CONFLICT(project_id) DO NOTHING",[designSystemId,projectId,now]);
    const parent=await this.getByProject(projectId);
    if(!parent) throw new Error("无法初始化项目设计规范记录");
    return parent;
  }
  async getByProject(projectId:string):Promise<DesignSystem|null> {
    const db=await getDatabase(); const rows=await db.select<ParentRow[]>("SELECT * FROM design_systems WHERE project_id=$1 LIMIT 1",[projectId]);
    const r=rows[0]; return r?{id:r.id,projectId,...(r.current_version_id?{currentVersionId:r.current_version_id}:{}),createdAt:r.created_at,updatedAt:r.updated_at}:null;
  }
  async listVersions(id:string):Promise<DesignSystemVersion[]> {
    const db=await getDatabase(); const rows=await db.select<Array<VersionBaseRow & {design_system_id:string;structured_content_json:string;source_refs_json:string}>>("SELECT * FROM design_system_versions WHERE design_system_id=$1 ORDER BY version_number DESC",[id]);
    return rows.map(r=>({...mapVersionBase(r),designSystemId:r.design_system_id,structuredContent:JSON.parse(r.structured_content_json) as Record<string,unknown>,sourceRefs:JSON.parse(r.source_refs_json) as string[]}));
  }
  async appendVersion(id:string,v:DesignSystemVersion):Promise<number> {
    if(v.designSystemId!==id) throw new Error("设计规范版本归属与保存目标不一致");
    await getDatabase();
    return await invoke<number>("append_artifact_version",{input:{kind:"designSystem",parentId:id,version:v}});
  }
}

export class SQLiteTechConfigRepository implements TechConfigRepository {
  async ensureForProject(projectId:string, techConfigId:string, now:string):Promise<TechConfig> {
    const db=await getDatabase();
    await db.execute("INSERT INTO tech_configs(id,project_id,current_version_id,created_at,updated_at) VALUES($1,$2,NULL,$3,$3) ON CONFLICT(project_id) DO NOTHING",[techConfigId,projectId,now]);
    const parent=await this.getByProject(projectId);
    if(!parent) throw new Error("无法初始化项目技术配置记录");
    return parent;
  }
  async getByProject(projectId:string):Promise<TechConfig|null> {
    const db=await getDatabase(); const rows=await db.select<ParentRow[]>("SELECT * FROM tech_configs WHERE project_id=$1 LIMIT 1",[projectId]);
    const r=rows[0]; return r?{id:r.id,projectId,...(r.current_version_id?{currentVersionId:r.current_version_id}:{}),createdAt:r.created_at,updatedAt:r.updated_at}:null;
  }
  async listVersions(id:string):Promise<TechConfigVersion[]> {
    const db=await getDatabase(); const rows=await db.select<Array<VersionBaseRow & {tech_config_id:string;structured_content_json:string}>>("SELECT * FROM tech_config_versions WHERE tech_config_id=$1 ORDER BY version_number DESC",[id]);
    return rows.map(r=>({...mapVersionBase(r),techConfigId:r.tech_config_id,structuredContent:JSON.parse(r.structured_content_json) as Record<string,unknown>}));
  }
  async appendVersion(id:string,v:TechConfigVersion):Promise<number> {
    if(v.techConfigId!==id) throw new Error("技术配置版本归属与保存目标不一致");
    await getDatabase();
    return await invoke<number>("append_artifact_version",{input:{kind:"techConfig",parentId:id,version:v}});
  }
}

export const sqlitePrototypeRepository = new SQLitePrototypeRepository();
export const sqliteDesignSystemRepository = new SQLiteDesignSystemRepository();
export const sqliteTechConfigRepository = new SQLiteTechConfigRepository();
