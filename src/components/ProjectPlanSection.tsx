import { Link } from "react-router-dom";
import { formatMinutes } from "../lib/projects";
import type { PlanProjectTask } from "../types";

type Props = {
  tasks: PlanProjectTask[];
  view: "list" | "grid";
};

const STATUS_LABELS: Record<string, string> = {
  planned: "未开始",
  in_progress: "进行中",
  done: "已完成",
};

function statusClass(status: string): string {
  if (status === "done") return "border-emerald-400/30 bg-emerald-400/10 text-emerald-300";
  if (status === "in_progress") return "border-amber-400/30 bg-amber-400/10 text-amber-300";
  return "border-white/10 bg-white/5 text-ink-muted";
}

/** 总计划列表 / 网格视图下的项目阶段区：没填日期的项目也照常显示。 */
export function ProjectPlanSection({ tasks, view }: Props) {
  if (tasks.length === 0) return null;

  return (
    <section data-testid="project-plan-section" className="mt-7">
      <div className="mb-3 flex flex-wrap items-baseline gap-2">
        <h2 className="text-sm font-semibold text-ink">项目阶段</h2>
        <span className="text-xs text-ink-muted">
          来自项目工作台 · 共 {tasks.length} 条 · 日期可在工作台补充
        </span>
      </div>
      <div
        className={
          view === "grid"
            ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            : "space-y-2"
        }
      >
        {tasks.map((task) => {
          const dated = Boolean(task.start_date || task.due_date);
          return (
            <article
              key={task.id}
              data-testid={`project-plan-card-${task.id}`}
              className="rounded-xl border border-white/5 bg-surface-2/70 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: task.color ?? "#a78bfa" }}
                  />
                  <span className="truncate text-[11px] text-violet-300/80" title={task.projectName}>
                    {task.projectName}
                  </span>
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${statusClass(task.status)}`}>
                  {STATUS_LABELS[task.status] ?? task.status}
                </span>
              </div>
              <p className="mt-2 truncate text-sm text-ink" title={task.title}>
                阶段 {task.phase} · {task.title}
              </p>
              <p className="mt-1.5 text-[11px] text-ink-muted">
                {dated
                  ? `计划：${task.start_date ?? "—"} → ${task.due_date ?? "—"}`
                  : (
                    <>
                      未排期 ·{" "}
                      <Link
                        to="/projects/workbench"
                        className="text-violet-300 hover:underline"
                      >
                        去工作台补充计划日期
                      </Link>
                    </>
                  )}
              </p>
              <p className="mt-1 text-[11px] text-ink-muted">
                负责人：{task.owner || "未分配"} · {task.note_count} 条记录 · {formatMinutes(task.total_minutes)}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
