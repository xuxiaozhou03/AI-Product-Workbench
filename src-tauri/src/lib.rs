use rusqlite::{params, Connection, Transaction, TransactionBehavior};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};
use tauri::{AppHandle, Manager};
use tauri_plugin_sql::{Migration, MigrationKind};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavePrdVersionInput {
    requirement_id: String,
    prd_id: String,
    version_id: String,
    version_number: i64,
    change_summary: String,
    status: String,
    structured_json: String,
    markdown_content: String,
    created_at: String,
    created_by: String,
    restore_from_version_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectInput {
    id: String,
    name: String,
    description: Option<String>,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AssetWriteInput {
    requirement_id: String,
    version_id: String,
    relative_path: String,
    contents: Vec<u8>,
}

fn database_path(app: &AppHandle) -> Result<PathBuf, String> {
    let data_dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&data_dir).map_err(|error| error.to_string())?;
    Ok(data_dir.join("workbench.db"))
}

#[tauri::command]
fn save_current_project(app: AppHandle, project: ProjectInput) -> Result<(), String> {
    let mut connection = Connection::open(database_path(&app)?).map_err(|error| error.to_string())?;
    connection.pragma_update(None, "foreign_keys", "ON").map_err(|error| error.to_string())?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(|error| error.to_string())?;
    transaction.execute(
        "INSERT INTO projects (id, name, description, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![project.id, project.name, project.description, project.created_at, project.updated_at],
    ).map_err(|error| error.to_string())?;
    transaction.execute(
        "INSERT INTO app_metadata (key, value) VALUES ('current_project_id', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![project.id],
    ).map_err(|error| error.to_string())?;
    transaction.commit().map_err(|error| error.to_string())
}

#[tauri::command]
fn append_prd_version(app: AppHandle, input: SavePrdVersionInput) -> Result<i64, String> {
    let mut connection = Connection::open(database_path(&app)?).map_err(|error| error.to_string())?;
    connection.pragma_update(None, "foreign_keys", "ON").map_err(|error| error.to_string())?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(|error| error.to_string())?;
    transaction.execute(
        "INSERT INTO prds (id, requirement_id, current_version_id, created_at, updated_at)
         VALUES (?1, ?2, NULL, ?3, ?3)
         ON CONFLICT(requirement_id) DO NOTHING",
        params![input.prd_id, input.requirement_id, input.created_at],
    ).map_err(|error| error.to_string())?;
    let resolved_prd_id: String = transaction.query_row(
        "SELECT id FROM prds WHERE requirement_id = ?1",
        params![input.requirement_id],
        |row| row.get(0),
    ).map_err(|error| error.to_string())?;
    let actual_version_number: i64 = transaction.query_row(
        "SELECT COALESCE(MAX(version_number), 0) + 1 FROM prd_versions WHERE prd_id = ?1",
        params![resolved_prd_id],
        |row| row.get(0),
    ).map_err(|error| error.to_string())?;
    transaction.execute(
        "INSERT INTO prd_versions
         (id, prd_id, version_number, change_summary, status, structured_json,
          markdown_content, created_at, created_by, restore_from_version_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            input.version_id, resolved_prd_id, actual_version_number,
            input.change_summary, input.status, input.structured_json,
            input.markdown_content, input.created_at, input.created_by,
            input.restore_from_version_id,
        ],
    ).map_err(|error| error.to_string())?;
    transaction.execute(
        "UPDATE prds SET current_version_id = ?1, updated_at = ?2 WHERE requirement_id = ?3",
        params![input.version_id, input.created_at, input.requirement_id],
    ).map_err(|error| error.to_string())?;
    transaction.execute(
        "UPDATE requirements SET current_prd_version_id = ?1, updated_at = ?2 WHERE id = ?3",
        params![input.version_id, input.created_at, input.requirement_id],
    ).map_err(|error| error.to_string())?;
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(actual_version_number)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppendArtifactVersionInput {
    kind: String,
    parent_id: String,
    version: serde_json::Value,
}

fn next_version_number(tx: &Transaction<'_>, table: &str, parent_column: &str, parent_id: &str) -> Result<i64, String> {
    let query = format!("SELECT COALESCE(MAX(version_number), 0) + 1 FROM {table} WHERE {parent_column} = ?1");
    tx.query_row(&query, params![parent_id], |row| row.get(0)).map_err(|error| error.to_string())
}

fn json_string(value: &serde_json::Value, key: &str) -> Result<String, String> {
    value.get(key).and_then(|v| v.as_str()).map(str::to_owned)
        .ok_or_else(|| format!("版本字段缺失或类型错误：{key}"))
}
fn json_optional_string(value: &serde_json::Value, key: &str) -> Option<String> {
    value.get(key).and_then(|v| v.as_str()).map(str::to_owned)
}

#[tauri::command]
fn append_artifact_version(app: AppHandle, input: AppendArtifactVersionInput) -> Result<i64, String> {
    let v = &input.version;
    let version_id = json_string(v, "id")?;
    let change_summary = json_string(v, "changeSummary")?;
    let status = json_string(v, "status")?;
    let created_at = json_string(v, "createdAt")?;
    let created_by = json_string(v, "createdBy")?;
    let restore_from = json_optional_string(v, "restoreFromVersionId");
    let mut connection = Connection::open(database_path(&app)?).map_err(|e| e.to_string())?;
    connection.pragma_update(None, "foreign_keys", "ON").map_err(|e| e.to_string())?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(|e| e.to_string())?;
    let (table, parent_column) = match input.kind.as_str() {
        "prototype" => ("prototype_versions", "prototype_id"),
        "designSystem" => ("design_system_versions", "design_system_id"),
        "techConfig" => ("tech_config_versions", "tech_config_id"),
        _ => return Err("不支持的产物类型".to_string()),
    };
    let version_number = next_version_number(&tx, table, parent_column, &input.parent_id)?;
    match input.kind.as_str() {
        "prototype" => {
            let manifest = serde_json::to_string(v.get("assetManifest").ok_or("缺少 assetManifest")?).map_err(|e|e.to_string())?;
            tx.execute("INSERT INTO prototype_versions(id,prototype_id,version_number,change_summary,status,asset_manifest_json,entry_path,prd_version_id,design_system_version_id,tech_config_version_id,validation_summary,created_at,created_by,restore_from_version_id) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
                params![version_id,input.parent_id,version_number,change_summary,status,manifest,json_string(v,"entryPath")?,json_optional_string(v,"prdVersionId"),json_optional_string(v,"designSystemVersionId"),json_optional_string(v,"techConfigVersionId"),json_optional_string(v,"validationSummary"),created_at,created_by,restore_from]).map_err(|e|e.to_string())?;
            tx.execute("UPDATE prototypes SET current_version_id=?1,updated_at=?2 WHERE id=?3",params![version_id,created_at,input.parent_id]).map_err(|e|e.to_string())?;
        },
        "designSystem" => {
            let content=serde_json::to_string(v.get("structuredContent").ok_or("缺少 structuredContent")?).map_err(|e|e.to_string())?;
            let refs=serde_json::to_string(v.get("sourceRefs").ok_or("缺少 sourceRefs")?).map_err(|e|e.to_string())?;
            tx.execute("INSERT INTO design_system_versions(id,design_system_id,version_number,change_summary,status,structured_content_json,source_refs_json,created_at,created_by,restore_from_version_id) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",params![version_id,input.parent_id,version_number,change_summary,status,content,refs,created_at,created_by,restore_from]).map_err(|e|e.to_string())?;
            tx.execute("UPDATE design_systems SET current_version_id=?1,updated_at=?2 WHERE id=?3",params![version_id,created_at,input.parent_id]).map_err(|e|e.to_string())?;
        },
        "techConfig" => {
            let content=serde_json::to_string(v.get("structuredContent").ok_or("缺少 structuredContent")?).map_err(|e|e.to_string())?;
            tx.execute("INSERT INTO tech_config_versions(id,tech_config_id,version_number,change_summary,status,structured_content_json,created_at,created_by,restore_from_version_id) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",params![version_id,input.parent_id,version_number,change_summary,status,content,created_at,created_by,restore_from]).map_err(|e|e.to_string())?;
            tx.execute("UPDATE tech_configs SET current_version_id=?1,updated_at=?2 WHERE id=?3",params![version_id,created_at,input.parent_id]).map_err(|e|e.to_string())?;
        },
        _ => return Err("不支持的产物类型".to_string()),
    }
    tx.commit().map_err(|e|e.to_string())?;
    Ok(version_number)
}

fn safe_asset_path(root: &Path, relative: &str) -> Result<PathBuf, String> {
    let candidate = Path::new(relative);
    if candidate.as_os_str().is_empty()
        || candidate.components().any(|part| !matches!(part, Component::Normal(_)))
    {
        return Err("资产路径不合法".to_string());
    }
    Ok(root.join(candidate))
}

#[tauri::command]
fn write_asset(app: AppHandle, input: AssetWriteInput) -> Result<(String, u64, String), String> {
    for segment in [&input.requirement_id, &input.version_id] {
        let mut components = Path::new(segment).components();
        if !matches!(components.next(), Some(Component::Normal(_))) || components.next().is_some() {
            return Err("资产归属标识不合法".to_string());
        }
    }
    let app_data = app.path().app_data_dir().map_err(|error| error.to_string())?;
    let root = app_data.join("assets").join(&input.requirement_id).join(&input.version_id);
    std::fs::create_dir_all(&root).map_err(|error| error.to_string())?;
    let destination = safe_asset_path(&root, &input.relative_path)?;
    if destination.exists() {
        return Err("版本资产不可覆盖，请创建新的版本目录".to_string());
    }
    if let Some(parent) = destination.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let nonce = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos();
    let temporary = destination.with_file_name(format!(".asset-{nonce}.tmp"));
    std::fs::write(&temporary, &input.contents).map_err(|error| error.to_string())?;
    std::fs::rename(&temporary, &destination).map_err(|error| error.to_string())?;
    let digest = format!("{:x}", Sha256::digest(&input.contents));
    let stored_path = destination.strip_prefix(&app_data).map_err(|error| error.to_string())?
        .to_string_lossy().replace('\\', "/");
    let connection = Connection::open(database_path(&app)?).map_err(|error| error.to_string())?;
    if let Err(error) = connection.execute(
        "INSERT INTO asset_files (relative_path, requirement_id, version_id, size_bytes, sha256, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, datetime('now'))",
        params![stored_path, input.requirement_id, input.version_id, input.contents.len() as u64, digest],
    ) {
        let _ = std::fs::remove_file(&destination);
        return Err(error.to_string());
    }
    Ok((stored_path, input.contents.len() as u64, digest))
}

#[tauri::command]
fn read_asset(app: AppHandle, relative_path: String) -> Result<Vec<u8>, String> {
    if !relative_path.starts_with("assets/") {
        return Err("只能读取工作区资产目录中的文件".to_string());
    }
    let app_data = app.path().app_data_dir().map_err(|error| error.to_string())?;
    let path = safe_asset_path(&app_data, &relative_path)?;
    let connection = Connection::open(database_path(&app)?).map_err(|error| error.to_string())?;
    let expected_hash: String = connection.query_row(
        "SELECT sha256 FROM asset_files WHERE relative_path = ?1",
        params![relative_path],
        |row| row.get(0),
    ).map_err(|error| format!("资产索引不存在：{error}"))?;
    let bytes = std::fs::read(path).map_err(|error| error.to_string())?;
    let actual_hash = format!("{:x}", Sha256::digest(&bytes));
    if actual_hash != expected_hash {
        return Err("资产校验失败：文件内容与索引摘要不一致".to_string());
    }
    Ok(bytes)
}

#[tauri::command]
fn cleanup_temporary_assets(app: AppHandle) -> Result<u64, String> {
    fn walk(path: &Path, removed: &mut u64) -> Result<(), String> {
        if !path.exists() { return Ok(()); }
        for entry in std::fs::read_dir(path).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            let child = entry.path();
            if child.is_dir() {
                walk(&child, removed)?;
            } else if child.extension().and_then(|x| x.to_str()) == Some("tmp") {
                std::fs::remove_file(child).map_err(|error| error.to_string())?;
                *removed += 1;
            }
        }
        Ok(())
    }
    let assets = app.path().app_data_dir().map_err(|error| error.to_string())?.join("assets");
    let mut removed = 0;
    walk(&assets, &mut removed)?;
    Ok(removed)
}


#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupAsset {
    relative_path: String,
    contents: Vec<u8>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceBackup {
    format: String,
    created_at: String,
    database: Vec<u8>,
    assets: Vec<BackupAsset>,
}

#[tauri::command]
fn export_workspace_backup(app: AppHandle) -> Result<WorkspaceBackup, String> {
    fn collect_assets(root: &Path, current: &Path, output: &mut Vec<BackupAsset>) -> Result<(), String> {
        if !current.exists() { return Ok(()); }
        for entry in std::fs::read_dir(current).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            let file_type = entry.file_type().map_err(|error| error.to_string())?;
            let path = entry.path();
            if file_type.is_dir() {
                collect_assets(root, &path, output)?;
            } else if file_type.is_file() {
                let relative_path = path.strip_prefix(root).map_err(|error| error.to_string())?
                    .to_string_lossy().replace('\\', "/");
                output.push(BackupAsset {
                    relative_path,
                    contents: std::fs::read(&path).map_err(|error| error.to_string())?,
                });
            }
        }
        Ok(())
    }

    let db_path = database_path(&app)?;
    if !db_path.exists() {
        return Err("工作区数据库尚未创建，无法导出备份".to_string());
    }
    // Use SQLite's online backup API: it captures a consistent database snapshot
    // while the application may still have an open connection or WAL activity.
    let source = Connection::open(&db_path).map_err(|error| error.to_string())?;
    let snapshot_nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?.as_nanos();
    let snapshot_path = std::env::temp_dir().join(format!(
        "workbench-backup-{}-{snapshot_nonce}.db", std::process::id()
    ));
    let snapshot_result = (|| -> Result<Vec<u8>, String> {
        let mut destination = Connection::open(&snapshot_path).map_err(|error| error.to_string())?;
        {
            let mut backup = rusqlite::backup::Backup::new(&source, &mut destination)
                .map_err(|error| format!("创建 SQLite 在线备份失败：{error}"))?;
            backup.run_to_completion(128, std::time::Duration::from_millis(50), None)
                .map_err(|error| format!("生成 SQLite 一致性快照失败：{error}"))?;
        }
        destination.execute_batch("PRAGMA journal_mode=DELETE;").map_err(|error| error.to_string())?;
        drop(destination);
        std::fs::read(&snapshot_path).map_err(|error| error.to_string())
    })();
    let _ = std::fs::remove_file(&snapshot_path);
    let database = snapshot_result?;

    let app_data = app.path().app_data_dir().map_err(|error| error.to_string())?;
    let assets_root = app_data.join("assets");
    let mut assets = Vec::new();
    collect_assets(&assets_root, &assets_root, &mut assets)?;
    let created_at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?.as_secs().to_string();

    Ok(WorkspaceBackup {
        format: "ai-product-workbench-backup-v1".to_string(),
        created_at,
        database,
        assets,
    })
}



