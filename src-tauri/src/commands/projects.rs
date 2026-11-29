use crate::db::{with_db, DbState};
use crate::models::{
    ActualLog, CreateProjectPayload, CreateProjectTaskPayload, Project, ProjectTask,
    ProjectTaskNote, ProjectTimeRow, UpdateProjectPayload, UpdateProjectTaskPayload,
};
use rusqlite::{params, Connection, OptionalExtension};
use tauri::State;

const TASK_STATUSES: &[&str] = &["planned", "in_progress", "done"];

/// 列表和详情共用同一套列；聚合列由子查询补齐，避免前端再拿全量流水自己算。
const PROJECT_SELECT: &str = "p.id, p.name, p.description, p.color, p.archived, p.created_at, p.updated_at,
    (SELECT COALESCE(SUM(l.duration_min), 0) FROM actual_logs l WHERE l.project_id = p.id) AS total_minutes,
    (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id) AS task_count,
    (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.status = 'done') AS done_task_count";

const TASK_SELECT: &str = "t.id, t.project_id, t.phase, t.title, t.status, t.created_at, t.updated_at, t.completed_at,
    (SELECT COALESCE(SUM(l.duration_min), 0) FROM actual_logs l WHERE l.project_task_id = t.id) AS total_minutes,
    (SELECT COUNT(*) FROM project_task_notes n WHERE n.task_id = t.id) AS note_count";

fn map_project(row: &rusqlite::Row<'_>) -> rusqlite::Result<Project> {
    Ok(Project {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        color: row.get(3)?,
        archived: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
        total_minutes: row.get(7)?,
        task_count: row.get(8)?,
        done_task_count: row.get(9)?,
    })
}

fn map_task(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProjectTask> {
    Ok(ProjectTask {
        id: row.get(0)?,
        project_id: row.get(1)?,
        phase: row.get(2)?,
        title: row.get(3)?,
        status: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
        completed_at: row.get(7)?,
        total_minutes: row.get(8)?,
        note_count: row.get(9)?,
    })
}

fn map_note(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProjectTaskNote> {
    Ok(ProjectTaskNote {
        id: row.get(0)?,
        task_id: row.get(1)?,
        content: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
    })
}

/// 名称 / 标题去空白；空串交给调用方决定怎么报错。
fn clean_text(raw: &str) -> String {
    raw.trim().to_string()
}

fn clean_optional(raw: Option<String>) -> Option<String> {
    raw.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

fn normalize_status(raw: &str) -> Result<&'static str, String> {
    TASK_STATUSES
        .iter()
        .copied()
        .find(|&s| s == raw)
        .ok_or_else(|| format!("status 只能是 planned / in_progress / done，收到 {raw:?}"))
}

fn fetch_project(conn: &Connection, id: i64) -> Result<Project, String> {
    conn.query_row(
        &format!("SELECT {PROJECT_SELECT} FROM projects p WHERE p.id=?1"),
        params![id],
        map_project,
    )
    .map_err(|e| e.to_string())
}

fn fetch_task(conn: &Connection, id: i64) -> Result<ProjectTask, String> {
    conn.query_row(
        &format!("SELECT {TASK_SELECT} FROM project_tasks t WHERE t.id=?1"),
        params![id],
        map_task,
    )
    .map_err(|e| e.to_string())
}

fn project_exists(conn: &Connection, id: i64) -> Result<(), String> {
    let found: Option<i64> = conn
        .query_row("SELECT id FROM projects WHERE id=?1", params![id], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    found.map(|_| ()).ok_or_else(|| format!("项目 {id} 不存在"))
}

// ---- 项目 ----

pub fn list_projects_impl(conn: &Connection, include_archived: bool) -> Result<Vec<Project>, String> {
    let where_clause = if include_archived { "" } else { "WHERE p.archived = 0" };
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {PROJECT_SELECT} FROM projects p {where_clause}
             ORDER BY p.archived ASC, p.updated_at DESC, p.id DESC"
        ))
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], map_project)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn list_projects(
    state: State<'_, DbState>,
    include_archived: bool,
) -> Result<Vec<Project>, String> {
    with_db(&state, |conn| list_projects_impl(conn, include_archived))
}

pub fn create_project_impl(conn: &Connection, payload: CreateProjectPayload) -> Result<Project, String> {
    let name = clean_text(&payload.name);
    if name.is_empty() {
        return Err("项目名称不能为空".to_string());
    }
    conn.execute(
        "INSERT INTO projects (name, description, color) VALUES (?1, ?2, ?3)",
        params![name, clean_optional(payload.description), clean_optional(payload.color)],
    )
    .map_err(|e| e.to_string())?;
    fetch_project(conn, conn.last_insert_rowid())
}

