import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Modal } from "../components/Modal";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { LoadingState } from "../components/StateViews";
import { useProjectMutations, useProjectTimeTotals, useProjects } from "../hooks/useProjects";
import { DEFAULT_PROJECT_COLOR, formatMinutes, PROJECT_COLORS, projectColor } from "../lib/projects";
import type { Project } from "../types";

type FormState = {
  name: string;
  description: string;
  color: string;
};

const EMPTY_FORM: FormState = {
  name: "",
  description: "",
  color: DEFAULT_PROJECT_COLOR,
};

export function Projects() {
  const [includeArchived, setIncludeArchived] = useState(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Project | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);

  const { data: projects = [], isLoading } = useProjects(includeArchived);
  const { data: totals = [] } = useProjectTimeTotals();
  const { create, update, remove } = useProjectMutations();

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(keyword) ||
        (p.description ?? "").toLowerCase().includes(keyword),
    );
  }, [projects, query]);

  const grandTotal = totals.reduce((sum, row) => sum + row.duration_min, 0);
  const activeCount = projects.filter((p) => !p.archived).length;
  const doneTasks = projects.reduce((sum, p) => sum + p.done_task_count, 0);
  const allTasks = projects.reduce((sum, p) => sum + p.task_count, 0);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (project: Project) => {
    setEditing(project);
    setForm({
      name: project.name,
      description: project.description ?? "",
      color: projectColor(project.color),
    });
    setFormOpen(true);
  };

  const save = async () => {
    const name = form.name.trim();
    if (!name) return;
    const payload = {
      name,
      description: form.description.trim(),
      color: form.color,
    };
    if (editing) {
      await update.mutateAsync({ id: editing.id, payload });
    } else {
      await create.mutateAsync(payload);
    }
    setFormOpen(false);
  };

  const confirmDelete = (project: Project) => setPendingDelete(project);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-ink">项目 / 工作记录</h1>
          <p className="mt-1 text-sm text-ink-muted">
            按项目归口工时、拆阶段任务。这里的工时只计入项目统计，
            不影响学习 XP 与计划达成率。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/projects/workbench"
            className="rounded-lg border border-white/15 px-4 py-2 text-sm text-ink-muted hover:bg-white/5 hover:text-ink"
          >
            打开工作台
          </Link>
          <button
            type="button"
            className="rounded-lg bg-accent px-4 py-2 text-sm text-white hover:opacity-90"
            onClick={openCreate}
          >
            新建项目
          </button>
        </div>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <SummaryCard label="累计投入" value={formatMinutes(grandTotal)} hint="所有项目的工时合计" />
        <SummaryCard
          label="进行中的项目"
          value={`${activeCount} 个`}
          hint={includeArchived ? `其中已归档 ${projects.length - activeCount} 个` : "归档项目不在此列"}
        />
        <SummaryCard label="阶段任务" value={`${doneTasks} / ${allTasks}`} hint="已完成 / 全部" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          className="w-64 rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-sm text-ink placeholder:text-ink-muted"
          placeholder="搜索项目名或说明…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="搜索项目"
        />
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-muted">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
          />
          显示已归档
        </label>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-surface-2/60 p-10 text-center">
          <p className="text-ink">{query ? "没有匹配的项目。" : "还没有项目。"}</p>
          <p className="mt-1 text-sm text-ink-muted">
            {query ? "换个关键词试试。" : "点右上角「新建项目」，开始记录你的第一件工作。"}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onEdit={() => openEdit(project)}
              onArchive={() =>
                update.mutate({ id: project.id, payload: { archived: !project.archived } })
              }
              onDelete={() => confirmDelete(project)}
            />
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        title={editing ? "编辑项目" : "新建项目"}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="rounded-lg border border-white/10 px-4 py-2 text-sm text-ink-muted hover:bg-white/5"
              onClick={() => setFormOpen(false)}
            >
              取消
            </button>
            <button
              type="button"
              className="rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-50"
              disabled={!form.name.trim() || create.isPending || update.isPending}
              onClick={save}
            >
              保存
            </button>
          </>
        }
      >
        <label className="mb-3 block text-sm">
          <span className="mb-1 block text-ink-muted">项目名称</span>
          <input
            className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="例如：个人网站重构"
            autoFocus
          />
        </label>
        <label className="mb-4 block text-sm">
          <span className="mb-1 block text-ink-muted">说明（可选）</span>
          <textarea
            className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="这个项目要解决什么？"
          />
        </label>
        <div className="text-sm">
          <span className="mb-2 block text-ink-muted">主题色</span>
          <div className="flex gap-2">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-label={c.label}
                title={c.label}
                className={`h-8 w-8 rounded-full border-2 ${
                  form.color === c.value ? "border-white" : "border-transparent"
                }`}
                style={{ backgroundColor: c.value }}
                onClick={() => setForm({ ...form, color: c.value })}
              />
            ))}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={pendingDelete != null}
        title="彻底删除项目？"
        description={`「${pendingDelete?.name ?? ""}」的阶段任务与备忘会一起删除，工时记录会保留。`}
        confirmLabel="彻底删除"
        tone="danger"
        onConfirm={() => {
          if (pendingDelete) remove.mutate(pendingDelete.id);
          setPendingDelete(null);
        }}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}

function SummaryCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-white/5 bg-surface-2/80 p-4">
      <div className="text-xs text-ink-muted">{label}</div>
      <div className="mt-1 font-display text-2xl text-ink">{value}</div>
      <div className="mt-1 text-xs text-ink-muted">{hint}</div>
    </div>
  );
}

function ProjectCard({
  project,
  onEdit,
  onArchive,
  onDelete,
}: {
  project: Project;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const color = projectColor(project.color);
  const percent = project.task_count
    ? Math.round((project.done_task_count / project.task_count) * 100)
    : 0;

  return (
    <article className="relative overflow-hidden rounded-2xl border border-white/5 bg-surface-2/80 p-4">
      <div className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: color }} />
      <div className="flex items-start justify-between gap-2">
        <Link
          to={`/projects/${project.id}`}
          className="font-display text-lg text-ink hover:text-accent-soft"
        >
          {project.name}
        </Link>
        {project.archived ? (
          <span className="rounded-full bg-white/5 px-2 py-0.5 text-xs text-ink-muted">已归档</span>
        ) : null}
      </div>
      <p className="mt-1 line-clamp-2 min-h-10 text-sm text-ink-muted">
        {project.description || "暂无说明"}
      </p>

      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="text-ink">⏱ {formatMinutes(project.total_minutes)}</span>
        <span className="text-ink-muted">
          {project.done_task_count}/{project.task_count} 任务
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/5">
        <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
      </div>

      <div className="mt-4 flex gap-3 text-xs text-ink-muted">
        <Link to={`/projects/${project.id}`} className="hover:text-ink">
          打开 →
        </Link>
        <button type="button" className="hover:text-ink" onClick={onEdit}>
          编辑
        </button>
        <button type="button" className="hover:text-ink" onClick={onArchive}>
          {project.archived ? "恢复" : "归档"}
        </button>
        <button type="button" className="hover:text-rose-300" onClick={onDelete}>
          删除
        </button>
      </div>
    </article>
  );
}
