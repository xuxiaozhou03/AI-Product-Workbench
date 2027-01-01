import type Database from "@tauri-apps/plugin-sql";
import type { PRDVersion, Project, Requirement } from "../../domain/model";
import { executeInTransaction, getDatabase } from "./sqlite";

interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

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
    await executeInTransaction(async (database) => {
      await database.execute(
        "INSERT INTO projects (id, name, description, created_at, updated_at) VALUES ($1, $2, $3, $4, $5)",
        [project.id, project.name, project.description ?? null, project.createdAt, project.updatedAt],
      );
      await database.execute(
        "INSERT INTO app_metadata (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        ["current_project_id", project.id],
      );
    });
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

  async appendPRDVersion(
    requirementId: string,
    prdId: string,
    version: PRDVersion,
  ): Promise<void> {
    await executeInTransaction(async (database) => {
      const now = version.createdAt;
      await database.execute(
        `INSERT INTO prds (id, requirement_id, current_version_id, created_at, updated_at)
         VALUES ($1, $2, NULL, $3, $3)
         ON CONFLICT(requirement_id) DO NOTHING`,
        [prdId, requirementId, now],
      );
      await database.execute(
        `INSERT INTO prd_versions
          (id, prd_id, version_number, change_summary, status, structured_json,
           markdown_content, created_at, created_by, restore_from_version_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          version.id,
          prdId,
          version.versionNumber,
          version.changeSummary,
          version.status,
          JSON.stringify(version.structuredContent),
          version.markdownContent,
          version.createdAt,
          version.createdBy,
          version.restoreFromVersionId ?? null,
        ],
      );
      await database.execute(
        "UPDATE prds SET current_version_id = $1, updated_at = $2 WHERE id = $3",
        [version.id, now, prdId],
      );
      await database.execute(
        "UPDATE requirements SET current_prd_version_id = $1, updated_at = $2 WHERE id = $3",
        [version.id, now, requirementId],
      );
    });
  }
}

export const sqliteWorkspaceRepository = new SQLiteWorkspaceRepository();
