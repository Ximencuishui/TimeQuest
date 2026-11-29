//! 项目 / 工作记录：CRUD、阶段任务、任务备忘、工时归口与汇总。

use chrono::Local;
use rusqlite::{params, Connection};
use sqlx::sqlite::{SqlitePool, SqlitePoolOptions};
use std::path::PathBuf;
use timequest_lib::{
    complete_session_impl, create_log_impl, create_project_impl, create_project_task_impl,
    create_task_note_impl, delete_project_impl, delete_project_task_impl, delete_task_note_impl,
    list_project_logs_impl, list_project_tasks_impl, list_projects_impl, list_task_notes_impl,
    project_time_totals_impl, update_project_impl, update_project_task_impl, CreateLogPayload,
    CreateProjectPayload, CreateProjectTaskPayload, UpdateProjectPayload, UpdateProjectTaskPayload,
};

async fn open_rusqlite_migrated() -> (PathBuf, Connection) {
    let path = std::env::temp_dir().join(format!(
        "timequest-projects-{}.db",
        uuid::Uuid::new_v4()
    ));
    let _ = std::fs::remove_file(&path);
    let path_str = path.to_string_lossy().replace('\\', "/");
    let url = format!("sqlite:{path_str}?mode=rwc");
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect(&url)
        .await
        .expect("connect temp sqlite");
    sqlx::query("PRAGMA foreign_keys = ON;")
        .execute(&pool)
        .await
        .expect("pragma");
    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .expect("migrate");
    pool.close().await;

    let conn = Connection::open(&path).expect("rusqlite open");
    conn.execute_batch("PRAGMA foreign_keys = ON;")
        .expect("pragma foreign_keys");
    (path, conn)
}

/// 同一个临时文件库上同时保留 sqlx 池（跑 complete_session_impl）和 rusqlite 连接（跑项目 impl）。
async fn open_pool_and_conn() -> (PathBuf, SqlitePool, Connection) {
    let path = std::env::temp_dir().join(format!(
        "timequest-projects-pair-{}.db",
        uuid::Uuid::new_v4()
    ));
    let _ = std::fs::remove_file(&path);
    let path_str = path.to_string_lossy().replace('\\', "/");
    let url = format!("sqlite:{path_str}?mode=rwc");
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect(&url)
        .await
        .expect("connect temp sqlite");
    sqlx::query("PRAGMA foreign_keys = ON;")
        .execute(&pool)
        .await
        .expect("pragma");
    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .expect("migrate");
    let conn = Connection::open(&path).expect("rusqlite open");
    conn.execute_batch("PRAGMA foreign_keys = ON;")
        .expect("pragma foreign_keys");
    (path, pool, conn)
}

fn make_project(conn: &Connection, name: &str) -> i64 {
    create_project_impl(
        conn,
        CreateProjectPayload {
            name: name.into(),
            description: Some("说明".into()),
            color: Some("#7c9cff".into()),
        },
    )
    .expect("create project")
    .id
}

fn make_task(conn: &Connection, project_id: i64, phase: i64, title: &str) -> i64 {
    create_project_task_impl(
        conn,
        CreateProjectTaskPayload {
            project_id,
            phase,
            title: title.into(),
            owner: None,
            start_date: None,
            due_date: None,
        },
    )
    .expect("create task")
    .id
}

fn log_time(conn: &Connection, date: &str, minutes: i64, project_id: i64, task_id: Option<i64>) {
    create_log_impl(
        conn,
        CreateLogPayload {
            date: date.into(),
            start_at: None,
            end_at: None,
            duration_min: Some(minutes),
            subject: None,
            method: None,
            tag_type: None,
            note: None,
            project_id: Some(project_id),
            project_task_id: task_id,
        },
    )
    .expect("create project log");
}

