-- 项目工作台：任务负责人 + 项目记录（业务日期 / 归档）。
-- 备忘表沿用为「项目记录」：一条记录 = 某任务在某天发生的一次进展说明。

ALTER TABLE project_tasks ADD COLUMN owner TEXT;

ALTER TABLE project_task_notes ADD COLUMN record_date TEXT;
ALTER TABLE project_task_notes ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;

-- 老数据的记录没有业务日期，用创建日兜底，保证按日期筛选不漏。
UPDATE project_task_notes
   SET record_date = substr(created_at, 1, 10)
 WHERE record_date IS NULL;

CREATE INDEX IF NOT EXISTS idx_project_tasks_owner ON project_tasks(project_id, owner);
CREATE INDEX IF NOT EXISTS idx_project_task_notes_date ON project_task_notes(task_id, record_date, archived);
