import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/tauri";

/** 项目列表。含已归档项目时单独一个 key，避免两种视图互相顶掉缓存。 */
export function useProjects(includeArchived = false) {
  return useQuery({
    queryKey: ["projects", includeArchived],
    queryFn: () => api.listProjects(includeArchived),
  });
}

export function useProjectMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["projects"] });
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
  };

  return {
    create: useMutation({
      mutationFn: (payload: { phase: number; title: string }) =>
        api.createProjectTask({ projectId, phase: payload.phase, title: payload.title }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: number;
        payload: { phase?: number; title?: string; status?: string };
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