fn validate_backup_asset_path(raw: &str) -> Result<PathBuf, String> {
    let path = Path::new(raw);
    if raw.is_empty()
        || raw.contains('\0')
        || raw.contains('\\')
        || path.components().any(|component| !matches!(component, Component::Normal(_)))
    {
        return Err(format!("备份包含不安全的资产路径：{raw}"));
    }
    Ok(path.to_path_buf())
}

#[tauri::command]
fn stage_workspace_restore(app: AppHandle, backup: WorkspaceBackup) -> Result<String, String> {
    if backup.format != "ai-product-workbench-backup-v1" {
        return Err("不支持的备份格式或版本".to_string());
    }
    if backup.database.is_empty() {
        return Err("备份中缺少 SQLite 数据库".to_string());
    }

    let app_data = app.path().app_data_dir().map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&app_data).map_err(|error| error.to_string())?;
    let staging = app_data.join("restore-staging-tmp");
    let pending = app_data.join("restore-pending");
    if staging.exists() { std::fs::remove_dir_all(&staging).map_err(|error| error.to_string())?; }
    std::fs::create_dir_all(staging.join("assets")).map_err(|error| error.to_string())?;

    let staged_database = staging.join("workbench.db");
    std::fs::write(&staged_database, &backup.database).map_err(|error| error.to_string())?;
    {
        let connection = Connection::open_with_flags(
            &staged_database,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
        ).map_err(|error| format!("备份数据库无法打开：{error}"))?;
        let integrity: String = connection.query_row("PRAGMA integrity_check", [], |row| row.get(0))
            .map_err(|error| error.to_string())?;
        if integrity != "ok" {
            let _ = std::fs::remove_dir_all(&staging);
            return Err(format!("备份数据库完整性检查失败：{integrity}"));
        }
        for required_table in ["app_metadata", "projects", "requirements"] {
            let exists: i64 = connection.query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1",
                params![required_table],
                |row| row.get(0),
            ).map_err(|error| error.to_string())?;
            if exists != 1 {
                let _ = std::fs::remove_dir_all(&staging);
                return Err(format!("备份数据库缺少必要的数据表：{required_table}"));
            }
        }
    }

    let mut seen = HashSet::new();
    for asset in &backup.assets {
        let relative = match validate_backup_asset_path(&asset.relative_path) {
            Ok(path) => path,
            Err(error) => {
                let _ = std::fs::remove_dir_all(&staging);
                return Err(error);
            }
        };
        if !seen.insert(asset.relative_path.clone()) {
            let _ = std::fs::remove_dir_all(&staging);
            return Err(format!("备份包含重复的资产路径：{}", asset.relative_path));
        }
        let destination = staging.join("assets").join(relative);
        if let Some(parent) = destination.parent() {
            std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        std::fs::write(destination, &asset.contents).map_err(|error| error.to_string())?;
    }

    if pending.exists() { std::fs::remove_dir_all(&pending).map_err(|error| error.to_string())?; }
    std::fs::rename(&staging, &pending).map_err(|error| error.to_string())?;
    Ok(format!("备份校验通过，已暂存 {} 个文件资产。请完全退出并重新启动应用以应用恢复。", backup.assets.len()))
}