#[tokio::test]
async fn project_crud_aggregates_and_phase_tasks() {
    let (path, conn) = open_rusqlite_migrated().await;
    let project_id = make_project(&conn, "  个人网站重构  ");
    let t1 = make_task(&conn, project_id, 1, "需求梳理");
    let t2 = make_task(&conn, project_id, 2, "前端开发");

    log_time(&conn, "2026-11-20", 60, project_id, Some(t1));
    log_time(&conn, "2026-11-21", 90, project_id, Some(t2));
    log_time(&conn, "2026-11-22", 30, project_id, None);

    let projects = list_projects_impl(&conn, false).expect("list projects");
    let project = projects.iter().find(|p| p.id == project_id).expect("project");
    assert_eq!(project.name, "个人网站重构", "name is trimmed");
    assert_eq!(project.total_minutes, 180, "all project logs are summed");
    assert_eq!(project.task_count, 2);
    assert_eq!(project.done_task_count, 0);

    let tasks = list_project_tasks_impl(&conn, project_id).expect("list tasks");
    assert_eq!(tasks.len(), 2);
    assert_eq!(tasks[0].phase, 1, "tasks sorted by phase");
    assert_eq!(tasks[0].total_minutes, 60, "task time only counts its own logs");
    assert_eq!(tasks[1].total_minutes, 90);

    let updated = update_project_task_impl(
        &conn,
        t2,
        UpdateProjectTaskPayload {
            phase: None,
            title: None,
            status: Some("done".into()),
            owner: None,
            start_date: None,
            due_date: None,
        },
    )
    .expect("mark task done");
    assert_eq!(updated.status, "done");
    assert!(updated.completed_at.is_some(), "done stamps completed_at");

    let after = list_projects_impl(&conn, false).expect("list projects again");
    assert_eq!(
        after.iter().find(|p| p.id == project_id).unwrap().done_task_count,
        1,
        "done count follows task status"
    );

    let renamed = update_project_impl(
        &conn,
        project_id,
        UpdateProjectPayload {
            name: Some("站点改版".into()),
            description: Some("".into()),
            color: None,
            archived: Some(true),
        },
    )
    .expect("update project");
    assert_eq!(renamed.name, "站点改版");
    assert_eq!(renamed.description, None, "empty string clears description");
    assert_eq!(renamed.archived, 1);

    let active = list_projects_impl(&conn, false).expect("active only");
    assert!(!active.iter().any(|p| p.id == project_id), "archived hidden by default");
    let all = list_projects_impl(&conn, true).expect("include archived");
    assert!(all.iter().any(|p| p.id == project_id), "archived visible on request");

    let _ = std::fs::remove_file(&path);
}

