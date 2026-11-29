//! 项目工作台：三层结构、任务筛选、项目记录的日期与归档、备份往返。

use rusqlite::Connection;
use sqlx::sqlite::SqlitePoolOptions;
use timequest_lib::{
    archive_project_record_impl, create_project_impl, create_project_record_impl,
    create_project_task_impl, delete_project_task_impl, export_json_impl,
    filter_project_tasks_impl, import_json_impl, list_project_records_impl,
    list_project_tasks_impl, update_project_record_impl, update_project_task_impl,
    CreateProjectPayload, CreateProjectTaskPayload, UpdateProjectTaskPayload,
};

async fn migrated_conn() -> Connection {
    let path = std::env::temp_dir().join(format!(
        "timequest-workbench-{}.db",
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

fn make_project(conn: &Connection, name: &str) -> i64 {
    create_project_impl(
        conn,
        CreateProjectPayload {
            name: name.into(),
            description: Some("TimeQuest 4.0.1 投产".into()),
            color: Some("#7c9cff".into()),
        },
    )
    .expect("create project")
    .id
}

fn make_task(conn: &Connection, project_id: i64, phase: i64, title: &str, owner: Option<&str>) -> i64 {
    create_project_task_impl(
        conn,
        CreateProjectTaskPayload {
            project_id,
            phase,
            title: title.into(),
            owner: owner.map(str::to_string),
            start_date: None,
            due_date: None,
        },
    )
    .expect("create task")
    .id
}

#[tokio::test]
async fn workbench_task_filters_by_status_owner_and_keyword() {
    let conn = migrated_conn().await;
    let project = make_project(&conn, "TimeQuest 4.0.1 投产");
    make_task(&conn, project, 1, "全量测试回归", Some("hao"));
    make_task(&conn, project, 1, "看板首屏状态修正", Some("lin"));
    make_task(&conn, project, 2, "项目工作台设计", None);

    let all = filter_project_tasks_impl(&conn, project, None, None, None).expect("list");
    assert_eq!(all.len(), 3);
    assert!(all.iter().any(|t| t.owner.as_deref() == Some("hao")));

    let in_progress = update_project_task_impl(
        &conn,
        all[1].id,
        UpdateProjectTaskPayload {
            phase: None,
            title: None,
            status: Some("in_progress".into()),
            owner: None,
            start_date: None,
            due_date: None,
        },
    )
    .expect("advance status");
    assert_eq!(in_progress.status, "in_progress");

    let by_status =
        filter_project_tasks_impl(&conn, project, Some("in_progress"), None, None).expect("filter");
    assert_eq!(by_status.len(), 1);
    assert_eq!(by_status[0].title, "看板首屏状态修正");

    let by_owner = filter_project_tasks_impl(&conn, project, None, Some("hao"), None).expect("filter");
    assert_eq!(by_owner.len(), 1);

    let unassigned = filter_project_tasks_impl(&conn, project, None, Some(""), None).expect("filter");
    assert_eq!(unassigned.len(), 1);
    assert_eq!(unassigned[0].title, "项目工作台设计");

    let by_keyword = filter_project_tasks_impl(&conn, project, None, None, Some("投产")).expect("filter");
    assert!(by_keyword.is_empty(), "任务标题关键字按标题匹配，不按项目名匹配");
    let by_keyword = filter_project_tasks_impl(&conn, project, None, None, Some("看板")).expect("filter");
    assert_eq!(by_keyword.len(), 1);

    assert!(
        filter_project_tasks_impl(&conn, project, Some("bad"), None, None).is_err(),
        "非法状态要拒绝"
    );
}

#[tokio::test]
async fn workbench_records_keep_date_content_and_archive_state() {
    let conn = migrated_conn().await;
    let project = make_project(&conn, "项目工作台验收");
    let task = make_task(&conn, project, 1, "投产测试", Some("hao"));

    let first = create_project_record_impl(
        &conn,
        task,
        "启动桌面端，跑通 101 个前端测试文件".into(),
        Some("2026-11-29".into()),
    )
    .expect("create record");
    assert_eq!(first.record_date, "2026-11-29");
    assert_eq!(first.task_title, "投产测试");
    assert_eq!(first.archived, 0);

    create_project_record_impl(
        &conn,
        task,
        "修复看板首屏瞬时完成文案".into(),
        Some("2026-11-26".into()),
    )
    .expect("create older record");

    let all = list_project_records_impl(&conn, project, false, None, None).expect("list");
    assert_eq!(all.len(), 2);
    assert_eq!(all[0].record_date, "2026-11-29", "按日期倒序");

    let window = list_project_records_impl(
        &conn,
        project,
        false,
        Some("2026-11-28"),
        Some("2026-11-30"),
    )
    .expect("window");
    assert_eq!(window.len(), 1);
    assert_eq!(window[0].id, first.id, "日期闭区间含两端");

    let edited = update_project_record_impl(
        &conn,
        first.id,
        "  启动桌面端，全量测试通过  ".into(),
        Some("2026-11-29".into()),
    )
    .expect("edit record");
    assert_eq!(edited.content, "启动桌面端，全量测试通过");

    let archived = archive_project_record_impl(&conn, first.id, true).expect("archive");
    assert_eq!(archived.archived, 1);
    let visible = list_project_records_impl(&conn, project, false, None, None).expect("list");
    assert_eq!(visible.len(), 1, "归档记录默认不出现");
    let with_archived = list_project_records_impl(&conn, project, true, None, None).expect("list");
    assert_eq!(with_archived.len(), 2, "打开开关可找回归档记录");

    archive_project_record_impl(&conn, first.id, false).expect("restore");
    let restored = list_project_records_impl(&conn, project, false, None, None).expect("list");
    assert_eq!(restored.len(), 2);
}

#[tokio::test]
async fn workbench_records_reject_bad_date_and_follow_task_deletion() {
    let conn = migrated_conn().await;
    let project = make_project(&conn, "边界检查");
    let task = make_task(&conn, project, 1, "日期校验", Some("hao"));

    let bad = create_project_record_impl(&conn, task, "日期写错".into(), Some("2026-1-1".into()));
    assert!(bad.is_err(), "非 YYYY-MM-DD 要拒绝");
    let empty = create_project_record_impl(&conn, task, "空日期".into(), Some("  ".into()))
        .expect("空串等同不填");
    assert_eq!(empty.record_date.len(), 10, "未填日期用创建日兜底");

    delete_project_task_impl(&conn, task).expect("delete task");
    let left = list_project_records_impl(&conn, project, true, None, None).expect("list");
    assert!(left.is_empty(), "删任务时记录随外键级联清除");
}

#[tokio::test]
async fn workbench_export_import_preserves_owner_date_and_archive() {
    let conn = migrated_conn().await;
    let project = make_project(&conn, "备份往返");
    let task = make_task(&conn, project, 1, "字段保真", Some("hao"));
    let record = create_project_record_impl(
        &conn,
        task,
        "已归档的一条记录".into(),
        Some("2026-11-20".into()),
    )
    .expect("create record");
    archive_project_record_impl(&conn, record.id, true).expect("archive");
    let json = export_json_impl(&conn).expect("export");

    let fresh = migrated_conn().await;
    import_json_impl(&fresh, &json).expect("import");

    let tasks = list_project_tasks_impl(&fresh, project).expect("tasks");
    assert_eq!(tasks[0].owner.as_deref(), Some("hao"), "负责人往返");
    let records = list_project_records_impl(&fresh, project, true, None, None).expect("records");
    assert_eq!(records.len(), 1);
    assert_eq!(records[0].record_date, "2026-11-20");
    assert_eq!(records[0].archived, 1, "归档状态往返");
}
