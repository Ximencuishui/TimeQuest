import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { backendErrorDetail } from "../lib/backendError";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api/tauri";
import { Modal } from "../components/Modal";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useUiStore } from "../store/ui";
import { useFilteredProjectTasks, useProjectRecords, useProjects } from "../hooks/useProjects";
import { todayStr } from "../lib/date";
import {
  formatMinutes,
  nextTaskStatus,
  PROJECT_COLORS,
  projectColor,
  TASK_STATUS_LABELS,
} from "../lib/projects";
import type { Project, ProjectRecord, ProjectTask } from "../types";

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "done"
      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
      : status === "in_progress"
        ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
        : "border-white/10 bg-white/5 text-ink-muted";
  return <span className={`rounded-full border px-2 py-0.5 text-xs ${cls}`}>{TASK_STATUS_LABELS[status] ?? status}</span>;
}

export function ProjectWorkbench() {
  const qc = useQueryClient();
  // 工作台直接调 api，不走 mutation hook；显式失效总计划甘特的缓存。
  const invalidatePlanProjectViews = () => {
    void qc.invalidateQueries({ queryKey: ["projectGanttRows"] });
    void qc.invalidateQueries({ queryKey: ["planProjectTasks"] });
  };
  const [includeArchived, setIncludeArchived] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [status, setStatus] = useState("");
  const [owner, setOwner] = useState("");
  const [keyword, setKeyword] = useState("");

  const [recordFrom, setRecordFrom] = useState("");
  const [recordTo, setRecordTo] = useState("");
  const [showArchivedRecords, setShowArchivedRecords] = useState(false);

  const [projectModal, setProjectModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectForm, setProjectForm] = useState({ name: "", description: "" });

  const [taskForm, setTaskForm] = useState({ phase: 1, title: "", owner: "", startDate: "", dueDate: "" });
  const [editingTask, setEditingTask] = useState<ProjectTask | null>(null);

  const [recordForm, setRecordForm] = useState({ taskId: 0, date: todayStr(), content: "" });
  const [editingRecord, setEditingRecord] = useState<ProjectRecord | null>(null);
  const [pendingDeleteTask, setPendingDeleteTask] = useState<ProjectTask | null>(null);
  const [pendingDeleteNote, setPendingDeleteNote] = useState<ProjectRecord | null>(null);
  const showNotice = useUiStore((s) => s.showNotice);

  const projectsQuery = useProjects(includeArchived);
  const projects = projectsQuery.data ?? [];
  const visibleProjects = useMemo(
    () => projects.filter((p) => p.name.toLowerCase().includes(projectSearch.trim().toLowerCase())),
    [projects, projectSearch],
  );

  useEffect(() => {
    if (selectedId === null && visibleProjects.length > 0) setSelectedId(visibleProjects[0].id);
  }, [selectedId, visibleProjects]);

  const projectId = selectedId ?? 0;
  const tasksQuery = useFilteredProjectTasks(projectId, {
    status: status || null,
    owner: owner === "__unassigned__" ? "" : owner || null,
    keyword: keyword || null,
  });
  const tasks = tasksQuery.data ?? [];
  const allTasksQuery = useFilteredProjectTasks(projectId, {});
  const recordsQuery = useProjectRecords(projectId, showArchivedRecords, recordFrom, recordTo);
  const records = recordsQuery.data ?? [];

  const owners = useMemo(
    () => Array.from(new Set((allTasksQuery.data ?? []).flatMap((t) => (t.owner ? [t.owner] : [])))).sort(),
    [allTasksQuery.data],
  );

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      showNotice("error", backendErrorDetail(e, "操作失败，请稍后再试。"));
    }
  };

  const openProjectForm = (project: Project | null) => {
    setEditingProject(project);
    setProjectForm({
      name: project?.name ?? "",
      description: project?.description ?? "",
    });
    setProjectModal(true);
  };

  const saveProject = async () => {
    await run(async () => {
      if (editingProject) {
        const updated = await api.updateProject(editingProject.id, {
          name: projectForm.name,
          description: projectForm.description,
        });
        setSelectedId(updated.id);
      } else {
        const created = await api.createProject({
          name: projectForm.name,
          description: projectForm.description,
          color: PROJECT_COLORS[0].value,
        });
        setSelectedId(created.id);
      }
      setProjectModal(false);
      invalidatePlanProjectViews();
    });
  };

  const saveTask = async () => {
    await run(async () => {
      if (editingTask) {
        await api.updateProjectTask(editingTask.id, {
          phase: taskForm.phase,
          title: taskForm.title,
          owner: taskForm.owner,
          startDate: taskForm.startDate,
          dueDate: taskForm.dueDate,
        });
      } else {
        const created = await api.createProjectTask({
          projectId,
          phase: taskForm.phase,
          title: taskForm.title,
          owner: taskForm.owner || null,
          startDate: taskForm.startDate || null,
          dueDate: taskForm.dueDate || null,
        });
        setRecordForm((f) => ({ ...f, taskId: created.id }));
      }
      setEditingTask(null);
      setTaskForm({ phase: 1, title: "", owner: "", startDate: "", dueDate: "" });
      invalidatePlanProjectViews();
    });
  };

  const saveRecord = async () => {
    await run(async () => {
      const taskId = editingRecord?.task_id ?? recordForm.taskId;
      if (!taskId) {
        showNotice("error", "请先选择任务");
        return;
      }
      if (editingRecord) {
        await api.updateProjectRecord(editingRecord.id, recordForm.content, recordForm.date);
        setEditingRecord(null);
      } else {
        await api.createProjectRecord(taskId, recordForm.content, recordForm.date);
      }
      setRecordForm((f) => ({ ...f, content: "" }));
    });
  };

  const selectedProject = projects.find((p) => p.id === projectId) ?? null;

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-5 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/projects" className="text-sm text-ink-muted hover:text-ink">
            ← 返回项目列表
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-ink">项目工作台</h1>
          <p className="mt-1 text-sm text-ink-muted">
            项目 → 阶段任务 → 项目记录，一屏推进。这里只记项目工时，不参与学习 XP 与达成率统计。
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => openProjectForm(null)}
            className="rounded-lg bg-accent px-4 py-2 text-sm text-white hover:opacity-90"
          >
            新建项目
          </button>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)_360px]">
        {/* 左：项目列表 */}
        <section className="rounded-2xl border border-white/5 bg-surface-2/80 p-4" aria-label="项目列表">
          <h2 className="mb-3 text-sm font-semibold text-ink">项目列表</h2>
          <input
            aria-label="搜索项目"
            value={projectSearch}
            onChange={(e) => setProjectSearch(e.target.value)}
            placeholder="搜索项目…"
            className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-sm text-ink"
          />
          <label className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            显示已归档项目
          </label>
          <div className="mt-3 space-y-2">
            {visibleProjects.length === 0 ? (
              <p className="py-6 text-center text-xs text-ink-muted">还没有项目，先新建一个</p>
            ) : (
              visibleProjects.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-xl border p-3 ${p.id === projectId ? "border-accent/60 bg-accent/10" : "border-white/5 bg-surface-3/60"}`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className="block w-full text-left text-sm text-ink"
                  >
                    <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: projectColor(p.color) }} />
                    {p.name}
                  </button>
                  <p className="mt-1 text-xs text-ink-muted">
                    {p.done_task_count}/{p.task_count} 任务 · {formatMinutes(p.total_minutes)}
                    {p.archived ? " · 已归档" : ""}
                  </p>
                  <div className="mt-2 flex gap-3 text-xs">
                    <button type="button" className="text-ink-muted hover:text-ink" onClick={() => openProjectForm(p)}>
                      编辑
                    </button>
                    <button
                      type="button"
                      className="text-ink-muted hover:text-rose-300"
                      onClick={() => run(async () => {
                        await api.updateProject(p.id, { archived: !p.archived });
                        await projectsQuery.refetch();
                      })}
                    >
                      {p.archived ? "恢复" : "归档"}
                    </button>
                    <button
                      type="button"
                      className="text-ink-muted hover:text-rose-300"
                      onClick={() => run(async () => {
                        await api.deleteProject(p.id);
                        setSelectedId(null);
                        await projectsQuery.refetch();
                      })}
                    >
                      删除
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 中：任务面板 */}
        <section className="rounded-2xl border border-white/5 bg-surface-2/80 p-4" aria-label="任务面板">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">
              任务面板{selectedProject ? ` · ${selectedProject.name}` : ""}
            </h2>
            <button
              type="button"
              className="rounded-lg bg-accent px-3 py-1.5 text-xs text-white"
              onClick={() => {
                setEditingTask(null);
                setTaskForm({ phase: 1, title: "", owner: "", startDate: "", dueDate: "" });
              }}
            >
              新建任务
            </button>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <select
              aria-label="按状态筛选"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            >
              <option value="">全部状态</option>
              {Object.entries(TASK_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <select
              aria-label="按负责人筛选"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              className="rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            >
              <option value="">全部负责人</option>
              <option value="__unassigned__">未分配</option>
              {owners.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <input
              aria-label="搜索任务标题"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索任务标题…"
              className="rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            />
          </div>

          <div className="mt-3 space-y-2">
            {tasks.length === 0 ? (
              <p className="py-8 text-center text-xs text-ink-muted">当前筛选下没有任务</p>
            ) : (
              tasks.map((task) => (
                <div key={task.id} className="rounded-xl border border-white/5 bg-surface-3/60 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm text-ink">阶段 {task.phase} · {task.title}</p>
                      <p className="mt-1 text-xs text-ink-muted">
                        负责人：{task.owner || "未分配"} · {task.note_count} 条记录 · {formatMinutes(task.total_minutes)}
                      </p>
                      {task.start_date || task.due_date ? (
                        <p className="mt-1 text-[11px] text-violet-300/80">
                          计划：{task.start_date ?? "—"} → {task.due_date ?? "—"}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      aria-label={`更新状态：${task.title}`}
                      onClick={() => run(async () => {
                        await api.updateProjectTask(task.id, { status: nextTaskStatus(task.status) });
                        await tasksQuery.refetch();
                        invalidatePlanProjectViews();
                      })}
                    >
                      <StatusBadge status={task.status} />
                    </button>
                  </div>
                  <div className="mt-2 flex gap-3 text-xs">
                    <button type="button" className="text-ink-muted hover:text-ink" onClick={() => {
                      setEditingTask(task);
                      setTaskForm({
                        phase: task.phase,
                        title: task.title,
                        owner: task.owner ?? "",
                        startDate: task.start_date ?? "",
                        dueDate: task.due_date ?? "",
                      });
                    }}>编辑</button>
                    <button type="button" className="text-ink-muted hover:text-ink" onClick={() => {
                      setRecordForm((f) => ({ ...f, taskId: task.id }));
                    }}>为此任务记一条</button>
                    <button type="button" className="text-ink-muted hover:text-rose-300" onClick={() => setPendingDeleteTask(task)}>删除</button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-4 grid gap-2 rounded-xl border border-white/5 bg-surface-3/40 p-3 sm:grid-cols-2 lg:grid-cols-[64px_1fr_100px_140px_140px_auto]" aria-label="任务表单">
            <input
              aria-label="阶段"
              type="number"
              min={1}
              value={taskForm.phase}
              onChange={(e) => setTaskForm((f) => ({ ...f, phase: Number(e.target.value) }))}
              className="rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            />
            <input
              aria-label="任务标题"
              value={taskForm.title}
              onChange={(e) => setTaskForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="任务标题"
              className="rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            />
            <input
              aria-label="负责人"
              value={taskForm.owner}
              onChange={(e) => setTaskForm((f) => ({ ...f, owner: e.target.value }))}
              placeholder="负责人"
              className="rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            />
            <input
              aria-label="计划开始日期"
              type="date"
              value={taskForm.startDate}
              onChange={(e) => setTaskForm((f) => ({ ...f, startDate: e.target.value }))}
              className="rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            />
            <input
              aria-label="计划截止日期"
              type="date"
              value={taskForm.dueDate}
              onChange={(e) => setTaskForm((f) => ({ ...f, dueDate: e.target.value }))}
              className="rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            />
            <button type="button" onClick={saveTask} className="rounded-lg bg-accent px-3 py-2 text-sm text-white">
              {editingTask ? "保存任务" : "添加任务"}
            </button>
          </div>
        </section>

        {/* 右：记录详情 */}
        <section className="rounded-2xl border border-white/5 bg-surface-2/80 p-4" aria-label="记录详情">
          <h2 className="text-sm font-semibold text-ink">记录详情</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <input
              aria-label="记录起始日期"
              type="date"
              value={recordFrom}
              onChange={(e) => setRecordFrom(e.target.value)}
              className="rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-xs text-ink"
            />
            <input
              aria-label="记录结束日期"
              type="date"
              value={recordTo}
              onChange={(e) => setRecordTo(e.target.value)}
              className="rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-xs text-ink"
            />
          </div>
          <label className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
            <input
              type="checkbox"
              checked={showArchivedRecords}
              onChange={(e) => setShowArchivedRecords(e.target.checked)}
            />
            包含归档记录
          </label>

          <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {records.length === 0 ? (
              <p className="py-8 text-center text-xs text-ink-muted">这个时间窗里还没有记录</p>
            ) : (
              records.map((record) => (
                <article key={record.id} className="rounded-xl border border-white/5 bg-surface-3/60 p-3">
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>{record.record_date} · {record.task_title}</span>
                    {record.archived ? <span className="text-amber-300">已归档</span> : null}
                  </div>
                  <p className="mt-1 text-sm text-ink">{record.content}</p>
                  <div className="mt-2 flex gap-3 text-xs">
                    <button type="button" className="text-ink-muted hover:text-ink" onClick={() => {
                      setEditingRecord(record);
                      setRecordForm({ taskId: record.task_id, date: record.record_date, content: record.content });
                    }}>编辑</button>
                    <button
                      type="button"
                      aria-label={`归档记录：${record.content.slice(0, 8)}`}
                      className="text-ink-muted hover:text-amber-300"
                      onClick={() => run(async () => {
                        await api.archiveProjectRecord(record.id, !record.archived);
                        await recordsQuery.refetch();
                      })}
                    >
                      {record.archived ? "恢复" : "归档"}
                    </button>
                    <button type="button" className="text-ink-muted hover:text-rose-300" onClick={() => setPendingDeleteNote(record)}>删除</button>
                  </div>
                </article>
              ))
            )}
          </div>

          <div className="mt-4 space-y-2 rounded-xl border border-white/5 bg-surface-3/40 p-3" aria-label="记录表单">
            <select
              aria-label="记录所属任务"
              value={recordForm.taskId}
              onChange={(e) => setRecordForm((f) => ({ ...f, taskId: Number(e.target.value) }))}
              className="w-full rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            >
              <option value={0}>选择任务…</option>
              {(allTasksQuery.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
            <input
              aria-label="记录日期"
              type="date"
              value={recordForm.date}
              onChange={(e) => setRecordForm((f) => ({ ...f, date: e.target.value }))}
              className="w-full rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            />
            <textarea
              aria-label="记录内容"
              value={recordForm.content}
              onChange={(e) => setRecordForm((f) => ({ ...f, content: e.target.value }))}
              placeholder="写下这次推进做了什么…"
              rows={3}
              className="w-full rounded-lg border border-white/10 bg-surface-3 px-2 py-2 text-sm text-ink"
            />
            <button type="button" onClick={saveRecord} className="w-full rounded-lg bg-accent px-3 py-2 text-sm text-white">
              {editingRecord ? "保存记录" : "添加记录"}
            </button>
          </div>
        </section>
      </div>

      <Modal
        open={projectModal}
        title={editingProject ? "编辑项目" : "新建项目"}
        onClose={() => setProjectModal(false)}
      >
        <div className="space-y-3">
          <label className="block text-sm text-ink-muted">
            项目名称
            <input
              aria-label="项目名称"
              value={projectForm.name}
              onChange={(e) => setProjectForm((f) => ({ ...f, name: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
            />
          </label>
          <label className="block text-sm text-ink-muted">
            项目说明
            <textarea
              aria-label="项目说明"
              value={projectForm.description}
              onChange={(e) => setProjectForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
              className="mt-1 w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="rounded-lg border border-white/10 px-3 py-2 text-sm text-ink-muted" onClick={() => setProjectModal(false)}>
              取消
            </button>
            <button type="button" className="rounded-lg bg-accent px-4 py-2 text-sm text-white" onClick={saveProject}>
              保存
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={pendingDeleteTask != null}
        title="彻底删除这个阶段任务？"
        description={`「${pendingDeleteTask?.title ?? ""}」的备忘会一起删除，工时记录保留。`}
        confirmLabel="彻底删除"
        tone="danger"
        onConfirm={() => {
          if (pendingDeleteTask) {
            void run(async () => {
              await api.deleteProjectTask(pendingDeleteTask.id);
              await tasksQuery.refetch();
              invalidatePlanProjectViews();
            });
          }
          setPendingDeleteTask(null);
        }}
        onClose={() => setPendingDeleteTask(null)}
      />

      <ConfirmDialog
        open={pendingDeleteNote != null}
        title="彻底删除这条项目记录？"
        description={`「${pendingDeleteNote?.content.slice(0, 40) ?? ""}」会被永久删除，无法恢复。`}
        confirmLabel="彻底删除"
        tone="danger"
        onConfirm={() => {
          if (pendingDeleteNote) {
            void run(async () => {
              await api.deleteTaskNote(pendingDeleteNote.id);
              await recordsQuery.refetch();
            });
          }
          setPendingDeleteNote(null);
        }}
        onClose={() => setPendingDeleteNote(null)}
      />
    </div>
  );
}