fn rollback_workspace_restore(
    previous: &Path,
    db_path: &Path,
    assets_path: &Path,
    old_db: bool,
    old_assets: bool,
    remove_new_db: bool,
) -> Result<(), String> {
    let mut failures = Vec::new();
    if remove_new_db && db_path.exists() {
        if let Err(error) = std::fs::remove_file(db_path) {
            failures.push(format!("移除新数据库失败：{error}"));
        }
    }
    if old_assets && previous.join("assets").exists() {
        if let Err(error) = std::fs::rename(previous.join("assets"), assets_path) {
            failures.push(format!("恢复旧资产目录失败：{error}"));
        }
    }
    if old_db && previous.join("workbench.db").exists() {
        if let Err(error) = std::fs::rename(previous.join("workbench.db"), db_path) {
            failures.push(format!("恢复旧数据库失败：{error}"));
        }
    }
    if failures.is_empty() { Ok(()) } else { Err(failures.join("；")) }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RestoreJournal {
    previous_dir: String,
    old_db: bool,
    old_assets: bool,
    state: String,
}

fn write_restore_journal(app_data: &Path, journal: &RestoreJournal) -> Result<(), String> {
    let path = app_data.join("restore-journal.json");
    let temporary = app_data.join("restore-journal.tmp");
    let bytes = serde_json::to_vec(journal).map_err(|error| error.to_string())?;
    // Keep the fully-written temporary journal as a recovery source while replacing
    // the primary file. Removing the old file first is required on Windows.
    std::fs::write(&temporary, bytes).map_err(|error| error.to_string())?;
    if path.exists() {
        std::fs::remove_file(&path).map_err(|error| format!("替换恢复日志失败：{error}"))?;
    }
    std::fs::rename(&temporary, &path).map_err(|error| error.to_string())
}

fn recover_interrupted_workspace_restore(app_data: &Path, db_path: &Path, assets_path: &Path) -> Result<bool, String> {
    let journal_path = app_data.join("restore-journal.json");
    let temporary_path = app_data.join("restore-journal.tmp");
    // If the process stopped between removing the old primary and renaming the
    // fully-written replacement, the temporary file is the authoritative journal.
    let source_path = if journal_path.exists() {
        &journal_path
    } else if temporary_path.exists() {
        &temporary_path
    } else {
        return Ok(false);
    };
    let bytes = std::fs::read(source_path).map_err(|error| error.to_string())?;
    let journal: RestoreJournal = serde_json::from_slice(&bytes)
        .map_err(|error| format!("恢复日志损坏，已停止自动切换数据：{error}"))?;
    if journal.state != "applying" && journal.state != "applied" {
        return Err(format!("恢复日志状态无效，已停止自动切换数据：{}", journal.state));
    }
    if journal.state == "applied" {
        let _ = std::fs::remove_dir_all(app_data.join("restore-pending"));
        if journal_path.exists() { std::fs::remove_file(&journal_path).map_err(|error| error.to_string())?; }
        if temporary_path.exists() { std::fs::remove_file(&temporary_path).map_err(|error| error.to_string())?; }
        return Ok(true);
    }
    let previous_name = Path::new(&journal.previous_dir);
    if previous_name.components().count() != 1
        || !matches!(previous_name.components().next(), Some(Component::Normal(_)))
    {
        return Err("恢复日志包含不安全的旧数据目录名称".to_string());
    }
    let previous = app_data.join(previous_name);
    let mut failures = Vec::new();

    if journal.old_db {
        let saved = previous.join("workbench.db");
        if saved.exists() {
            if db_path.exists() {
                if let Err(error) = std::fs::remove_file(db_path) {
                    failures.push(format!("移除中断恢复中的数据库失败：{error}"));
                }
            }
            if !db_path.exists() {
                if let Err(error) = std::fs::rename(&saved, db_path) {
                    failures.push(format!("恢复中断前的数据库失败：{error}"));
                }
            }
        }
    } else if db_path.exists() {
        if let Err(error) = std::fs::remove_file(db_path) {
            failures.push(format!("清理中断恢复产生的数据库失败：{error}"));
        }
    }

    if journal.old_assets {
        let saved = previous.join("assets");
        if saved.exists() {
            if assets_path.exists() {
                if let Err(error) = std::fs::remove_dir_all(assets_path) {
                    failures.push(format!("移除中断恢复中的资产目录失败：{error}"));
                }
            }
            if !assets_path.exists() {
                if let Err(error) = std::fs::rename(&saved, assets_path) {
                    failures.push(format!("恢复中断前的资产目录失败：{error}"));
                }
            }
        }
    } else if assets_path.exists() {
        if let Err(error) = std::fs::remove_dir_all(assets_path) {
            failures.push(format!("清理中断恢复产生的资产目录失败：{error}"));
        }
    }

    if !failures.is_empty() {
        return Err(failures.join("；"));
    }
    if journal_path.exists() { std::fs::remove_file(&journal_path).map_err(|error| error.to_string())?; }
    if temporary_path.exists() { std::fs::remove_file(&temporary_path).map_err(|error| error.to_string())?; }
    Ok(true)
}

fn apply_pending_workspace_restore(app: &AppHandle) -> Result<(), String> {
    let app_data = app.path().app_data_dir().map_err(|error| error.to_string())?;
    let db_path = database_path(app)?;
    let assets_path = app_data.join("assets");
    let recovered = recover_interrupted_workspace_restore(&app_data, &db_path, &assets_path)?;
    if recovered {
        // An interrupted "applying" operation was rolled back; keep pending for a clean retry.
        // An "applied" operation was finalized and its pending directory was discarded.
        if !app_data.join("restore-pending").exists() { return Ok(()); }
    }

    let pending = app_data.join("restore-pending");
    if !pending.exists() { return Ok(()); }

    let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?.as_nanos();
    let previous_name = format!("restore-previous-{nonce}");
    let previous = app_data.join(&previous_name);
    std::fs::create_dir(&previous).map_err(|error| error.to_string())?;

    let journal = RestoreJournal {
        previous_dir: previous_name,
        old_db: db_path.exists(),
        old_assets: assets_path.exists(),
        state: "applying".to_string(),
    };
    write_restore_journal(&app_data, &journal)?;

    if journal.old_db {
        if let Err(error) = std::fs::rename(&db_path, previous.join("workbench.db")) {
            let _ = std::fs::remove_file(app_data.join("restore-journal.json"));
            return Err(format!("暂存旧数据库失败，未应用备份：{error}"));
        }
    }
    if journal.old_assets {
        if let Err(error) = std::fs::rename(&assets_path, previous.join("assets")) {
            let rollback = recover_interrupted_workspace_restore(&app_data, &db_path, &assets_path);
            return Err(match rollback {
                Ok(_) => format!("暂存旧资产目录失败，旧数据已恢复：{error}"),
                Err(rollback_error) => format!("暂存旧资产目录失败：{error}；恢复异常：{rollback_error}"),
            });
        }
    }

    if let Err(error) = std::fs::rename(pending.join("workbench.db"), &db_path) {
        let rollback = recover_interrupted_workspace_restore(&app_data, &db_path, &assets_path);
        return Err(match rollback {
            Ok(_) => format!("应用备份数据库失败，旧数据已恢复：{error}"),
            Err(rollback_error) => format!("应用备份数据库失败：{error}；恢复异常：{rollback_error}"),
        });
    }
    if let Err(error) = std::fs::rename(pending.join("assets"), &assets_path) {
        let rollback = recover_interrupted_workspace_restore(&app_data, &db_path, &assets_path);
        return Err(match rollback {
            Ok(_) => format!("应用备份文件资产失败，旧数据已恢复：{error}"),
            Err(rollback_error) => format!("应用备份文件资产失败：{error}；恢复异常：{rollback_error}"),
        });
    }

    let mut applied = journal;
    applied.state = "applied".to_string();
    write_restore_journal(&app_data, &applied)?;
    let _ = std::fs::remove_dir_all(&pending);
    std::fs::remove_file(app_data.join("restore-journal.json")).map_err(|error| error.to_string())?;
    Ok(())
}


#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalAgentStatus {
    id: String,
    name: String,
    status: String,
    installed: bool,
    authenticated: bool,
    executable_path: Option<String>,
    version: Option<String>,
    detail: String,
}

