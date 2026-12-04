//! 错题复习卡：按科目抽卡、选项驱动、当天幂等、导出导入往返。

use rusqlite::{params, Connection};
use sqlx::sqlite::SqlitePoolOptions;
use std::path::PathBuf;
use timequest_lib::{
    complete_mistake_review_impl, export_json_impl, import_json_impl,
    list_mistake_review_cards_impl, list_mistakes_impl, mistake_review_counts_impl,
    set_plugin_option_impl, MISTAKE_REVIEW_PLUGIN_ID,
};

async fn open_db() -> (PathBuf, Connection) {
    let path = std::env::temp_dir().join(format!(
        "timequest-review-{}.db",
        uuid::Uuid::new_v4()
    ));
    let path_str = path.to_string_lossy().replace('\\', "/");
    let url = format!("sqlite:{path_str}?mode=rwc");
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect(&url)
        .await
        .expect("connect");
    sqlx::migrate!("./migrations").run(&pool).await.expect("migrate");
    pool.close().await;

    let conn = Connection::open(&path).expect("open");
    conn.execute_batch("PRAGMA foreign_keys = ON;")
        .expect("pragma");
    (path, conn)
}

fn insert_mistake(conn: &Connection, subject: &str, title: &str, mastered: i64, created: &str) -> i64 {
    conn.execute(
        "INSERT INTO mistakes (subject, title, reason, correct_note, is_mastered, created_at, updated_at)
         VALUES (?1, ?2, '概念不清', '正确思路', ?3, ?4, ?4)",
        params![subject, title, mastered, created],
    )
    .expect("insert mistake");
    conn.last_insert_rowid()
}

fn set_option(conn: &Connection, key: &str, value: &str) {
    set_plugin_option_impl(conn, MISTAKE_REVIEW_PLUGIN_ID, key, value)
        .expect("set plugin option");
}

#[tokio::test]
async fn cards_respect_subject_daily_limit_and_only_pending() {
    let (_path, conn) = open_db().await;
    insert_mistake(&conn, "数学", "数学甲", 0, "2026-12-01 09:00:00");
    insert_mistake(&conn, "数学", "数学乙", 0, "2026-12-02 09:00:00");
    insert_mistake(&conn, "数学", "数学丙", 0, "2026-12-03 09:00:00");
    insert_mistake(&conn, "物理", "物理甲", 0, "2026-12-03 09:00:00");
    insert_mistake(&conn, "数学", "已订正", 1, "2026-12-04 09:00:00");

    set_option(&conn, "daily_cards", "2");
    set_option(&conn, "only_pending", "true");

    let all = list_mistake_review_cards_impl(&conn, None).expect("list all");
    assert_eq!(all.len(), 2, "每日上限应为 2");
    assert!(all.iter().all(|m| m.is_mastered == 0));
    assert_eq!(all[0].title, "物理甲", "最近创建的先抽（同日按 id 倒序）");

    let physics = list_mistake_review_cards_impl(&conn, Some("物理")).expect("list physics");
    assert_eq!(physics.len(), 1);
    assert_eq!(physics[0].subject, "物理");

    let counts = mistake_review_counts_impl(&conn).expect("counts");
    assert_eq!(counts.total, 4, "统计不受 daily_cards 上限影响");
    assert_eq!(counts.by_subject.len(), 2);

    set_option(&conn, "only_pending", "false");
    let all = list_mistake_review_cards_impl(&conn, None).expect("list all");
    assert!(
        all.iter().any(|m| m.is_mastered == 1),
        "关掉 only_pending 后已订正错题也能进卡组"
    );
}

#[tokio::test]
async fn completion_is_idempotent_within_one_local_day() {
    let (_path, conn) = open_db().await;
    let a = insert_mistake(&conn, "数学", "甲", 0, "2026-12-01 09:00:00");
    let _b = insert_mistake(&conn, "数学", "乙", 0, "2026-12-01 09:00:00");

    let counts = complete_mistake_review_impl(&conn, a).expect("complete");
    assert_eq!(counts.total, 1);

    let counts = complete_mistake_review_impl(&conn, a).expect("complete again");
    assert_eq!(counts.total, 1, "同一天重复点不该再减待复习数");

    let left: (i64, Option<String>) = conn
        .query_row("SELECT review_count, last_reviewed_at FROM mistakes WHERE id=?1", params![a], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .expect("row");
    assert_eq!(left.0, 1, "同日重复点不刷 review_count");
    assert!(left.1.is_some());

    conn.execute(
        "UPDATE mistakes SET last_reviewed_at='2026-12-01 08:00:00' WHERE id=?1",
        params![a],
    )
    .expect("backdate");
    let counts = mistake_review_counts_impl(&conn).expect("counts");
    assert_eq!(counts.total, 2, "昨天的卡今天重新到期");
}

#[tokio::test]
async fn bad_option_values_fall_back_without_errors() {
    let (_path, conn) = open_db().await;
    for i in 0..12 {
        insert_mistake(&conn, "数学", &format!("题{i}"), 0, "2026-12-01 09:00:00");
    }
    set_option(&conn, "daily_cards", "不是数字");
    let cards = list_mistake_review_cards_impl(&conn, None).expect("list");
    assert_eq!(cards.len(), 10, "坏值回落到默认 10 张");
}

#[tokio::test]
async fn export_import_keeps_review_state() {
    let (_path, conn) = open_db().await;
    let id = insert_mistake(&conn, "数学", "甲", 0, "2026-12-01 09:00:00");
    complete_mistake_review_impl(&conn, id).expect("complete");
    let json = export_json_impl(&conn).expect("export");
    assert!(json.contains("last_reviewed_at"));

    let (_path2, conn2) = open_db().await;
    import_json_impl(&conn2, &json).expect("import");
    let rows = list_mistakes_impl(&conn2).expect("list");
    let row = rows.iter().find(|m| m.id == id).expect("imported mistake");
    assert_eq!(row.review_count, 1);
    assert!(row.last_reviewed_at.is_some());
}
