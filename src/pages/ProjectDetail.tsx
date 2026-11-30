import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DateField } from "../components/DateField";
import { Modal } from "../components/Modal";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { LoadingState } from "../components/StateViews";
import { backendErrorDetail } from "../lib/backendError";
import {
  useProjectLogs,
  useProjectMutations,
  useProjectTaskMutations,
  useProjectTasks,
  useProjects,
  useTaskNoteMutations,
  useTaskNotes,
  useWorkLogMutations,
} from "../hooks/useProjects";
import { todayStr } from "../lib/date";
import {
  formatMinutes,
  nextTaskStatus,
  projectColor,
  TASK_STATUS_LABELS,
} from "../lib/projects";
import type { ProjectTask } from "../types";

export function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const projectId = Number(id);

  const { data: projects = [], isLoading: projectsLoading } = useProjects(true);
  const project = projects.find((p) => p.id === projectId);
  const { data: tasks = [], isLoading } = useProjectTasks(projectId);
  const { data: logs = [] } = useProjectLogs(projectId);
  const taskMutations = useProjectTaskMutations(projectId);
  const logMutation = useWorkLogMutations();
  const projectMutations = useProjectMutations();

  const [phaseDraft, setPhaseDraft] = useState("");
  const [titleDraft, setTitleDraft] = useState("");
  const [openNotesFor, setOpenNotesFor] = useState<number | null>(null);
  const [editingTask, setEditingTask] = useState<ProjectTask | null>(null);
  const [editPhase, setEditPhase] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [pendingDeleteTask, setPendingDeleteTask] = useState<ProjectTask | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");

  const [logDate, setLogDate] = useState(todayStr());
  const [logMinutes, setLogMinutes] = useState("");
  const [logTaskId, setLogTaskId] = useState("");
  const [logNoteText, setLogNoteText] = useState("");

  const grouped = useMemo(() => {
    const map = new Map<number, ProjectTask[]>();
    for (const task of tasks) {
      const list = map.get(task.phase) ?? [];
      list.push(task);
      map.set(task.phase, list);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [tasks]);

  const nextPhase = tasks.length ? Math.max(...tasks.map((t) => t.phase)) + 1 : 1;
  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  if (!Number.isFinite(projectId) || projectId <= 0) {
    return <p className="text-ink-muted">项目不存在。</p>;
  }
  if (!project && !projectsLoading) {
    return <p className="text-ink-muted">项目不存在或已被删除。</p>;
  }

  const addTask = async () => {
    const title = titleDraft.trim();
    if (!title) return;
    const phase = phaseDraft.trim() ? Number(phaseDraft) : nextPhase;
    if (!Number.isFinite(phase) || phase < 1) return;
    await taskMutations.create.mutateAsync({ phase: Math.floor(phase), title });
    setTitleDraft("");
    setPhaseDraft("");
  };

  const openTaskEdit = (task: ProjectTask) => {
    setEditingTask(task);
    setEditPhase(String(task.phase));
    setEditTitle(task.title);
  };

  const saveTaskEdit = async () => {
    if (!editingTask) return;
    const phase = Number(editPhase);
    const title = editTitle.trim();
    if (!Number.isFinite(phase) || phase < 1 || !title) return;
    await taskMutations.update.mutateAsync({
      id: editingTask.id,
      payload: { phase: Math.floor(phase), title },
    });
    setEditingTask(null);
  };

  const deleteTask = (task: ProjectTask) => setPendingDeleteTask(task);

  const saveLog = async () => {
    const minutes = Number(logMinutes);
    if (!logDate || !Number.isFinite(minutes) || minutes <= 0) return;
    await logMutation.mutateAsync({
      date: logDate,
      durationMin: Math.round(minutes),
      note: logNoteText.trim() || null,
      projectId,
      projectTaskId: logTaskId ? Number(logTaskId) : null,
    });
    setLogMinutes("");
    setLogNoteText("");
  };

  const openRename = () => {
    setRenameDraft(project?.name ?? "");
    setRenameOpen(true);
  };

  const saveProjectName = () => {
    const name = renameDraft.trim();
    if (!project || !name || name === project.name) {
      setRenameOpen(false);
      return;
    }
    projectMutations.update.mutate({ id: project.id, payload: { name } });
    setRenameOpen(false);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <Link to="/projects" className="text-sm text-ink-muted hover:text-ink">
        ← 返回项目列表
      </Link>

      <div className="mb-6 mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className="mt-2 h-8 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: projectColor(project?.color) }}
          />
          <div>
            <h1 className="font-display text-2xl text-ink">{project?.name ?? "加载中…"}</h1>
            <p className="mt-1 text-sm text-ink-muted">{project?.description || "暂无说明"}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="font-display text-xl text-ink">
              {formatMinutes(project?.total_minutes ?? 0)}
            </div>
            <div className="text-xs text-ink-muted">项目累计工时</div>
          </div>
          {project ? (
            <button
              type="button"
              className="rounded-lg border border-white/10 px-3 py-2 text-sm text-ink-muted hover:bg-white/5"
              onClick={openRename}
            >
              改名
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <h2 className="mb-3 font-display text-lg text-ink">阶段任务</h2>

          <div className="mb-5 rounded-2xl border border-white/5 bg-surface-2/80 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="w-24 text-sm">
                <span className="mb-1 block text-ink-muted">阶段</span>
                <input
                  type="number"
                  min={1}
                  className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
                  value={phaseDraft}
                  onChange={(e) => setPhaseDraft(e.target.value)}
                  placeholder={String(nextPhase)}
                />
              </label>
              <label className="min-w-52 flex-1 text-sm">
                <span className="mb-1 block text-ink-muted">任务标题</span>
                <input
                  className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void addTask()}
                  placeholder="例如：完成需求评审"
                />
              </label>
              <button
                type="button"
                className="rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-50"
                disabled={!titleDraft.trim() || taskMutations.create.isPending}
                onClick={addTask}
              >
                添加任务
              </button>
            </div>
          </div>

          {isLoading ? (
            <LoadingState />
          ) : grouped.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-ink-muted">
              还没有阶段任务。按阶段把项目拆成几件可执行的事吧。
            </p>
          ) : (
            <div className="space-y-6">
              {grouped.map(([phase, phaseTasks]) => (
                <div key={phase}>
                  <h3 className="mb-2 text-sm font-medium text-ink-muted">
                    第 {phase} 阶段 · {phaseTasks.length} 项
                  </h3>
                  <div className="space-y-2">
                    {phaseTasks.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        notesOpen={openNotesFor === task.id}
                        onToggleNotes={() =>
                          setOpenNotesFor((prev) => (prev === task.id ? null : task.id))
                        }
                        onCycleStatus={() =>
                          taskMutations.update.mutate({
                            id: task.id,
                            payload: { status: nextTaskStatus(task.status) },
                          })
                        }
                        onEdit={() => openTaskEdit(task)}
                        onDelete={() => deleteTask(task)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <aside>
          <h2 className="mb-3 font-display text-lg text-ink">记一笔工时</h2>
          <div className="rounded-2xl border border-white/5 bg-surface-2/80 p-4">
            <div className="mb-3">
              <span className="mb-1 block text-xs text-ink-muted">日期</span>
              <DateField label="工时日期" value={logDate} onChange={setLogDate} />
            </div>
            <label className="mb-3 block text-sm">
              <span className="mb-1 block text-ink-muted">时长（分钟）</span>
              <input
                type="number"
                min={1}
                className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
                value={logMinutes}
                onChange={(e) => setLogMinutes(e.target.value)}
                placeholder="例如：90"
              />
            </label>
            <label className="mb-3 block text-sm">
              <span className="mb-1 block text-ink-muted">归到任务（可选）</span>
              <select
                className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
                value={logTaskId}
                onChange={(e) => setLogTaskId(e.target.value)}
              >
                <option value="">不挂具体任务</option>
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    第{task.phase}阶段 · {task.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="mb-4 block text-sm">
              <span className="mb-1 block text-ink-muted">做了什么（可选）</span>
              <textarea
                className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
                rows={2}
                value={logNoteText}
                onChange={(e) => setLogNoteText(e.target.value)}
                placeholder="一句话记录进展"
              />
            </label>
            <button
              type="button"
              className="w-full rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-50"
              disabled={!logDate || !logMinutes || logMutation.isPending}
              onClick={saveLog}
            >
              记录工时
            </button>
          </div>

          <h2 className="mb-3 mt-6 font-display text-lg text-ink">最近工作记录</h2>
          {logs.length === 0 ? (
            <p className="text-sm text-ink-muted">还没有工时记录。</p>
          ) : (
            <div className="space-y-2">
              {logs.slice(0, 20).map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-white/5 bg-surface-2/70 p-3 text-sm"
                >
                  <div className="flex justify-between text-ink">
                    <span>{log.date}</span>
                    <span className="tabular-nums">{formatMinutes(log.duration_min)}</span>
                  </div>
                  {log.project_task_id ? (
                    <div className="mt-1 text-xs text-accent-soft">
                      {taskById.get(log.project_task_id)?.title ?? "阶段任务"}
                    </div>
                  ) : null}
                  {log.note ? (
                    <div className="mt-1 whitespace-pre-wrap text-xs text-ink-muted">{log.note}</div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      <Modal
        open={editingTask !== null}
        title="编辑阶段任务"
        onClose={() => setEditingTask(null)}
        footer={
          <>
            <button
              type="button"
              className="rounded-lg border border-white/10 px-4 py-2 text-sm text-ink-muted hover:bg-white/5"
              onClick={() => setEditingTask(null)}
            >
              取消
            </button>
            <button
              type="button"
              className="rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-50"
              disabled={!editTitle.trim() || !editPhase}
              onClick={saveTaskEdit}
            >
              保存
            </button>
          </>
        }
      >
        <label className="mb-3 block text-sm">
          <span className="mb-1 block text-ink-muted">任务标题</span>
          <input
            className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-ink-muted">阶段</span>
          <input
            type="number"
            min={1}
            className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
            value={editPhase}
            onChange={(e) => setEditPhase(e.target.value)}
          />
        </label>
      </Modal>

      <Modal
        open={renameOpen}
        title="修改项目名称"
        onClose={() => setRenameOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="rounded-lg border border-white/15 px-3 py-1.5 text-sm text-ink-muted"
              onClick={() => setRenameOpen(false)}
            >
              取消
            </button>
            <button
              type="button"
              className="rounded-lg bg-accent px-3 py-1.5 text-sm text-white"
              onClick={saveProjectName}
            >
              保存
            </button>
          </>
        }
      >
        <label className="block text-sm">
          <span className="mb-1 block text-ink-muted">项目名称</span>
          <input
            className="w-full rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-ink"
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            autoFocus
          />
        </label>
      </Modal>

      <ConfirmDialog
        open={pendingDeleteTask != null}
        title="彻底删除这个阶段任务？"
        description={`「${pendingDeleteTask?.title ?? ""}」下面的备忘会一起删除，工时记录会保留。`}
        confirmLabel="彻底删除"
        tone="danger"
        onConfirm={() => {
          if (pendingDeleteTask) taskMutations.remove.mutate(pendingDeleteTask.id);
          setPendingDeleteTask(null);
        }}
        onClose={() => setPendingDeleteTask(null)}
      />
    </div>
  );
}

function TaskRow({
  task,
  notesOpen,
  onToggleNotes,
  onCycleStatus,
  onEdit,
  onDelete,
}: {
  task: ProjectTask;
  notesOpen: boolean;
  onToggleNotes: () => void;
  onCycleStatus: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { data: notes = [] } = useTaskNotes(notesOpen ? task.id : null);
  const { create, remove } = useTaskNoteMutations(notesOpen ? task.id : null);
  const [draft, setDraft] = useState("");
  const [pendingNote, setPendingNote] = useState<{
    id: number;
    content: string;
  } | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);

  const done = task.status === "done";

  return (
    <div className="rounded-xl border border-white/5 bg-surface-2/70 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onCycleStatus}
          title="点击切换：未开始 → 进行中 → 已完成"
          className={`rounded-full px-2.5 py-1 text-xs ${
            done
              ? "bg-emerald-500/15 text-emerald-300"
              : task.status === "in_progress"
                ? "bg-amber-500/15 text-amber-300"
                : "bg-white/5 text-ink-muted"
          }`}
        >
          {TASK_STATUS_LABELS[task.status] ?? task.status}
        </button>
        <span className={`flex-1 text-sm ${done ? "text-ink-muted line-through" : "text-ink"}`}>
          {task.title}
        </span>
        {task.start_date || task.due_date ? (
          <span className="text-[11px] text-violet-300/80">
            {task.start_date ?? "—"} → {task.due_date ?? "—"}
          </span>
        ) : null}
        {task.total_minutes > 0 ? (
          <span className="text-xs text-ink-muted">{formatMinutes(task.total_minutes)}</span>
        ) : null}
        <button type="button" className="text-xs text-ink-muted hover:text-ink" onClick={onToggleNotes}>
          {notesOpen ? "收起备忘" : `备忘 ${task.note_count || ""}`}
        </button>
        <button type="button" className="text-xs text-ink-muted hover:text-ink" onClick={onEdit}>
          编辑
        </button>
        <button type="button" className="text-xs text-ink-muted hover:text-rose-300" onClick={onDelete}>
          删除
        </button>
      </div>

      {notesOpen ? (
        <div className="mt-3 border-t border-white/5 pt-3">
          {notes.length === 0 ? (
            <p className="mb-2 text-xs text-ink-muted">还没有备忘。</p>
          ) : (
            <ul className="mb-3 space-y-2">
              {notes.map((note) => (
                <li key={note.id} className="rounded-lg bg-surface-3 p-2 text-sm">
                  <div className="whitespace-pre-wrap text-ink">{note.content}</div>
                  <div className="mt-1 flex justify-between text-xs text-ink-muted">
                    <span>{note.created_at.slice(0, 16)}</span>
                    <button
                      type="button"
                      className="hover:text-rose-300"
                      onClick={() => setPendingNote(note)}
                    >
                      删除
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <input
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-3 px-3 py-2 text-sm text-ink"
              placeholder="记录一条进展或备忘…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && draft.trim()) {
                  void create.mutateAsync(draft.trim()).then(() => setDraft(""));
                }
              }}
            />
            <button
              type="button"
              className="rounded-lg bg-accent px-3 py-2 text-sm text-white disabled:opacity-50"
              disabled={!draft.trim() || create.isPending}
              onClick={() => {
                void create.mutateAsync(draft.trim()).then(() => setDraft(""));
              }}
            >
              添加
            </button>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={pendingNote != null}
        title="彻底删除这条备忘？"
        description={`「${pendingNote?.content.slice(0, 40) ?? ""}」会被永久删除，无法恢复。`}
        confirmLabel="彻底删除"
        tone="danger"
        error={noteError}
        onConfirm={async () => {
          if (!pendingNote) return;
          try {
            await remove.mutateAsync(pendingNote.id);
            setNoteError(null);
            setPendingNote(null);
          } catch (e) {
            setNoteError(backendErrorDetail(e, "删除失败，请稍后再试。"));
          }
        }}
        onClose={() => {
          setNoteError(null);
          setPendingNote(null);
        }}
      />
    </div>
  );
}