fn find_executable(program: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    #[cfg(windows)]
    let extensions: Vec<String> = std::env::var("PATHEXT")
        .unwrap_or_else(|_| ".EXE;.CMD;.BAT;.COM".to_string())
        .split(';').map(|value| value.to_string()).collect();
    #[cfg(not(windows))]
    let extensions: Vec<String> = vec![String::new()];
    for directory in std::env::split_paths(&path_var) {
        let direct = directory.join(program);
        if direct.is_file() { return Some(direct); }
        for extension in &extensions {
            let candidate = directory.join(format!("{program}{extension}"));
            if candidate.is_file() { return Some(candidate); }
        }
    }
    None
}

fn run_agent_check(executable: &Path, args: &[&str]) -> Result<std::process::Output, String> {
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};
    let mut child = Command::new(executable)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| error.to_string())?;
    let deadline = Instant::now() + Duration::from_secs(6);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => return child.wait_with_output().map_err(|error| error.to_string()),
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(100)),
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("检测命令超时".to_string());
            }
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(error.to_string());
            }
        }
    }
}

fn inspect_local_agent(
    id: &str,
    name: &str,
    executable_name: &str,
    version_args: &[&str],
    auth_args: &[&str],
) -> LocalAgentStatus {
    let Some(executable) = find_executable(executable_name) else {
        return LocalAgentStatus {
            id: id.to_string(), name: name.to_string(), status: "not_installed".to_string(),
            installed: false, authenticated: false, executable_path: None, version: None,
            detail: "未检测到本地命令行工具".to_string(),
        };
    };
    let version = match run_agent_check(&executable, version_args) {
        Ok(output) if output.status.success() => {
            let text = String::from_utf8_lossy(&output.stdout);
            Some(text.lines().next().unwrap_or("").trim().chars().take(100).collect::<String>())
        }
        _ => None,
    };
    if version.is_none() {
        return LocalAgentStatus {
            id: id.to_string(), name: name.to_string(), status: "unavailable".to_string(),
            installed: true, authenticated: false, executable_path: Some(executable.to_string_lossy().to_string()),
            version: None, detail: "已发现命令，但版本检测失败".to_string(),
        };
    }
    match run_agent_check(&executable, auth_args) {
        Ok(output) if output.status.success() => LocalAgentStatus {
            id: id.to_string(), name: name.to_string(), status: "ready".to_string(),
            installed: true, authenticated: true, executable_path: Some(executable.to_string_lossy().to_string()),
            version, detail: "已安装，官方 CLI 登录状态检测通过".to_string(),
        },
        Ok(_) => LocalAgentStatus {
            id: id.to_string(), name: name.to_string(), status: "not_authenticated".to_string(),
            installed: true, authenticated: false, executable_path: Some(executable.to_string_lossy().to_string()),
            version, detail: "已安装，请在官方 CLI 中完成登录".to_string(),
        },
        Err(error) => LocalAgentStatus {
            id: id.to_string(), name: name.to_string(), status: "check_failed".to_string(),
            installed: true, authenticated: false, executable_path: Some(executable.to_string_lossy().to_string()),
            version, detail: format!("登录状态检测失败：{error}"),
        },
    }
}

