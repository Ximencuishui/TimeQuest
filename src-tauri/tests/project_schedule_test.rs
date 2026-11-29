//! 阶段任务的计划时间：迁移默认值、严格校验、部分更新与备份往返。
//!
//! 这些日期只喂给总计划甘特图的项目行，不进 task_sessions / XP 闭环。

use rusqlite::{params, Connection};
use serde_json::Value;
use sqlx::sqlite::SqlitePoolOptions;
use timequest_lib::{
    create_project_impl, create_project_task_impl, export_json_impl, import_json_impl,
    list_project_tasks_impl, update_project_task_impl, CreateProjectPayload,
    CreateProjectTaskPayload, UpdateProjectTaskPayload,
};

async fn migrated_conn() -> Connection {
    let path = std::env::temp_dir().join(format!(
        "timequest-project-schedule-{}.db",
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
    conn
}

fn make_project(conn: &Connection) -> i64 {
    create_project_impl(
        conn,
        CreateProjectPayload {
            name: "排期验收".into(),
            description: None,
            color: None,
        },
    )
    .expect("create project")
    .id
}

fn create_payload(project_id: i64, start: Option<&str>, due: Option<&str>) -> CreateProjectTaskPayload {
    CreateProjectTaskPayload {
        project_id,
        phase: 1,
        title: "阶段任务".into(),
        owner: None,
        start_date: start.map(str::to_string),
        due_date: due.map(str::to_string),
    }
}

fn update_payload(start: Option<&str>, due: Option<&str>) -> UpdateProjectTaskPayload {
    UpdateProjectTaskPayload {
        phase: None,
        title: None,
        status: None,
        owner: None,
        start_date: start.map(str::to_string),
        due_date: due.map(str::to_string),
    }
}

#[tokio::test]
async fn project_task_dates_default_to_null_and_round_trip_through_create() {
    let conn = migrated_conn().await;
    let project = make_project(&conn);

    let undated = create_project_task_impl(&conn, create_payload(project, None, None))
        .expect("undated task");
    assert_eq!(undated.start_date, None);
    assert_eq!(undated.due_date, None);

    let dated = create_project_task_impl(
        &conn,
        create_payload(project, Some("2026-12-01"), Some("2026-12-05")),
    )
    .expect("dated task");
    assert_eq!(dated.start_date.as_deref(), Some("2026-12-01"));
    assert_eq!(dated.due_date.as_deref(), Some("2026-12-05"));

    let rows = list_project_tasks_impl(&conn, project).expect("list");
    assert_eq!(rows.len(), 2);
    // 迁移新增的两列对老库是 NULL，读取路径不能把它们当空串。
    let null_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM project_tasks WHERE start_date IS NULL AND due_date IS NULL",
            [],
            |r| r.get(0),
        )
        .expect("count null dates");
    assert_eq!(null_count, 1);
}

#[tokio::test]
async fn project_task_dates_reject_loose_format_and_inverted_range() {
    let conn = migrated_conn().await;
    let project = make_project(&conn);

    assert!(
        create_project_task_impl(&conn, create_payload(project, Some("2026-12-1"), None)).is_err(),
        "不补零的日期要拒绝"
    );
    assert!(
        create_project_task_impl(
            &conn,
            create_payload(project, Some("2026-12-09"), Some("2026-12-01")),
        )
        .is_err(),
        "开始晚于截止要拒绝"
    );
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM project_tasks", [], |r| r.get(0))
        .expect("count");
    assert_eq!(count, 0, "拒绝写入时不能留下半成品任务");
}

#[tokio::test]
async fn update_project_task_dates_keeps_the_other_side_and_allows_clear() {
    let conn = migrated_conn().await;
    let project = make_project(&conn);
    let task = create_project_task_impl(
        &conn,
        create_payload(project, Some("2026-12-01"), Some("2026-12-05")),
    )
    .expect("create");

    let changed_due = update_project_task_impl(
        &conn,
        task.id,
        update_payload(None, Some("2026-12-08")),
    )
    .expect("change due only");
    assert_eq!(changed_due.start_date.as_deref(), Some("2026-12-01"));
    assert_eq!(changed_due.due_date.as_deref(), Some("2026-12-08"));

    let cleared = update_project_task_impl(
        &conn,
        task.id,
        update_payload(Some(""), None),
    )
    .expect("clear start only");
    assert_eq!(cleared.start_date, None);
    assert_eq!(cleared.due_date.as_deref(), Some("2026-12-08"));

    // 只改 start 也要拿库里现有的 due 做倒挂校验。
    assert!(
        update_project_task_impl(
            &conn,
            task.id,
            update_payload(Some("2026-12-20"), None),
        )
        .is_err()
    );
    let after = list_project_tasks_impl(&conn, project).expect("list")[0].clone();
    assert_eq!(after.start_date, None, "校验失败不落库");
    assert_eq!(after.due_date.as_deref(), Some("2026-12-08"));
}

#[tokio::test]
async fn export_import_round_trip_preserves_project_task_dates() {
    let conn = migrated_conn().await;
    let project = make_project(&conn);
    let task = create_project_task_impl(
        &conn,
        create_payload(project, Some("2027-01-02"), Some("2027-01-09")),
    )
    .expect("create");

    let json = export_json_impl(&conn).expect("export");
    let parsed: Value = serde_json::from_str(&json).expect("parse export");
    let row = &parsed["project_tasks"][0];
    assert_eq!(row["start_date"].as_str(), Some("2027-01-02"));
    assert_eq!(row["due_date"].as_str(), Some("2027-01-09"));

    import_json_impl(&conn, &json).expect("import round-trip");
    let after = list_project_tasks_impl(&conn, project).expect("list")[0].clone();
    assert_eq!(after.id, task.id);
    assert_eq!(after.start_date.as_deref(), Some("2027-01-02"));
    assert_eq!(after.due_date.as_deref(), Some("2027-01-09"));
}

#[tokio::test]
async fn legacy_inverted_dates_do_not_block_status_only_updates() {
    let conn = migrated_conn().await;
    let project = make_project(&conn);
    // 导入路径不校验日期，老备份可能在库里留下倒挂数据。
    conn.execute(
        "INSERT INTO project_tasks (project_id, phase, title, status, start_date, due_date)
         VALUES (?1, 1, '历史倒挂', 'planned', '2026-12-09', '2026-12-01')",
        params![project],
    )
    .expect("seed inverted task");
    let id: i64 = conn
        .query_row("SELECT id FROM project_tasks", [], |r| r.get(0))
        .expect("task id");

    // 只改状态：日期没被触碰，不该被历史倒挂卡住。
    let changed = update_project_task_impl(
        &conn,
        id,
        UpdateProjectTaskPayload {
            phase: None,
            title: None,
            status: Some("in_progress".into()),
            owner: None,
            start_date: None,
            due_date: None,
        },
    )
    .expect("status only update");
    assert_eq!(changed.status, "in_progress");
    assert_eq!(changed.start_date.as_deref(), Some("2026-12-09"));
    assert_eq!(changed.due_date.as_deref(), Some("2026-12-01"));

    // 显式保存新日期时仍要拒绝倒挂。
    assert!(
        update_project_task_impl(
            &conn,
            id,
            update_payload(Some("2026-12-20"), Some("2026-12-10")),
        )
        .is_err(),
        "显式改日期时仍校验倒挂"
    );
}
