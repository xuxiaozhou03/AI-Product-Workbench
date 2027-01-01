import type {
  AgentRun, Conversation, ConversationMessage, RequirementUnit,
  RequirementUnitRelation,
} from "../../domain/model";
import type {
  AgentRunRepository, ConversationRepository, RequirementUnitRepository,
} from "../../domain/repositories";
import { getDatabase } from "./sqlite";

type UnitRow = {
  id: string; requirement_id: string; unit_key: string; unit_type: RequirementUnit["type"];
  title: string; description: string; certainty: RequirementUnit["certainty"];
  priority: string | null; source_ref: string | null;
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
  input_baseline_json: string; output_artifact_ids_json: string; model_provider: string | null;
  model_name: string | null; error: string | null; started_at: string | null;
  finished_at: string | null; created_at: string;
};

const mapUnit = (r: UnitRow): RequirementUnit => ({
  id:r.id, requirementId:r.requirement_id, key:r.unit_key, type:r.unit_type,
  title:r.title, description:r.description, certainty:r.certainty,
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
  agentType:r.agent_type, taskType:r.task_type, status:r.status,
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
        (id,requirement_id,unit_key,unit_type,title,description,certainty,priority,source_ref,lifecycle_status,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT(id) DO UPDATE SET unit_key=excluded.unit_key,unit_type=excluded.unit_type,
        title=excluded.title,description=excluded.description,certainty=excluded.certainty,
        priority=excluded.priority,source_ref=excluded.source_ref,lifecycle_status=excluded.lifecycle_status,
        updated_at=excluded.updated_at`,
        [u.id,u.requirementId,u.key,u.type,u.title,u.description,u.certainty,u.priority??null,u.sourceRef??null,u.lifecycleStatus,u.createdAt,u.updatedAt]);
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
      (id,requirement_id,conversation_id,agent_type,task_type,status,input_baseline_json,
       output_artifact_ids_json,model_provider,model_name,error,started_at,finished_at,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [r.id,r.requirementId,r.conversationId??null,r.agentType,r.taskType,r.status,
       JSON.stringify(r.inputBaseline),JSON.stringify(r.outputArtifactIds),r.modelProvider??null,
       r.modelName??null,r.error??null,r.startedAt??null,r.finishedAt??null,r.createdAt]);
  }
  async update(r:AgentRun):Promise<void> {
    const db=await getDatabase();
    await db.execute(`UPDATE agent_runs SET conversation_id=$1,status=$2,input_baseline_json=$3,
      output_artifact_ids_json=$4,model_provider=$5,model_name=$6,error=$7,started_at=$8,finished_at=$9
      WHERE id=$10`,
      [r.conversationId??null,r.status,JSON.stringify(r.inputBaseline),JSON.stringify(r.outputArtifactIds),
       r.modelProvider??null,r.modelName??null,r.error??null,r.startedAt??null,r.finishedAt??null,r.id]);
  }
}

export const sqliteRequirementUnitRepository = new SQLiteRequirementUnitRepository();
export const sqliteConversationRepository = new SQLiteConversationRepository();
export const sqliteAgentRunRepository = new SQLiteAgentRunRepository();