#[tauri::command]
fn discover_local_agents() -> Vec<LocalAgentStatus> {
    vec![
        inspect_local_agent("codex", "ChatGPT / Codex", "codex", &["--version"], &["login", "status"]),
        inspect_local_agent("claude-code", "Claude Code", "claude", &["--version"], &["auth", "status"]),
    ]
}



#[derive(Default)]
struct AgentProcessRegistry {
    children: std::sync::Arc<std::sync::Mutex<std::collections::HashMap<String, std::process::Child>>>,
    cancelled: std::sync::Arc<std::sync::Mutex<std::collections::HashSet<String>>>,
    timed_out: std::sync::Arc<std::sync::Mutex<std::collections::HashSet<String>>>,
}

impl Drop for AgentProcessRegistry {
    fn drop(&mut self) {
        if let Ok(mut children) = self.children.lock() {
            for child in children.values_mut() { let _ = child.kill(); }
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StartAgentProcessInput {
    run_id: String,
    agent_id: String,
    prompt: String,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct AgentProcessEvent {
    run_id: String,
    kind: String,
    stream: Option<String>,
    text: Option<String>,
    exit_code: Option<i32>,
    message: Option<String>,
}

fn valid_run_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 80
        && value.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn emit_agent_event(app: &AppHandle, event: AgentProcessEvent) {
    use tauri::Emitter;
    let _ = app.emit("agent-process-event", event);
}

#[tauri::command]
fn start_agent_process(
    app: AppHandle,
    registry: tauri::State<'_, AgentProcessRegistry>,
    input: StartAgentProcessInput,
) -> Result<(), String> {
    if !valid_run_id(&input.run_id) {
        return Err("任务标识不合法".to_string());
    }
    if input.prompt.trim().is_empty() || input.prompt.len() > 100_000 {
        return Err("任务指令不能为空且不得超过 100 KB".to_string());
    }

    let (program, args): (&str, Vec<String>) = match input.agent_id.as_str() {
        "codex" => (
            "codex",
            vec![
                "exec".into(), "--ephemeral".into(), "--ignore-user-config".into(), "--skip-git-repo-check".into(),
                "--sandbox".into(), "read-only".into(), "--json".into(), input.prompt.clone(),
            ],
        ),
        "claude-code" => (
            "claude",
            vec![
                "--print".into(), "--output-format".into(), "stream-json".into(),
                "--verbose".into(), "--permission-mode".into(), "plan".into(),
                "--permission-prompts".into(), "none".into(),
                "--tools".into(), "Read,Glob,Grep".into(),
                "--disallowedTools".into(), "mcp__*".into(),
                input.prompt.clone(),
            ],
        ),
        _ => return Err("不支持的本机 Agent".to_string()),
    };

    let app_data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let workspace = app_data.join("agent-runs").join(&input.run_id);
    std::fs::create_dir_all(&workspace).map_err(|e| e.to_string())?;

    let mut command = std::process::Command::new(program);
    command.args(&args)
        .current_dir(&workspace)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());

    let mut child = command.spawn().map_err(|error| {
        format!("启动本机 Agent 失败（{}）：{}", program, error)
    })?;
    let stdout = child.stdout.take().ok_or("无法读取 Agent 标准输出")?;
    let stderr = child.stderr.take().ok_or("无法读取 Agent 错误输出")?;

    {
        let mut children = registry.children.lock().map_err(|_| "Agent 进程注册表不可用")?;
        if children.contains_key(&input.run_id) {
            let _ = child.kill();
            return Err("该任务已有运行中的 Agent 进程".to_string());
        }
        children.insert(input.run_id.clone(), child);
    }

    let streams: [(&str, Box<dyn std::io::Read + Send>); 2] = [
        ("stdout", Box::new(stdout)),
        ("stderr", Box::new(stderr)),
    ];
    for (stream_name, reader) in streams {
        let app_handle = app.clone();
        let run_id = input.run_id.clone();
        std::thread::spawn(move || {
            use std::io::Read;
            let mut reader = reader;
            let mut buffer = [0u8; 8192];
            let mut total = 0usize;
            let mut truncated = false;
            loop {
                match reader.read(&mut buffer) {
                    Ok(0) => break,
                    Ok(count) => {
                        total = total.saturating_add(count);
                        if total > 1_048_576 {
                            if !truncated {
                                emit_agent_event(&app_handle, AgentProcessEvent {
                                    run_id: run_id.clone(), kind: "output_truncated".into(),
                                    stream: Some(stream_name.into()), text: None,
                                    exit_code: None, message: Some("单路输出超过 1 MB，后续内容已截断".into()),
                                });
                                truncated = true;
                            }
                            continue;
                        }
                        if truncated { continue; }
                        let text = String::from_utf8_lossy(&buffer[..count]).to_string();
                        emit_agent_event(&app_handle, AgentProcessEvent {
                            run_id: run_id.clone(), kind: "output".into(),
                            stream: Some(stream_name.into()), text: Some(text),
                            exit_code: None, message: None,
                        });
                    }
                    Err(error) => {
                        emit_agent_event(&app_handle, AgentProcessEvent {
                            run_id: run_id.clone(), kind: "stream_error".into(),
                            stream: Some(stream_name.into()), text: None,
                            exit_code: None, message: Some(error.to_string()),
                        });
                        break;
                    }
                }
            }
        });
    }

    emit_agent_event(&app, AgentProcessEvent {
        run_id: input.run_id.clone(), kind: "started".into(), stream: None,
        text: None, exit_code: None, message: None,
    });

    let children = registry.children.clone();
    let cancelled = registry.cancelled.clone();
    let timed_out = registry.timed_out.clone();
    let started_at = std::time::Instant::now();
    let app_handle = app.clone();
    let run_id = input.run_id;
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_millis(150));
        if started_at.elapsed() >= std::time::Duration::from_secs(600) {
            if let Ok(mut map) = children.lock() {
                if let Some(child) = map.get_mut(&run_id) { let _ = child.kill(); }
            }
            if let Ok(mut ids) = timed_out.lock() { ids.insert(run_id.clone()); }
        }
        let result = {
            let mut map = match children.lock() {
                Ok(map) => map,
                Err(_) => {
                    emit_agent_event(&app_handle, AgentProcessEvent {
                        run_id: run_id.clone(), kind: "failed".into(), stream: None,
                        text: None, exit_code: None,
                        message: Some("Agent 进程注册表不可用".into()),
                    });
                    break;
                }
            };
            match map.get_mut(&run_id) {
                Some(child) => match child.try_wait() {
                    Ok(Some(status)) => {
                        map.remove(&run_id);
                        Some(Ok(status.code()))
                    }
                    Ok(None) => None,
                    Err(error) => {
                        map.remove(&run_id);
                        Some(Err(error.to_string()))
                    }
                },
                None => Some(Err("任务进程已被移除".into())),
            }
        };
        if let Some(result) = result {
            let was_cancelled = cancelled.lock().map(|mut ids| ids.remove(&run_id)).unwrap_or(false);
            let did_time_out = timed_out.lock().map(|mut ids| ids.remove(&run_id)).unwrap_or(false);
            if did_time_out {
                emit_agent_event(&app_handle, AgentProcessEvent {
                    run_id: run_id.clone(), kind: "timed_out".into(), stream: None,
                    text: None, exit_code: None, message: Some("Agent 执行超过 10 分钟，已自动终止".into()),
                });
                break;
            }
            if was_cancelled {
                emit_agent_event(&app_handle, AgentProcessEvent {
                    run_id: run_id.clone(), kind: "cancelled".into(), stream: None,
                    text: None, exit_code: None, message: None,
                });
                break;
            }
            match result {
                Ok(code) if code == Some(0) => emit_agent_event(&app_handle, AgentProcessEvent {
                    run_id: run_id.clone(), kind: "succeeded".into(), stream: None,
                    text: None, exit_code: code, message: None,
                }),
                Ok(code) => emit_agent_event(&app_handle, AgentProcessEvent {
                    run_id: run_id.clone(), kind: "failed".into(), stream: None,
                    text: None, exit_code: code, message: Some("Agent 进程异常退出".into()),
                }),
                Err(message) => emit_agent_event(&app_handle, AgentProcessEvent {
                    run_id: run_id.clone(), kind: "failed".into(), stream: None,
                    text: None, exit_code: None, message: Some(message),
                }),
            }
            break;
        }
    });
    Ok(())
}

