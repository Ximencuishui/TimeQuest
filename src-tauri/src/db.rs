use rusqlite::{backup::Backup, backup::StepResult, Connection, OpenFlags};
use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, State};

pub struct DbState(pub Mutex<Connection>);

pub struct AppPrefs {
    pub close_to_tray: AtomicBool,
}

impl AppPrefs {
    pub fn new() -> Self {
        Self {
            close_to_tray: AtomicBool::new(true),
        }
    }

    pub fn set_close_to_tray(&self, v: bool) {
        self.close_to_tray.store(v, Ordering::Relaxed);
    }

    pub fn close_to_tray(&self) -> bool {
        self.close_to_tray.load(Ordering::Relaxed)
    }
}

pub fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("timequest.db"))
}

/// How many startup copies to leave in `appData/backups`.
pub const BACKUP_KEEP: usize = 7;

/// How many pre-import copies to leave next to `timequest.db`.
pub const IMPORT_BACKUP_KEEP: usize = 7;

/// Create a consistent snapshot of an existing `timequest.db` in `appData/backups`.
/// Missing database is a no-op. After the copy, only the newest [`BACKUP_KEEP`] files remain.
pub fn backup_db_file(db_path: &Path, now: chrono::DateTime<chrono::Local>) -> Result<(), String> {
    if !db_path.is_file() {
        return Ok(());
    }
    let parent = db_path
        .parent()
        .ok_or_else(|| "数据库路径没有父目录".to_string())?;
    let backups = parent.join("backups");
    std::fs::create_dir_all(&backups).map_err(|e| e.to_string())?;
    let dest = available_backup_path(&backups.join(backup_file_name(now)))?;
    backup_db_to(db_path, &dest)?;
    prune_backups(&backups, BACKUP_KEEP)
}

pub fn backup_file_name(now: chrono::DateTime<chrono::Local>) -> String {
    format!("timequest_{}.db", now.format("%Y%m%d_%H%M%S"))
}

/// Pick a free path without overwriting an earlier snapshot from the same second.
pub fn available_backup_path(path: &Path) -> Result<PathBuf, String> {
    if !path.exists() {
        return Ok(path.to_path_buf());
    }
    let parent = path
        .parent()
        .ok_or_else(|| "备份路径没有父目录".to_string())?;
    let stem = path
        .file_stem()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "备份文件名无效".to_string())?;
    let extension = path
        .extension()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "备份扩展名无效".to_string())?;
    for counter in 1..=1000 {
        let candidate = parent.join(format!("{stem}_{counter}.{extension}"));
        if !candidate.exists() {
            return Ok(candidate);
        }
    }
    Err("同一秒备份过多，无法创建新备份".to_string())
}

