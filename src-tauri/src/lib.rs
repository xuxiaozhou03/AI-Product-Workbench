use rusqlite::{params, Connection};
use serde::Deserialize;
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

#[tauri::command]
fn append_prd_version(app: AppHandle, input: SavePrdVersionInput) -> Result<(), String> {
    let config_dir = app.path().app_config_dir().map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&config_dir).map_err(|error| error.to_string())?;
    let database_path = config_dir.join("workbench.db");
    let mut connection = Connection::open(database_path).map_err(|error| error.to_string())?;
    connection.pragma_update(None, "foreign_keys", "ON").map_err(|error| error.to_string())?;

    let transaction = connection.transaction().map_err(|error| error.to_string())?;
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

    transaction.execute(
        "INSERT INTO prd_versions
         (id, prd_id, version_number, change_summary, status, structured_json,
          markdown_content, created_at, created_by, restore_from_version_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            input.version_id,
            resolved_prd_id,
            input.version_number,
            input.change_summary,
            input.status,
            input.structured_json,
            input.markdown_content,
            input.created_at,
            input.created_by,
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

    transaction.commit().map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![Migration {
        version: 1,
        description: "create_initial_workspace_schema",
        sql: include_str!("../migrations/001_initial.sql"),
        kind: MigrationKind::Up,
    }];

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:workbench.db", migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![append_prd_version])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
