import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/tauri";
import { buildProjectGanttRows } from "../lib/planViews";
import type { PlanProjectTask } from "../types";

/** 项目列表。含已归档项目时单独一个 key，避免两种视图互相顶掉缓存。 */
export function useProjects(includeArchived = false) {
  return useQuery({
    queryKey: ["projects", includeArchived],
    queryFn: () => api.listProjects(includeArchived),
  });
}

/**
 * 总计划列表 / 网格视图里的项目阶段任务。
 * 没填计划日期的也返回——用户得先看见项目，才知道去工作台补日期。
 */
export function usePlanProjectTasks(enabled = true) {
  return useQuery({
    queryKey: ["planProjectTasks"],
    enabled,
    queryFn: async (): Promise<PlanProjectTask[]> => {
      const projects = (await api.listProjects(false)) ?? [];
      const groups = await Promise.all(
        projects.map((project) => api.listProjectTasks(project.id)),
      );
      return projects.flatMap((project, index) =>
        (groups[index] ?? []).map((task) => ({
          id: task.id,
          project_id: task.project_id,
          projectName: project.name,
          color: project.color,
          phase: task.phase,
          title: task.title,
          status: task.status,
          owner: task.owner,
          start_date: task.start_date,
          due_date: task.due_date,
          total_minutes: task.total_minutes,
          note_count: task.note_count,
        })),
      );
    },
  });
}

/** 总计划甘特图的项目行：复用项目列表与阶段任务两个现有命令，不另开后端接口。 */
export function useProjectGanttRows(enabled = true) {
  return useQuery({
    queryKey: ["projectGanttRows"],
    enabled,
    queryFn: async () => {
      const projects = await api.listProjects(false);
      const groups = await Promise.all(
        projects.map((project) => api.listProjectTasks(project.id)),
      );
      return buildProjectGanttRows(projects, groups.flat());
    },
  });
}

export function useProjectMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["projects"] });
    void qc.invalidateQueries({ queryKey: ["projectGanttRows"] });
    void qc.invalidateQueries({ queryKey: ["planProjectTasks"] });
    void qc.invalidateQueries({ queryKey: ["projectTimeTotals"] });
  };

  return {
    create: useMutation({
      mutationFn: (payload: {
        name: string;
        description?: string | null;
        color?: string | null;
      }) => api.createProject(payload),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: number;
        payload: {
          name?: string;
          description?: string;
          color?: string;
          archived?: boolean;
        };
      }) => api.updateProject(id, payload),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.deleteProject(id),
      onSuccess: invalidate,
    }),
  };
}

export function useProjectTasks(projectId: number) {
  return useQuery({
    queryKey: ["projectTasks", projectId],
    queryFn: () => api.listProjectTasks(projectId),
    enabled: Number.isFinite(projectId),
  });
}

export function useProjectTaskMutations(projectId: number) {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["projectTasks", projectId] });
    void qc.invalidateQueries({ queryKey: ["projects"] });
    void qc.invalidateQueries({ queryKey: ["projectGanttRows"] });
    void qc.invalidateQueries({ queryKey: ["planProjectTasks"] });
  };

  return {
    create: useMutation({
      mutationFn: (payload: {
        phase: number;
        title: string;
        owner?: string;
        startDate?: string | null;
        dueDate?: string | null;
      }) =>
        api.createProjectTask({
          projectId,
          phase: payload.phase,
          title: payload.title,
          owner: payload.owner,
          startDate: payload.startDate,
          dueDate: payload.dueDate,
        }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: number;
        payload: {
          phase?: number;
          title?: string;
          status?: string;
          owner?: string;
          startDate?: string;
          dueDate?: string;
        };
      }) => api.updateProjectTask(id, payload),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.deleteProjectTask(id),
      onSuccess: invalidate,
    }),
  };
}

export function useTaskNotes(taskId: number | null) {
  return useQuery({
    queryKey: ["taskNotes", taskId],
    queryFn: () => api.listTaskNotes(taskId as number),
    enabled: taskId !== null,
  });
}