/// Back up through SQLite's Online Backup API so committed WAL pages are included.
/// The destination is built in a unique temp file, checked, then renamed into place.
pub fn backup_db_to(db_path: &Path, dest: &Path) -> Result<(), String> {
    if !db_path.is_file() {
        return Ok(());
    }
    if dest.exists() {
        return Err(format!("备份目标已存在: {}", dest.display()));
    }
    let parent = dest
        .parent()
        .ok_or_else(|| "备份路径没有父目录".to_string())?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let temp = dest.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let result = (|| -> Result<(), String> {
        let source = Connection::open_with_flags(db_path, OpenFlags::SQLITE_OPEN_READ_WRITE)
            .map_err(|e| format!("打开备份源数据库失败: {e}"))?;
        source
            .busy_timeout(Duration::from_secs(5))
            .map_err(|e| e.to_string())?;
        let mut target = Connection::open(&temp).map_err(|e| format!("创建临时备份失败: {e}"))?;
        target
            .busy_timeout(Duration::from_secs(5))
            .map_err(|e| e.to_string())?;
        {
            let backup = Backup::new(&source, &mut target)
                .map_err(|e| format!("初始化 SQLite 备份失败: {e}"))?;
            let deadline = Instant::now() + Duration::from_secs(10);
            loop {
                match backup.step(100).map_err(|e| e.to_string())? {
                    StepResult::Done => break,
                    StepResult::Busy | StepResult::Locked => {
                        if Instant::now() >= deadline {
                            return Err("备份源数据库持续繁忙，备份超时".to_string());
                        }
                        std::thread::sleep(Duration::from_millis(25));
                    }
                    StepResult::More => {}
                    _ => return Err("SQLite 返回未知备份状态".to_string()),
                }
            }
        }
        let check: String = target
            .query_row("PRAGMA quick_check", [], |row| row.get(0))
            .map_err(|e| format!("校验备份失败: {e}"))?;
        if check != "ok" {
            return Err(format!("备份完整性校验失败: {check}"));
        }
        drop(target);
        std::fs::rename(&temp, dest).map_err(|e| format!("保存备份失败: {e}"))?;
        Ok(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temp);
    }
    result
}

fn startup_backup_sort_key(path: &Path) -> Option<(String, u32)> {
    let name = path.file_name()?.to_str()?;
    let stamp = name.strip_prefix("timequest_")?.strip_suffix(".db")?;
    let (stamp, counter) = if stamp.len() == 15 {
        (stamp, 0)
    } else if stamp.len() > 16 && stamp.as_bytes()[15] == b'_' {
        let suffix = stamp.get(16..)?;
        if !suffix.bytes().all(|c| c.is_ascii_digit()) {
            return None;
        }
        (stamp.get(..15)?, suffix.parse().ok()?)
    } else {
        return None;
    };
    let bytes = stamp.as_bytes();
    if bytes.len() != 15
        || !bytes[..8].iter().all(|c| c.is_ascii_digit())
        || bytes[8] != b'_'
        || !bytes[9..].iter().all(|c| c.is_ascii_digit())
    {
        return None;
    }
    Some((stamp.to_string(), counter))
}

fn import_backup_sort_key(path: &Path) -> Option<(String, u32)> {
    let name = path.file_name()?.to_str()?;
    let stamp = name.strip_prefix("timequest.bak-")?.strip_suffix(".db")?;
    let (stamp, counter) = if stamp.len() == 14 {
        (stamp, 0)
    } else if stamp.len() > 15 && stamp.as_bytes()[14] == b'_' {
        let suffix = stamp.get(15..)?;
        if !suffix.bytes().all(|c| c.is_ascii_digit()) {
            return None;
        }
        (stamp.get(..14)?, suffix.parse().ok()?)
    } else {
        return None;
    };
    if stamp.len() != 14 || !stamp.bytes().all(|c| c.is_ascii_digit()) {
        return None;
    }
    Some((stamp.to_string(), counter))
}

fn prune_backup_files(
    dir: &Path,
    keep: usize,
    sort_key: fn(&Path) -> Option<(String, u32)>,
) -> Result<(), String> {
    let mut files: Vec<_> = std::fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| path.is_file())
        .filter_map(|path| sort_key(&path).map(|key| (key, path)))
        .collect();
    files.sort_by(|(left_key, left_path), (right_key, right_path)| {
        left_key
            .cmp(right_key)
            .then_with(|| left_path.cmp(right_path))
    });
    if files.len() <= keep {
        return Ok(());
    }
    let extra = files.len() - keep;
    for (_, path) in files.into_iter().take(extra) {
        std::fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn prune_backups(dir: &Path, keep: usize) -> Result<(), String> {
    prune_backup_files(dir, keep, startup_backup_sort_key)
}

pub fn prune_import_backups(dir: &Path, keep: usize) -> Result<(), String> {
    prune_backup_files(dir, keep, import_backup_sort_key)
}

pub fn open_db(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
        .map_err(|e| e.to_string())?;
    // Schema is owned by sqlx migrations. This bootstrap only fills gaps on older files.
    // It must not recreate schema_migrations; sqlx drops that legacy table.
    migrate(&conn)?;
    Ok(conn)
}

/// Open a sqlx pool against the same SQLite file and run `migrations/`.
pub async fn open_sqlx_pool(path: &Path) -> Result<SqlitePool, String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    // sqlx SQLite URL prefers forward slashes even on Windows
    let path_str = path.to_string_lossy().replace('\\', "/");
    let url = format!("sqlite:{path_str}?mode=rwc");
    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect(&url)
        .await
        .map_err(|e| e.to_string())?;
    sqlx::query("PRAGMA foreign_keys = ON;")
        .execute(&pool)
        .await
        .map_err(|e| e.to_string())?;
    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .map_err(|e| e.to_string())?;
    Ok(pool)
}

pub fn with_db<T>(
    state: &State<DbState>,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    f(&conn)
}

fn migrate(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS tasks (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          title         TEXT NOT NULL,
          type          TEXT NOT NULL CHECK(type IN ('main','side')),
          subject       TEXT,
          textbook      TEXT,
          unit_name     TEXT DEFAULT '课',
          total_units   INTEGER,
          total_rounds  INTEGER DEFAULT 1,
          current_round INTEGER DEFAULT 1,
          color         TEXT,
          archived      INTEGER DEFAULT 0,
          created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
        );

        CREATE TABLE IF NOT EXISTS task_sessions (
          id              INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id         INTEGER NOT NULL REFERENCES tasks(id),
          date            TEXT NOT NULL,
          start_time      TEXT NOT NULL,
          end_time        TEXT NOT NULL,
          round           INTEGER DEFAULT 1,
          status          TEXT NOT NULL DEFAULT 'planned'
                          CHECK(status IN ('planned','done','missed','rescheduled')),
          planned_units   INTEGER DEFAULT 0,
          actual_units    INTEGER DEFAULT 0,
          self_rating     INTEGER,
          self_note       TEXT,
          rescheduled_to  INTEGER REFERENCES task_sessions(id),
          xp_awarded      INTEGER DEFAULT 0,
          created_at      TEXT NOT NULL DEFAULT (datetime('now','localtime'))
        );

        CREATE TABLE IF NOT EXISTS actual_logs (
          id           INTEGER PRIMARY KEY AUTOINCREMENT,
          date         TEXT NOT NULL,
          start_at     TEXT,
          end_at       TEXT,
          duration_min INTEGER NOT NULL,
          subject      TEXT,
          method       TEXT,
          tag_type     TEXT NOT NULL DEFAULT 'study'
                       CHECK(tag_type IN ('study','sport','game','other')),
          session_id   INTEGER REFERENCES task_sessions(id),
          note         TEXT,
          created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime'))
        );

        CREATE TABLE IF NOT EXISTS notes (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          content    TEXT NOT NULL,
          color      TEXT NOT NULL DEFAULT 'yellow',
          pinned     INTEGER DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
        );

        -- 项目 / 工作记录。schema 权威在 migrations/，这里给只走 open_db 的路径兜底。
        CREATE TABLE IF NOT EXISTS projects (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          name        TEXT NOT NULL,
          description TEXT,
          color       TEXT,
          archived    INTEGER NOT NULL DEFAULT 0,
          created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
          updated_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
        );

        CREATE TABLE IF NOT EXISTS project_tasks (
          id           INTEGER PRIMARY KEY AUTOINCREMENT,
          project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          phase        INTEGER NOT NULL DEFAULT 1 CHECK(phase >= 1),
          title        TEXT NOT NULL,
          status       TEXT NOT NULL DEFAULT 'planned'
                       CHECK(status IN ('planned','in_progress','done')),
          created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime')),
          updated_at   TEXT NOT NULL DEFAULT (datetime('now','localtime')),
          completed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS project_task_notes (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id    INTEGER NOT NULL REFERENCES project_tasks(id) ON DELETE CASCADE,
          content    TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
        );

        CREATE TABLE IF NOT EXISTS user_stats (
          id               INTEGER PRIMARY KEY CHECK(id = 1),
          total_xp         INTEGER DEFAULT 0,
          current_level    INTEGER DEFAULT 1,
          current_streak   INTEGER DEFAULT 0,
          longest_streak   INTEGER DEFAULT 0,
          last_done_date   TEXT
        );

        CREATE TABLE IF NOT EXISTS achievements (
          id          TEXT PRIMARY KEY,
          name        TEXT NOT NULL,
          description TEXT
        );

        CREATE TABLE IF NOT EXISTS user_achievements (
          achievement_id TEXT PRIMARY KEY REFERENCES achievements(id),
          unlocked_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_date ON task_sessions(date);
        CREATE INDEX IF NOT EXISTS idx_sessions_task ON task_sessions(task_id);
        CREATE INDEX IF NOT EXISTS idx_logs_date ON actual_logs(date);
        CREATE INDEX IF NOT EXISTS idx_logs_session ON actual_logs(session_id);
        "#,
    )
    .map_err(|e| e.to_string())?;

    // 旧库补 deleted_at：sqlx 迁移已经加过列时这条会报「duplicate column」，
    // 忽略即可（列本来就存在，bootstrap 幂等）。
    let _ = conn.execute("ALTER TABLE tasks ADD COLUMN deleted_at TEXT", []);
    // 同理补工时归口两列和索引；只走 open_db 的库也能跑项目相关命令。
    let _ = conn.execute(
        "ALTER TABLE actual_logs ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE actual_logs ADD COLUMN project_task_id INTEGER REFERENCES project_tasks(id) ON DELETE SET NULL",
        [],
    );
    conn.execute_batch(
        "CREATE INDEX IF NOT EXISTS idx_project_tasks_project ON project_tasks(project_id);
         CREATE INDEX IF NOT EXISTS idx_project_task_notes_task ON project_task_notes(task_id);
         CREATE INDEX IF NOT EXISTS idx_logs_project ON actual_logs(project_id);
         CREATE INDEX IF NOT EXISTS idx_logs_project_task ON actual_logs(project_task_id);",
    )
    .map_err(|e| e.to_string())?;

    conn.execute_batch(
        r#"
        INSERT OR IGNORE INTO user_stats (id) VALUES (1);
        INSERT OR IGNORE INTO achievements (id, name, description) VALUES
          ('first_round', '首轮完成', '某主线任务当前轮进度达标'),
          ('comeback', '逆风翻盘', '改期后完成且自评≥4星'),
          ('balanced', '均衡发展', '一周内主线与副本均有完成'),
          ('streak_5', '持续在场', '连续5天有完成记录');
        "#,
    )
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::{Path, PathBuf};

    fn scratch_db(label: &str) -> PathBuf {
        let path =
            std::env::temp_dir().join(format!("timequest-{label}-{}.db", uuid::Uuid::new_v4()));
        remove_sqlite(&path);
        path
    }

    fn remove_sqlite(path: &Path) {
        let _ = std::fs::remove_file(path);
        let _ = std::fs::remove_file(format!("{}-wal", path.display()));
        let _ = std::fs::remove_file(format!("{}-shm", path.display()));
    }

    fn table_exists(conn: &Connection, name: &str) -> bool {
        conn.query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1",
            [name],
            |row| row.get::<_, i64>(0),
        )
        .unwrap()
            > 0
    }

    #[tokio::test]
    async fn open_db_does_not_recreate_legacy_schema_migrations() {
        let path = scratch_db("legacy-schema-migrations");
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(
                "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY);
                 INSERT INTO schema_migrations (version) VALUES (1);",
            )
            .unwrap();
        }

        let pool = open_sqlx_pool(&path).await.expect("sqlx migrate");
        pool.close().await;
        let conn = open_db(&path).expect("open_db");

        assert!(
            !table_exists(&conn, "schema_migrations"),
            "schema_migrations must stay dropped after the rusqlite bootstrap"
        );
        let stats: i64 = conn
            .query_row("SELECT COUNT(*) FROM user_stats WHERE id=1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(stats, 1);
        let achievements: i64 = conn
            .query_row("SELECT COUNT(*) FROM achievements", [], |row| row.get(0))
            .unwrap();
        assert_eq!(achievements, 4);

        drop(conn);
        remove_sqlite(&path);
    }

    fn local_stamp(
        y: i32,
        m: u32,
        d: u32,
        hh: u32,
        mm: u32,
        ss: u32,
    ) -> chrono::DateTime<chrono::Local> {
        chrono::TimeZone::with_ymd_and_hms(&chrono::Local, y, m, d, hh, mm, ss).unwrap()
    }

    #[test]
    fn startup_backup_copies_existing_db_and_keeps_seven() {
        let root = std::env::temp_dir().join(format!("timequest-backup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let db = root.join("timequest.db");
        {
            let conn = Connection::open(&db).unwrap();
            conn.execute_batch(
                "CREATE TABLE snapshot (value TEXT NOT NULL);
                 INSERT INTO snapshot (value) VALUES ('snapshot');",
            )
            .unwrap();
        }
        let backups = root.join("backups");
        for n in 1..=7 {
            std::fs::create_dir_all(&backups).unwrap();
            std::fs::write(
                backups.join(format!("timequest_2026110{n}_000000.db")),
                format!("old-{n}"),
            )
            .unwrap();
        }
        std::fs::write(backups.join("notes.txt"), b"leave-me").unwrap();

        let now = local_stamp(2026, 11, 6, 12, 59, 8);
        backup_db_file(&db, now).unwrap();

        let newest = backups.join(backup_file_name(now));
        let snapshot = Connection::open(&newest).unwrap();
        let value: String = snapshot
            .query_row("SELECT value FROM snapshot", [], |row| row.get(0))
            .unwrap();
        assert_eq!(value, "snapshot");
        assert_eq!(
            std::fs::read(backups.join("notes.txt")).unwrap(),
            b"leave-me"
        );
        assert!(!backups.join("timequest_20261101_000000.db").exists());

        let kept: Vec<_> = std::fs::read_dir(&backups)
            .unwrap()
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.starts_with("timequest_") && name.ends_with(".db"))
            .collect();
        assert_eq!(kept.len(), BACKUP_KEEP);
        assert!(kept
            .iter()
            .any(|name| name == "timequest_20261106_125908.db"));

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn startup_backup_includes_committed_wal_and_never_overwrites_same_second() {
        let root =
            std::env::temp_dir().join(format!("timequest-backup-wal-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let db = root.join("timequest.db");
        let source = Connection::open(&db).unwrap();
        source
            .execute_batch(
                "PRAGMA journal_mode = WAL;
                 PRAGMA wal_autocheckpoint = 0;
                 CREATE TABLE ledger (value INTEGER NOT NULL);
                 INSERT INTO ledger (value) VALUES (41);",
            )
            .unwrap();
        assert!(root.join("timequest.db-wal").is_file());

        let now = local_stamp(2026, 11, 6, 13, 0, 0);
        backup_db_file(&db, now).unwrap();
        source
            .execute("INSERT INTO ledger (value) VALUES (42)", [])
            .unwrap();
        backup_db_file(&db, now).unwrap();

        let backups = root.join("backups");
        let first = Connection::open(backups.join(backup_file_name(now))).unwrap();
        let first_sum: i64 = first
            .query_row("SELECT SUM(value) FROM ledger", [], |row| row.get(0))
            .unwrap();
        assert_eq!(
            first_sum, 41,
            "first snapshot must not change retroactively"
        );

        let second = Connection::open(backups.join("timequest_20261106_130000_1.db")).unwrap();
        let second_sum: i64 = second
            .query_row("SELECT SUM(value) FROM ledger", [], |row| row.get(0))
            .unwrap();
        assert_eq!(second_sum, 83, "committed WAL rows must be in the snapshot");

        drop(first);
        drop(second);
        drop(source);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn startup_backups_with_same_second_are_pruned_in_numeric_order() {
        let root =
            std::env::temp_dir().join(format!("timequest-backup-order-{}", uuid::Uuid::new_v4()));
        let backups = root.join("backups");
        std::fs::create_dir_all(&backups).unwrap();
        for counter in 0..=11 {
            let suffix = if counter == 0 {
                String::new()
            } else {
                format!("_{counter}")
            };
            std::fs::write(
                backups.join(format!("timequest_20261106_130000{suffix}.db")),
                b"backup",
            )
            .unwrap();
        }

        prune_backups(&backups, BACKUP_KEEP).unwrap();

        for counter in 0..=4 {
            let suffix = if counter == 0 {
                String::new()
            } else {
                format!("_{counter}")
            };
            assert!(!backups
                .join(format!("timequest_20261106_130000{suffix}.db"))
                .exists());
        }
        for counter in 5..=11 {
            assert!(backups
                .join(format!("timequest_20261106_130000_{counter}.db"))
                .exists());
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn import_backups_are_pruned_without_touching_other_files() {
        let root =
            std::env::temp_dir().join(format!("timequest-import-backup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        for n in 1..=8 {
            std::fs::write(
                root.join(format!("timequest.bak-2026110{n}120000.db")),
                b"backup",
            )
            .unwrap();
        }
        std::fs::write(root.join("notes.txt"), b"leave-me").unwrap();

        prune_import_backups(&root, IMPORT_BACKUP_KEEP).unwrap();

        let kept: Vec<_> = std::fs::read_dir(&root)
            .unwrap()
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.starts_with("timequest.bak-") && name.ends_with(".db"))
            .collect();
        assert_eq!(kept.len(), IMPORT_BACKUP_KEEP);
        assert!(!root.join("timequest.bak-20261101120000.db").exists());
        assert_eq!(std::fs::read(root.join("notes.txt")).unwrap(), b"leave-me");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn startup_backup_skips_when_db_is_missing() {
        let root =
            std::env::temp_dir().join(format!("timequest-backup-miss-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let db = root.join("timequest.db");
        backup_db_file(&db, local_stamp(2026, 11, 6, 8, 0, 0)).unwrap();
        assert!(!root.join("backups").exists());
        let _ = std::fs::remove_dir_all(&root);
    }
}
