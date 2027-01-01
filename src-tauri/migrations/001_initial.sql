PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS requirements (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  requirement_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('draft','in_progress','pending_confirmation','completed','archived')),
  current_prd_version_id TEXT,
  current_prototype_version_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(project_id, requirement_key)
);
CREATE INDEX IF NOT EXISTS idx_requirements_project_updated ON requirements(project_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS requirement_units (
  id TEXT PRIMARY KEY,
  requirement_id TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
  unit_key TEXT NOT NULL,
  unit_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  certainty TEXT NOT NULL CHECK (certainty IN ('confirmed','pending','blocked')),
  priority TEXT,
  source_ref TEXT,
  lifecycle_status TEXT NOT NULL CHECK (lifecycle_status IN ('active','deprecated')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(requirement_id, unit_key)
);
CREATE INDEX IF NOT EXISTS idx_requirement_units_requirement ON requirement_units(requirement_id);

CREATE TABLE IF NOT EXISTS requirement_unit_relations (
  id TEXT PRIMARY KEY,
  requirement_id TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
  source_unit_id TEXT NOT NULL REFERENCES requirement_units(id) ON DELETE CASCADE,
  target_unit_id TEXT NOT NULL REFERENCES requirement_units(id) ON DELETE CASCADE,
  relation_type TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK (source_unit_id <> target_unit_id)
);
CREATE INDEX IF NOT EXISTS idx_unit_relations_requirement ON requirement_unit_relations(requirement_id);

CREATE TABLE IF NOT EXISTS prds (
  id TEXT PRIMARY KEY,
  requirement_id TEXT NOT NULL UNIQUE REFERENCES requirements(id) ON DELETE CASCADE,
  current_version_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS prd_versions (
  id TEXT PRIMARY KEY,
  prd_id TEXT NOT NULL REFERENCES prds(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  change_summary TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','pending_confirmation','confirmed','superseded')),
  structured_json TEXT NOT NULL CHECK (json_valid(structured_json)),
  markdown_content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL CHECK (created_by IN ('user','agent')),
  restore_from_version_id TEXT REFERENCES prd_versions(id),
  UNIQUE(prd_id, version_number)
);
CREATE INDEX IF NOT EXISTS idx_prd_versions_prd ON prd_versions(prd_id, version_number DESC);

CREATE TABLE IF NOT EXISTS prototypes (
  id TEXT PRIMARY KEY,
  requirement_id TEXT NOT NULL UNIQUE REFERENCES requirements(id) ON DELETE CASCADE,
  current_version_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS prototype_versions (
  id TEXT PRIMARY KEY,
  prototype_id TEXT NOT NULL REFERENCES prototypes(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  change_summary TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','pending_confirmation','confirmed','superseded')),
  asset_manifest_json TEXT NOT NULL CHECK (json_valid(asset_manifest_json)),
  entry_path TEXT NOT NULL,
  prd_version_id TEXT REFERENCES prd_versions(id),
  design_system_version_id TEXT,
  tech_config_version_id TEXT,
  validation_summary TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL CHECK (created_by IN ('user','agent')),
  restore_from_version_id TEXT REFERENCES prototype_versions(id),
  UNIQUE(prototype_id, version_number)
);

CREATE TABLE IF NOT EXISTS design_systems (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  current_version_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS design_system_versions (
  id TEXT PRIMARY KEY,
  design_system_id TEXT NOT NULL REFERENCES design_systems(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  change_summary TEXT NOT NULL,
  status TEXT NOT NULL,
  structured_content_json TEXT NOT NULL CHECK (json_valid(structured_content_json)),
  source_refs_json TEXT NOT NULL CHECK (json_valid(source_refs_json)),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL CHECK (created_by IN ('user','agent')),
  restore_from_version_id TEXT REFERENCES design_system_versions(id),
  UNIQUE(design_system_id, version_number)
);

CREATE TABLE IF NOT EXISTS tech_configs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  current_version_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tech_config_versions (
  id TEXT PRIMARY KEY,
  tech_config_id TEXT NOT NULL REFERENCES tech_configs(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  change_summary TEXT NOT NULL,
  status TEXT NOT NULL,
  structured_content_json TEXT NOT NULL CHECK (json_valid(structured_content_json)),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL CHECK (created_by IN ('user','agent')),
  restore_from_version_id TEXT REFERENCES tech_config_versions(id),
  UNIQUE(tech_config_id, version_number)
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  requirement_id TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS conversation_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant','system','agent')),
  content TEXT NOT NULL,
  attachment_refs_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(attachment_refs_json)),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON conversation_messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY,
  requirement_id TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
  conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
  agent_type TEXT NOT NULL CHECK (agent_type IN ('product','designer','prototype')),
  task_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','running','waiting_confirmation','succeeded','failed','cancelled')),
  input_baseline_json TEXT NOT NULL CHECK (json_valid(input_baseline_json)),
  output_artifact_ids_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(output_artifact_ids_json)),
  model_provider TEXT,
  model_name TEXT,
  error TEXT,
  started_at TEXT,
  finished_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_runs_requirement_created ON agent_runs(requirement_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT OR IGNORE INTO app_metadata(key, value) VALUES ('schema_version', '1');
