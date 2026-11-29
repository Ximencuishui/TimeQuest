/** 新项目默认主题色，也是没设颜色时的兜底。 */
export const DEFAULT_PROJECT_COLOR = "#7c9cff";

export const PROJECT_COLORS = [
  { value: "#7c9cff", label: "蓝" },
  { value: "#5ecb9a", label: "绿" },
  { value: "#f5a25d", label: "橙" },
  { value: "#c08cff", label: "紫" },
  { value: "#f07c9e", label: "粉" },
  { value: "#e6c34a", label: "黄" },
] as const;

export function projectColor(color: string | null | undefined): string {
  return color?.trim() || DEFAULT_PROJECT_COLOR;
}

/** 分钟数写成「2 小时 30 分」；不到一小时只写分钟。 */
export function formatMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} 分钟`;
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分`;
}

export const TASK_STATUS_LABELS: Record<string, string> = {
  planned: "未开始",
  in_progress: "进行中",
  done: "已完成",
};

/** 点一下往后推一个状态；已完成回到未开始。 */
export function nextTaskStatus(status: string): string {
  if (status === "planned") return "in_progress";
  if (status === "in_progress") return "done";
  return "planned";
}
