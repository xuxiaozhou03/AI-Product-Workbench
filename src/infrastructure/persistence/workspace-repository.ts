import { invoke } from "@tauri-apps/api/core";
import type { PRD, PRDVersion, Project, Requirement } from "../../domain/model";
import { getDatabase } from "./sqlite";

interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

interface PRDRow { id: string; requirement_id: string; current_version_id: string | null; created_at: string; updated_at: string; }

interface RequirementRow {
  id: string;
  project_id: string;
  requirement_key: string;
  title: string;
  description: string;
  status: Requirement["status"];
  current_prd_version_id: string | null;
  current_prototype_version_id: string | null;
  created_at: string;
  updated_at: string;
}

function mapProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    ...(row.description ? { description: row.description } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRequirement(row: RequirementRow): Requirement {
  return {
    id: row.id,
    projectId: row.project_id,
    key: row.requirement_key,
    title: row.title,
    description: row.description,
    status: row.status,
    ...(row.current_prd_version_id ? { currentPrdVersionId: row.current_prd_version_id } : {}),
    ...(row.current_prototype_version_id ? { currentPrototypeVersionId: row.current_prototype_version_id } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** First concrete SQLite adapter slice: project, requirement and PRD version writes. */
export class SQLiteWorkspaceRepository {
  async getCurrentProject(): Promise<Project | null> {
    const database = await getDatabase();
    const rows = await database.select<ProjectRow[]>(
      "SELECT p.* FROM projects p JOIN app_metadata m ON m.key = $1 AND m.value = p.id LIMIT 1",
      ["current_project_id"],
    );
    return rows[0] ? mapProject(rows[0]) : null;
  }

  async createProject(project: Project): Promise<void> {
    await getDatabase();
    await invoke("save_current_project", { project });
  }

  async listRequirements(projectId: string): Promise<Requirement[]> {
    const database = await getDatabase();
    const rows = await database.select<RequirementRow[]>(
      "SELECT * FROM requirements WHERE project_id = $1 ORDER BY updated_at DESC",
      [projectId],
    );
    return rows.map(mapRequirement);
  }

  async createRequirement(requirement: Requirement): Promise<void> {
    const database = await getDatabase();
    await database.execute(
      `INSERT INTO requirements
        (id, project_id, requirement_key, title, description, status,
         current_prd_version_id, current_prototype_version_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        requirement.id,
        requirement.projectId,
        requirement.key,
        requirement.title,
        requirement.description,
        requirement.status,
        requirement.currentPrdVersionId ?? null,
        requirement.currentPrototypeVersionId ?? null,
        requirement.createdAt,
        requirement.updatedAt,
      ],
    );
  }

  async getRequirementByKey(projectId: string, key: string): Promise<Requirement | null> {
    const database = await getDatabase();
    const rows = await database.select<RequirementRow[]>(
      "SELECT * FROM requirements WHERE project_id = $1 AND requirement_key = $2 LIMIT 1",
      [projectId, key],
    );
    return rows[0] ? mapRequirement(rows[0]) : null;
  }

  async getRequirement(requirementId: string): Promise<Requirement | null> {
    const database = await getDatabase();
    const rows = await database.select<RequirementRow[]>(
      "SELECT * FROM requirements WHERE id = $1 LIMIT 1",
      [requirementId],
    );
    return rows[0] ? mapRequirement(rows[0]) : null;
  }

  async updateRequirement(requirement: Requirement): Promise<void> {
    const database = await getDatabase();
    await database.execute(
      `UPDATE requirements SET title = $1, description = $2, status = $3,
       current_prd_version_id = $4, current_prototype_version_id = $5, updated_at = $6
       WHERE id = $7`,
      [
        requirement.title,
        requirement.description,
        requirement.status,
        requirement.currentPrdVersionId ?? null,
        requirement.currentPrototypeVersionId ?? null,
        requirement.updatedAt,
        requirement.id,
      ],
    );
  }

  async getPRDByRequirement(requirementId: string): Promise<PRD | null> {
    const database = await getDatabase();
    const rows = await database.select<PRDRow[]>(
      "SELECT * FROM prds WHERE requirement_id = $1 LIMIT 1",
      [requirementId],
    );
    const row = rows[0];
    return row ? {
      id: row.id,
      requirementId: row.requirement_id,
      ...(row.current_version_id ? { currentVersionId: row.current_version_id } : {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    } : null;
  }

  async appendPRDVersion(
    requirementId: string,
    prdId: string,
    version: PRDVersion,
  ): Promise<number> {
    await getDatabase();
    return await invoke<number>("append_prd_version", {
      input: {
        requirementId,
        prdId,
        versionId: version.id,
        versionNumber: version.versionNumber,
        changeSummary: version.changeSummary,
        status: version.status,
        structuredJson: JSON.stringify(version.structuredContent),
        markdownContent: version.markdownContent,
        createdAt: version.createdAt,
        createdBy: version.createdBy,
        restoreFromVersionId: version.restoreFromVersionId ?? null,
      },
    });
  }

  async listPRDVersions(prdId: string): Promise<PRDVersion[]> {
    const database = await getDatabase();
    const rows = await database.select<Array<{
      id: string; prd_id: string; version_number: number; change_summary: string;
      status: PRDVersion["status"]; structured_json: string; markdown_content: string;
      created_at: string; created_by: PRDVersion["createdBy"]; restore_from_version_id: string | null;
    }>>(
      "SELECT * FROM prd_versions WHERE prd_id = $1 ORDER BY version_number DESC",
      [prdId],
    );
    return rows.map((row) => ({
      id: row.id,
      prdId: row.prd_id,
      versionNumber: row.version_number,
      changeSummary: row.change_summary,
      status: row.status,
      structuredContent: JSON.parse(row.structured_json),
      markdownContent: row.markdown_content,
      createdAt: row.created_at,
      createdBy: row.created_by,
      ...(row.restore_from_version_id ? { restoreFromVersionId: row.restore_from_version_id } : {}),
    }));
  }

  async getPRDVersion(versionId: string): Promise<PRDVersion | null> {
    const database = await getDatabase();
    const rows = await database.select<Array<{
      id: string; prd_id: string; version_number: number; change_summary: string;
      status: PRDVersion["status"]; structured_json: string; markdown_content: string;
      created_at: string; created_by: PRDVersion["createdBy"]; restore_from_version_id: string | null;
    }>>(
      "SELECT * FROM prd_versions WHERE id = $1 LIMIT 1",
      [versionId],
    );
    const row = rows[0];
    return row ? {
      id: row.id,
      prdId: row.prd_id,
      versionNumber: row.version_number,
      changeSummary: row.change_summary,
      status: row.status,
      structuredContent: JSON.parse(row.structured_json),
      markdownContent: row.markdown_content,
      createdAt: row.created_at,
      createdBy: row.created_by,
      ...(row.restore_from_version_id ? { restoreFromVersionId: row.restore_from_version_id } : {}),
    } : null;
  }
}

export const sqliteWorkspaceRepository = new SQLiteWorkspaceRepository();