#[tauri::command]
pub fn create_project(
    state: State<'_, DbState>,
    payload: CreateProjectPayload,
) -> Result<Project, String> {
    with_db(&state, |conn| create_project_impl(conn, payload))
}

pub fn update_project_impl(
    conn: &Connection,
    id: i64,
    payload: UpdateProjectPayload,
) -> Result<Project, String> {
    let mut project = fetch_project(conn, id)?;
    if let Some(name) = payload.name {
        let name = clean_text(&name);
        if name.is_empty() {
            return Err("项目名称不能为空".to_string());
        }
        project.name = name;
    }
    // None = 不改；Some("") = 清空。
    if let Some(description) = payload.description {
        project.description = clean_optional(Some(description));
    }
    if let Some(color) = payload.color {
        project.color = clean_optional(Some(color));
    }
    if let Some(archived) = payload.archived {
        project.archived = i64::from(archived);
    }
    conn.execute(
        "UPDATE projects SET name=?1, description=?2, color=?3, archived=?4, updated_at=datetime('now','localtime') WHERE id=?5",
        params![project.name, project.description, project.color, project.archived, id],
    )
    .map_err(|e| e.to_string())?;
    fetch_project(conn, id)
}

#[tauri::command]
pub fn update_project(
    state: State<'_, DbState>,
    id: i64,
    payload: UpdateProjectPayload,
) -> Result<Project, String> {
    with_db(&state, |conn| update_project_impl(conn, id, payload))
}

/// 硬删除项目：阶段任务和备忘靠 FK CASCADE 一起走，工时流水只清空归口。
pub fn delete_project_impl(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM projects WHERE id=?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_project(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    with_db(&state, |conn| delete_project_impl(conn, id))
}

// ---- 阶段任务 ----

pub fn list_project_tasks_impl(conn: &Connection, project_id: i64) -> Result<Vec<ProjectTask>, String> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {TASK_SELECT} FROM project_tasks t WHERE t.project_id=?1
             ORDER BY t.phase ASC, t.id ASC"
        ))
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![project_id], map_task)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn list_project_tasks(
    state: State<'_, DbState>,
    project_id: i64,
) -> Result<Vec<ProjectTask>, String> {
    with_db(&state, |conn| list_project_tasks_impl(conn, project_id))
}

pub fn create_project_task_impl(
    conn: &Connection,
    payload: CreateProjectTaskPayload,
) -> Result<ProjectTask, String> {
    project_exists(conn, payload.project_id)?;
    let title = clean_text(&payload.title);
    if title.is_empty() {
        return Err("阶段任务标题不能为空".to_string());
    }
    let phase = payload.phase.max(1);
    conn.execute(
        "INSERT INTO project_tasks (project_id, phase, title) VALUES (?1, ?2, ?3)",
        params![payload.project_id, phase, title],
    )
    .map_err(|e| e.to_string())?;
    fetch_task(conn, conn.last_insert_rowid())
}

#[tauri::command]
pub fn create_project_task(
    state: State<'_, DbState>,
    payload: CreateProjectTaskPayload,
) -> Result<ProjectTask, String> {
    with_db(&state, |conn| create_project_task_impl(conn, payload))
}

pub fn update_project_task_impl(
    conn: &Connection,
    id: i64,
    payload: UpdateProjectTaskPayload,
) -> Result<ProjectTask, String> {
    let mut task = fetch_task(conn, id)?;
    if let Some(phase) = payload.phase {
        task.phase = phase.max(1);
    }
    if let Some(title) = payload.title {
        let title = clean_text(&title);
        if title.is_empty() {
            return Err("阶段任务标题不能为空".to_string());
        }
        task.title = title;
    }
    if let Some(status) = payload.status {
        task.status = normalize_status(&status)?.to_string();
    }
    let completed_at = if task.status == "done" {
        task.completed_at
            .clone()
            .or_else(|| Some(chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string()))
    } else {
        None
    };
    conn.execute(
        "UPDATE project_tasks SET phase=?1, title=?2, status=?3, completed_at=?4, updated_at=datetime('now','localtime') WHERE id=?5",
        params![task.phase, task.title, task.status, completed_at, id],
    )
    .map_err(|e| e.to_string())?;
    fetch_task(conn, id)
}

#[tauri::command]
pub fn update_project_task(
    state: State<'_, DbState>,
    id: i64,
    payload: UpdateProjectTaskPayload,
) -> Result<ProjectTask, String> {
    with_db(&state, |conn| update_project_task_impl(conn, id, payload))
}