#[tauri::command]
fn cancel_agent_process(
    registry: tauri::State<'_, AgentProcessRegistry>,
    run_id: String,
) -> Result<bool, String> {
    if !valid_run_id(&run_id) {
        return Err("任务标识不合法".to_string());
    }
    let mut children = registry.children.lock().map_err(|_| "Agent 进程注册表不可用")?;
    match children.get_mut(&run_id) {
        Some(child) => {
            child.kill().map_err(|error| format!("终止 Agent 进程失败：{error}"))?;
            registry.cancelled.lock().map_err(|_| "Agent 取消状态不可用")?.insert(run_id);
            Ok(true)
        }
        None => Ok(false),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![Migration {
        version: 1,
        description: "create_initial_workspace_schema",
        sql: include_str!("../migrations/001_initial.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 2,
        description: "create_asset_file_index",
        sql: include_str!("../migrations/002_asset_files.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 3,
        description: "add_requirement_unit_traceability",
        sql: include_str!("../migrations/003_requirement_unit_traceability.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 4,
        description: "persist_agent_run_input_and_output",
        sql: include_str!("../migrations/004_agent_run_io.sql"),
        kind: MigrationKind::Up,
    }];
    tauri::Builder::default()
        .manage(AgentProcessRegistry::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:workbench.db", migrations)
                .build(),
        )
        .setup(|app| {
            apply_pending_workspace_restore(app.handle())
                .map_err(|error| std::io::Error::new(std::io::ErrorKind::Other, error))?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            save_current_project,
            append_prd_version,
            append_artifact_version,
            write_asset,
            read_asset,
            cleanup_temporary_assets,
            export_workspace_backup,
            stage_workspace_restore,
            discover_local_agents,
            start_agent_process,
            cancel_agent_process
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_create_current_schema_and_preserve_legacy_rows() {
        let connection = Connection::open_in_memory().unwrap();
        connection.execute_batch(include_str!("../migrations/001_initial.sql")).unwrap();
        connection.execute_batch(include_str!("../migrations/002_asset_files.sql")).unwrap();
        connection.execute_batch("INSERT INTO projects(id,name,created_at,updated_at) VALUES('p1','Project','now','now');").unwrap();
        connection.execute_batch("INSERT INTO requirements(id,project_id,requirement_key,title,status,created_at,updated_at) VALUES('r1','p1','REQ-001','Legacy','draft','now','now');").unwrap();
        connection.execute_batch(include_str!("../migrations/003_requirement_unit_traceability.sql")).unwrap();
        connection.execute_batch(include_str!("../migrations/004_agent_run_io.sql")).unwrap();
        let columns: i64 = connection.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('requirement_units') WHERE name IN ('acceptance_criteria_json','prototype_mapping_json')",
            [], |row| row.get(0),
        ).unwrap();
        assert_eq!(columns, 2);
        let agent_columns: i64 = connection.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('agent_runs') WHERE name IN ('input_prompt','output_text')",
            [], |row| row.get(0),
        ).unwrap();
        assert_eq!(agent_columns, 2);
        let project_count: i64 = connection.query_row("SELECT COUNT(*) FROM projects WHERE id='p1'", [], |row| row.get(0)).unwrap();
        assert_eq!(project_count, 1);
    }

 
    #[test]
    fn backup_asset_paths_reject_traversal_and_accept_nested_files() {
        assert!(validate_backup_asset_path("requirement/version/file.json").is_ok());
        assert!(validate_backup_asset_path("../outside.txt").is_err());
        assert!(validate_backup_asset_path("/absolute/file.txt").is_err());
        assert!(validate_backup_asset_path("folder\\\\outside.txt").is_err());
        assert!(validate_backup_asset_path("").is_err());
    }
    #[test]
    fn restore_rollback_puts_previous_database_and_assets_back() {
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("workbench-restore-test-{}-{nonce}", std::process::id()));
        let previous = root.join("previous");
        let db_path = root.join("workbench.db");
        let assets_path = root.join("assets");
        std::fs::create_dir_all(previous.join("assets")).unwrap();
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(previous.join("workbench.db"), b"old-db").unwrap();
        std::fs::write(previous.join("assets").join("asset.json"), b"old-asset").unwrap();
        std::fs::write(&db_path, b"new-db").unwrap();

        rollback_workspace_restore(&previous, &db_path, &assets_path, true, true, true).unwrap();

        assert_eq!(std::fs::read(&db_path).unwrap(), b"old-db");
        assert_eq!(std::fs::read(assets_path.join("asset.json")).unwrap(), b"old-asset");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn interrupted_restore_journal_rolls_back_old_database_and_assets() {
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("workbench-journal-test-{}-{nonce}", std::process::id()));
        let previous = root.join("restore-previous-test");
        let db_path = root.join("workbench.db");
        let assets_path = root.join("assets");
        std::fs::create_dir_all(previous.join("assets")).unwrap();
        std::fs::create_dir_all(&assets_path).unwrap();
        std::fs::write(previous.join("workbench.db"), b"old-db").unwrap();
        std::fs::write(previous.join("assets").join("asset.json"), b"old-asset").unwrap();
        std::fs::write(&db_path, b"new-db").unwrap();
        std::fs::write(assets_path.join("asset.json"), b"new-asset").unwrap();
        let journal = RestoreJournal {
            previous_dir: "restore-previous-test".to_string(),
            old_db: true,
            old_assets: true,
            state: "applying".to_string(),
        };
        std::fs::write(root.join("restore-journal.json"), serde_json::to_vec(&journal).unwrap()).unwrap();

        assert!(recover_interrupted_workspace_restore(&root, &db_path, &assets_path).unwrap());
        assert_eq!(std::fs::read(&db_path).unwrap(), b"old-db");
        assert_eq!(std::fs::read(assets_path.join("asset.json")).unwrap(), b"old-asset");
        assert!(!root.join("restore-journal.json").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn applied_restore_journal_finalizes_without_rolling_back_new_data() {
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("workbench-applied-test-{}-{nonce}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("workbench.db"), b"new-db").unwrap();
        std::fs::create_dir_all(root.join("restore-pending")).unwrap();
        let journal = RestoreJournal {
            previous_dir: "restore-previous-test".to_string(),
            old_db: true,
            old_assets: false,
            state: "applied".to_string(),
        };
        std::fs::write(root.join("restore-journal.json"), serde_json::to_vec(&journal).unwrap()).unwrap();

        assert!(recover_interrupted_workspace_restore(&root, &root.join("workbench.db"), &root.join("assets")).unwrap());
        assert_eq!(std::fs::read(root.join("workbench.db")).unwrap(), b"new-db");
        assert!(!root.join("restore-pending").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn restore_journal_rejects_unknown_states_without_touching_data() {
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("workbench-invalid-journal-{}-{nonce}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        let db_path = root.join("workbench.db");
        let assets_path = root.join("assets");
        std::fs::write(&db_path, b"keep-db").unwrap();
        let journal = RestoreJournal {
            previous_dir: "../outside".to_string(),
            old_db: true,
            old_assets: true,
            state: "unknown".to_string(),
        };
        std::fs::write(root.join("restore-journal.json"), serde_json::to_vec(&journal).unwrap()).unwrap();

        let error = recover_interrupted_workspace_restore(&root, &db_path, &assets_path).unwrap_err();
        assert!(error.contains("状态无效"));
        assert_eq!(std::fs::read(&db_path).unwrap(), b"keep-db");
        assert!(root.join("restore-journal.json").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn restore_journal_recovers_from_temporary_file_after_primary_removal() {
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("workbench-temp-journal-{}-{nonce}", std::process::id()));
        let previous = root.join("restore-previous-test");
        let db_path = root.join("workbench.db");
        let assets_path = root.join("assets");
        std::fs::create_dir_all(&previous).unwrap();
        std::fs::write(previous.join("workbench.db"), b"old-db").unwrap();
        std::fs::write(&db_path, b"new-db").unwrap();
        let journal = RestoreJournal {
            previous_dir: "restore-previous-test".to_string(),
            old_db: true,
            old_assets: false,
            state: "applying".to_string(),
        };
        std::fs::write(root.join("restore-journal.tmp"), serde_json::to_vec(&journal).unwrap()).unwrap();

        assert!(recover_interrupted_workspace_restore(&root, &db_path, &assets_path).unwrap());
        assert_eq!(std::fs::read(&db_path).unwrap(), b"old-db");
        assert!(!root.join("restore-journal.tmp").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn interrupted_restore_with_only_old_assets_moved_restores_assets_and_keeps_database() {
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("workbench-assets-moved-{}-{nonce}", std::process::id()));
        let previous = root.join("restore-previous-test");
        let db_path = root.join("workbench.db");
        let assets_path = root.join("assets");
        std::fs::create_dir_all(previous.join("assets")).unwrap();
        std::fs::write(previous.join("assets").join("old.txt"), b"old-asset").unwrap();
        std::fs::write(&db_path, b"old-db").unwrap();

        let journal = RestoreJournal {
            previous_dir: "restore-previous-test".to_string(),
            old_db: true,
            old_assets: true,
            state: "applying".to_string(),
        };
        std::fs::write(root.join("restore-journal.json"), serde_json::to_vec(&journal).unwrap()).unwrap();

        assert!(recover_interrupted_workspace_restore(&root, &db_path, &assets_path).unwrap());
        assert_eq!(std::fs::read(&db_path).unwrap(), b"old-db");
        assert_eq!(std::fs::read(assets_path.join("old.txt")).unwrap(), b"old-asset");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn interrupted_restore_rejects_previous_directory_traversal() {
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("workbench-path-journal-{}-{nonce}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        let db_path = root.join("workbench.db");
        let assets_path = root.join("assets");
        std::fs::write(&db_path, b"keep-db").unwrap();

        let journal = RestoreJournal {
            previous_dir: "../outside".to_string(),
            old_db: true,
            old_assets: false,
            state: "applying".to_string(),
        };
        std::fs::write(root.join("restore-journal.json"), serde_json::to_vec(&journal).unwrap()).unwrap();

        let error = recover_interrupted_workspace_restore(&root, &db_path, &assets_path).unwrap_err();
        assert!(error.contains("不安全"));
        assert_eq!(std::fs::read(&db_path).unwrap(), b"keep-db");
        assert!(root.join("restore-journal.json").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn version_numbers_are_allocated_sequentially_inside_transaction() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection.execute_batch("CREATE TABLE versions(parent_id TEXT, version_number INTEGER NOT NULL UNIQUE);").unwrap();
        let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate).unwrap();
        assert_eq!(next_version_number(&tx, "versions", "parent_id", "p1").unwrap(), 1);
        tx.execute("INSERT INTO versions(parent_id,version_number) VALUES('p1',1)", []).unwrap();
        assert_eq!(next_version_number(&tx, "versions", "parent_id", "p1").unwrap(), 2);
        tx.execute("INSERT INTO versions(parent_id,version_number) VALUES('p1',2)", []).unwrap();
        assert_eq!(next_version_number(&tx, "versions", "parent_id", "p2").unwrap(), 1);
        tx.commit().unwrap();
    }
}
