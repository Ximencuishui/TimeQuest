-- 项目 / 工作记录：项目 + 阶段任务 + 任务备忘。
-- 工时沿用 actual_logs.duration_min，只加 project_id / project_task_id 两列归口。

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

-- 工时流水挂到项目 / 阶段任务上。删项目 / 任务时保留流水，只清空归口。
ALTER TABLE actual_logs ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL;
ALTER TABLE actual_logs ADD COLUMN project_task_id INTEGER REFERENCES project_tasks(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_project_tasks_project ON project_tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_project_task_notes_task ON project_task_notes(task_id);
CREATE INDEX IF NOT EXISTS idx_logs_project ON actual_logs(project_id);
CREATE INDEX IF NOT EXISTS idx_logs_project_task ON actual_logs(project_task_id);