pub fn delete_project_task_impl(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM project_tasks WHERE id=?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_project_task(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    with_db(&state, |conn| delete_project_task_impl(conn, id))
}

// ---- 任务备忘 ----

pub fn list_task_notes_impl(conn: &Connection, task_id: i64) -> Result<Vec<ProjectTaskNote>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, task_id, content, created_at, updated_at FROM project_task_notes
             WHERE task_id=?1 ORDER BY created_at DESC, id DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![task_id], map_note)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn list_task_notes(state: State<'_, DbState>, task_id: i64) -> Result<Vec<ProjectTaskNote>, String> {
    with_db(&state, |conn| list_task_notes_impl(conn, task_id))
}

fn task_exists(conn: &Connection, id: i64) -> Result<(), String> {
    let found: Option<i64> = conn
        .query_row("SELECT id FROM project_tasks WHERE id=?1", params![id], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    found.map(|_| ()).ok_or_else(|| format!("阶段任务 {id} 不存在"))
}

pub fn create_task_note_impl(
    conn: &Connection,
    task_id: i64,
    content: String,
) -> Result<ProjectTaskNote, String> {
    task_exists(conn, task_id)?;
    let content = clean_text(&content);
    if content.is_empty() {
        return Err("备忘内容不能为空".to_string());
    }
    conn.execute(
        "INSERT INTO project_task_notes (task_id, content) VALUES (?1, ?2)",
        params![task_id, content],
    )
    .map_err(|e| e.to_string())?;
    let id = conn.last_insert_rowid();
    conn.query_row(
        "SELECT id, task_id, content, created_at, updated_at FROM project_task_notes WHERE id=?1",
        params![id],
        map_note,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_task_note(
    state: State<'_, DbState>,
    task_id: i64,
    content: String,
) -> Result<ProjectTaskNote, String> {
    with_db(&state, |conn| create_task_note_impl(conn, task_id, content))
}

pub fn delete_task_note_impl(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM project_task_notes WHERE id=?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_task_note(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    with_db(&state, |conn| delete_task_note_impl(conn, id))
}

// ---- 工时 ----

/// 项目明细页的「工作记录」：按日期倒序列出归到本项目的流水。
pub fn list_project_logs_impl(conn: &Connection, project_id: i64) -> Result<Vec<ActualLog>, String> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT id, date, start_at, end_at, duration_min, subject, method, tag_type, session_id, note, created_at, project_id, project_task_id
             FROM actual_logs WHERE project_id=?1 ORDER BY date DESC, id DESC"
        ))
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![project_id], row_to_log)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

fn row_to_log(row: &rusqlite::Row<'_>) -> rusqlite::Result<ActualLog> {
    Ok(ActualLog {
        id: row.get(0)?,
        date: row.get(1)?,
        start_at: row.get(2)?,
        end_at: row.get(3)?,
        duration_min: row.get(4)?,
        subject: row.get(5)?,
        method: row.get(6)?,
        tag_type: row.get(7)?,
        session_id: row.get(8)?,
        note: row.get(9)?,
        created_at: row.get(10)?,
        project_id: row.get(11)?,
        project_task_id: row.get(12)?,
    })
}

#[tauri::command]
pub fn list_project_logs(
    state: State<'_, DbState>,
    project_id: i64,
) -> Result<Vec<ActualLog>, String> {
    with_db(&state, |conn| list_project_logs_impl(conn, project_id))
}

/// 按项目聚合工时。日期窗口是闭区间；不传日期就全量。
pub fn project_time_totals_impl(
    conn: &Connection,
    from: Option<&str>,
    to: Option<&str>,
) -> Result<Vec<ProjectTimeRow>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT p.id, p.name, p.color, COALESCE(SUM(l.duration_min), 0)
             FROM projects p
             LEFT JOIN actual_logs l
                    ON l.project_id = p.id
                   AND (?1 IS NULL OR l.date >= ?1)
                   AND (?2 IS NULL OR l.date <= ?2)
             GROUP BY p.id, p.name, p.color
             ORDER BY SUM(l.duration_min) DESC, p.id ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![from, to], |r| {
            Ok(ProjectTimeRow {
                project_id: r.get(0)?,
                project_name: r.get(1)?,
                color: r.get(2)?,
                duration_min: r.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn project_time_totals(
    state: State<'_, DbState>,
    from: Option<String>,
    to: Option<String>,
) -> Result<Vec<ProjectTimeRow>, String> {
    with_db(&state, |conn| {
        project_time_totals_impl(conn, from.as_deref(), to.as_deref())
    })
}
