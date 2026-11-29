-- 阶段任务的计划时间：总计划甘特图用它画「项目行」。
-- 老任务没有计划日期，两列留 NULL，工作台和总计划都不画条。
ALTER TABLE project_tasks ADD COLUMN start_date TEXT;
ALTER TABLE project_tasks ADD COLUMN due_date TEXT;