export function useTaskNoteMutations(taskId: number | null) {
  const qc = useQueryClient();
  const invalidate = () => {
    if (taskId !== null) {
      void qc.invalidateQueries({ queryKey: ["taskNotes", taskId] });
    }
    void qc.invalidateQueries({ queryKey: ["projectTasks"] });
  };

  return {
    create: useMutation({
      mutationFn: (content: string) => api.createTaskNote(taskId as number, content),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.deleteTaskNote(id),
      onSuccess: invalidate,
    }),
  };
}

export function useProjectLogs(projectId: number) {
  return useQuery({
    queryKey: ["projectLogs", projectId],
    queryFn: () => api.listProjectLogs(projectId),
    enabled: Number.isFinite(projectId),
  });
}

/** 记一笔工时：落进 actual_logs，项目页和统计页都跟着刷新。 */
export function useWorkLogMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["projects"] });
    void qc.invalidateQueries({ queryKey: ["projectTasks"] });
    void qc.invalidateQueries({ queryKey: ["projectLogs"] });
    void qc.invalidateQueries({ queryKey: ["projectTimeTotals"] });
    void qc.invalidateQueries({ queryKey: ["logs"] });
  };

  return useMutation({
    mutationFn: (payload: {
      date: string;
      startAt?: string | null;
      endAt?: string | null;
      durationMin?: number | null;
      note?: string | null;
      projectId: number;
      projectTaskId?: number | null;
    }) =>
      api.createLog({
        date: payload.date,
        startAt: payload.startAt ?? null,
        endAt: payload.endAt ?? null,
        durationMin: payload.durationMin ?? null,
        tagType: "other",
        note: payload.note ?? null,
        projectId: payload.projectId,
        projectTaskId: payload.projectTaskId ?? null,
      }),
    onSuccess: invalidate,
  });
}

export function useProjectTimeTotals(from?: string | null, to?: string | null) {
  return useQuery({
    queryKey: ["projectTimeTotals", from ?? null, to ?? null],
    queryFn: () => api.projectTimeTotals(from, to),
  });
}

type TaskFilters = { status?: string | null; owner?: string | null; keyword?: string | null };

/** 任务面板：三个筛选条件都由后端 SQL 完成，前端不拉全量再 filter。 */
export function useFilteredProjectTasks(projectId: number, filters: TaskFilters) {
  const { status = null, owner = null, keyword = null } = filters;
  return useQuery({
    queryKey: ["projectTasks", "filtered", projectId, status, owner, keyword],
    queryFn: () => api.filterProjectTasks(projectId, { status, owner, keyword }),
    enabled: Number.isFinite(projectId),
  });
}

export function useProjectRecords(
  projectId: number,
  includeArchived = false,
  from?: string | null,
  to?: string | null,
) {
  return useQuery({
    queryKey: ["projectRecords", projectId, includeArchived, from ?? null, to ?? null],
    queryFn: () => api.listProjectRecords(projectId, includeArchived, from || null, to || null),
    enabled: Number.isFinite(projectId),
  });
}

export function useProjectRecordMutations(projectId: number) {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["projectRecords", projectId] });
    void qc.invalidateQueries({ queryKey: ["projectTasks"] });
    void qc.invalidateQueries({ queryKey: ["projects"] });
  };

  return {
    create: useMutation({
      mutationFn: (input: { taskId: number; content: string; recordDate?: string | null }) =>
        api.createProjectRecord(input.taskId, input.content, input.recordDate),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: (input: { id: number; content: string; recordDate?: string | null }) =>
        api.updateProjectRecord(input.id, input.content, input.recordDate),
      onSuccess: invalidate,
    }),
    archive: useMutation({
      mutationFn: (input: { id: number; archived: boolean }) =>
        api.archiveProjectRecord(input.id, input.archived),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.deleteTaskNote(id),
      onSuccess: invalidate,
    }),
  };
}