#[tokio::test]
async fn task_notes_crud_and_project_delete_cascade() {
    let (path, conn) = open_rusqlite_migrated().await;
    let project_id = make_project(&conn, "项目 A");
    let task_id = make_task(&conn, project_id, 1, "任务 A");

    let note = create_task_note_impl(&conn, task_id, "  先确认接口字段  ".into())
        .expect("create note");
    assert_eq!(note.content, "先确认接口字段", "note content is trimmed");
    let notes = list_task_notes_impl(&conn, task_id).expect("list notes");
    assert_eq!(notes.len(), 1);

    delete_task_note_impl(&conn, note.id).expect("delete note");
    assert!(list_task_notes_impl(&conn, task_id).unwrap().is_empty());

    create_task_note_impl(&conn, task_id, "备忘一".into()).expect("note one");
    create_task_note_impl(&conn, task_id, "备忘二".into()).expect("note two");
    log_time(&conn, "2026-11-23", 45, project_id, Some(task_id));

    delete_project_task_impl(&conn, task_id).expect("delete task");
    assert!(list_project_tasks_impl(&conn, project_id).unwrap().is_empty());
    let note_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM project_task_notes WHERE task_id=?1",
            params![task_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(note_count, 0, "notes cascade with task");
    let log: (Option<i64>, Option<i64>) = conn
        .query_row(
            "SELECT project_id, project_task_id FROM actual_logs WHERE duration_min=45",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(log, (Some(project_id), None), "log survives, task ref cleared");

    delete_project_impl(&conn, project_id).expect("delete project");
    let log_after: (Option<i64>, Option<i64>) = conn
        .query_row(
            "SELECT project_id, project_task_id FROM actual_logs WHERE duration_min=45",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(log_after, (None, None), "log survives project delete, refs cleared");
    assert!(list_project_logs_impl(&conn, project_id).unwrap().is_empty());

    let _ = std::fs::remove_file(&path);
}

#[tokio::test]
async fn log_rejects_task_from_another_project() {
    let (path, conn) = open_rusqlite_migrated().await;
    let p1 = make_project(&conn, "项目一");
    let p2 = make_project(&conn, "项目二");
    let task_in_p2 = make_task(&conn, p2, 1, "二组的任务");

    let mismatched = create_log_impl(
        &conn,
        CreateLogPayload {
            date: "2026-11-24".into(),
            start_at: None,
            end_at: None,
            duration_min: Some(30),
            subject: None,
            method: None,
            tag_type: None,
            note: None,
            project_id: Some(p1),
            project_task_id: Some(task_in_p2),
        },
    );
    assert!(mismatched.is_err(), "task must belong to the given project");

    let missing_project = create_log_impl(
        &conn,
        CreateLogPayload {
            date: "2026-11-24".into(),
            start_at: None,
            end_at: None,
            duration_min: Some(30),
            subject: None,
            method: None,
            tag_type: None,
            note: None,
            project_id: None,
            project_task_id: Some(task_in_p2),
        },
    );
    assert!(missing_project.is_err(), "task ref requires a project ref");

    let logs: i64 = conn
        .query_row("SELECT COUNT(*) FROM actual_logs", [], |r| r.get(0))
        .unwrap();
    assert_eq!(logs, 0, "rejected logs are not written");

    let _ = std::fs::remove_file(&path);
}

#[tokio::test]
async fn project_time_totals_filter_by_inclusive_date_window() {
    let (path, conn) = open_rusqlite_migrated().await;
    let p1 = make_project(&conn, "项目一");
    let p2 = make_project(&conn, "项目二");

    log_time(&conn, "2026-11-01", 60, p1, None);
    log_time(&conn, "2026-11-05", 30, p1, None);
    log_time(&conn, "2026-11-10", 15, p2, None);

    let all = project_time_totals_impl(&conn, None, None).expect("all totals");
    assert_eq!(all.len(), 2, "projects with no logs still appear");
    let p1_total = all.iter().find(|r| r.project_id == p1).unwrap().duration_min;
    assert_eq!(p1_total, 90);

    let window = project_time_totals_impl(&conn, Some("2026-11-05"), Some("2026-11-10"))
        .expect("window totals");
    assert_eq!(
        window.iter().find(|r| r.project_id == p1).unwrap().duration_min,
        30,
        "from boundary included"
    );
    assert_eq!(
        window.iter().find(|r| r.project_id == p2).unwrap().duration_min,
        15,
        "to boundary included"
    );

    let empty = project_time_totals_impl(&conn, Some("2030-01-01"), Some("2030-01-31"))
        .expect("empty window totals");
    assert_eq!(empty.len(), 2);
    assert!(empty.iter().all(|r| r.duration_min == 0), "no division, zeros only");

    let _ = std::fs::remove_file(&path);
}

/// 高考完成路径写的工时不能被项目功能误算进去：它没有项目归口，也不该进任何项目汇总。
#[tokio::test]
async fn completed_session_logs_stay_out_of_project_totals() {
    let (path, pool, conn) = open_pool_and_conn().await;
    conn.execute(
        "INSERT INTO tasks (title, type) VALUES ('数学', 'main')",
        [],
    )
    .expect("insert task");
    let task_id = conn.last_insert_rowid();
    conn.execute(
        "INSERT INTO task_sessions (task_id, date, start_time, end_time, round, planned_units)
         VALUES (?1, '2026-11-29', '09:00', '10:00', 1, 3)",
        params![task_id],
    )
    .expect("insert session");
    let session_id = conn.last_insert_rowid();

    complete_session_impl(&pool, session_id, 3, Some(3), None, false, Local::now(), None)
        .await
        .expect("complete session");

    let ownership: (Option<i64>, Option<i64>) = conn
        .query_row(
            "SELECT project_id, project_task_id FROM actual_logs WHERE session_id=?1",
            params![session_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .expect("completion log exists");
    assert_eq!(ownership, (None, None), "study log carries no project ownership");

    make_project(&conn, "工作项目");
    let totals = project_time_totals_impl(&conn, None, None).expect("totals");
    assert_eq!(totals.len(), 1);
    assert_eq!(totals[0].duration_min, 0, "study log must not leak into project totals");

    let _ = std::fs::remove_file(&path);
}
