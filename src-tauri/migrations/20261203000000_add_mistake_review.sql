-- 错题复习卡：复习状态直接挂在错题行上，不新增表，导出/导入沿用 mistakes 顶层键。
-- `last_reviewed_at` 是最近一次复习完成的本地时间；NULL 表示还没复习过。
-- `review_count` 是累计复习次数，只由 complete_mistake_review 递增。
ALTER TABLE mistakes ADD COLUMN last_reviewed_at TEXT;
ALTER TABLE mistakes ADD COLUMN review_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_mistakes_review_due
  ON mistakes(last_reviewed_at, subject);
