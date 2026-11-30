import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project, ProjectRecord, ProjectTask } from "../../types";
import { ProjectWorkbench } from "../ProjectWorkbench";

const mockedInvoke = vi.mocked(invoke);

const project: Project = {
  id: 7,
  name: "TimeQuest 4.0.1 投产验收",
  description: "真实开发过程",
  color: "#5ecb9a",
  archived: 0,
  created_at: "2026-11-28 10:00:00",
  updated_at: "2026-11-29 10:00:00",
  total_minutes: 120,
  task_count: 2,
  done_task_count: 1,
};

const tasks: ProjectTask[] = [
  {
    id: 11,
    project_id: project.id,
    phase: 1,
    title: "全量测试回归",
    status: "planned",
    owner: "hao",
    start_date: "2026-11-30",
    due_date: "2026-12-04",
    created_at: "2026-11-28 10:00:00",
    updated_at: "2026-11-28 10:00:00",
    completed_at: null,
    total_minutes: 60,
    note_count: 1,
  },
  {
    id: 12,
    project_id: project.id,
    phase: 2,
    title: "看板首屏状态修正",
    status: "in_progress",
    owner: null,
    start_date: "2026-11-28",
    due_date: "2026-12-02",
    created_at: "2026-11-29 10:00:00",
    updated_at: "2026-11-29 10:00:00",
    completed_at: null,
    total_minutes: 0,
    note_count: 0,
  },
];

const record: ProjectRecord = {
  id: 31,
  task_id: 11,
  project_id: project.id,
  task_title: "全量测试回归",
  content: "前端 101 文件 / 539 测试通过",
  record_date: "2026-11-29",
  archived: 0,
  created_at: "2026-11-29 10:00:00",
  updated_at: "2026-11-29 10:00:00",
};

function renderWorkbench() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ProjectWorkbench />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ProjectWorkbench", () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
    mockedInvoke.mockImplementation(async (cmd: string) => {
      switch (cmd) {
        case "list_projects":
          return [project];
        case "filter_project_tasks":
          return tasks;
        case "list_project_records":
          return [record];
        case "update_project_task":
          return { ...tasks[0], status: "in_progress" };
        case "archive_project_record":
          return { ...record, archived: 1 };
        case "create_project":
          return { ...project, id: 99, name: "新项目" };
        default:
          return null;
      }
    });
  });

  afterEach(() => cleanup());

  it("workbench_renders_three_panels_with_backend_data", async () => {
    renderWorkbench();
    expect(await screen.findByLabelText("项目列表")).toBeInTheDocument();
    expect(screen.getByLabelText("任务面板")).toBeInTheDocument();
    expect(screen.getByLabelText("记录详情")).toBeInTheDocument();
    expect((await screen.findAllByText(project.name)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/阶段 1 · 全量测试回归/)).toBeInTheDocument();
    expect(await screen.findByText(record.content)).toBeInTheDocument();
  });

  it("workbench_task_filter_passes_four_params_to_backend", async () => {
    const user = userEvent.setup();
    renderWorkbench();
    await screen.findByText(/阶段 1 · 全量测试回归/);

    await user.selectOptions(screen.getByLabelText("按状态筛选"), "in_progress");
    await user.selectOptions(screen.getByLabelText("按负责人筛选"), "hao");
    await user.type(screen.getByLabelText("搜索任务标题"), "回归");

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith("filter_project_tasks", {
        projectId: project.id,
        status: "in_progress",
        owner: "hao",
        keyword: "回归",
      });
    });
  });

  it("workbench_unassigned_filter_sends_empty_owner_sentinel", async () => {
    const user = userEvent.setup();
    renderWorkbench();
    await screen.findByText(/阶段 1 · 全量测试回归/);
    await user.selectOptions(screen.getByLabelText("按负责人筛选"), "__unassigned__");

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith(
        "filter_project_tasks",
        expect.objectContaining({ owner: "" }),
      );
    });
  });

  it("workbench_status_badge_advances_task_status", async () => {
    const user = userEvent.setup();
    renderWorkbench();
    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith(
        "filter_project_tasks",
        expect.objectContaining({ projectId: project.id }),
      );
    });
    const badge = await screen.findByRole("button", { name: "更新状态：全量测试回归" });
    await user.click(badge);

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith("update_project_task", {
        id: 11,
        payload: { status: "in_progress" },
      });
    });
  });

  it("workbench_record_archive_calls_backend", async () => {
    const user = userEvent.setup();
    renderWorkbench();
    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith(
        "list_project_records",
        expect.objectContaining({ projectId: project.id }),
      );
    });
    const archive = await screen.findByRole("button", { name: /归档记录：前端/ });
    await user.click(archive);

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith("archive_project_record", { id: 31, archived: true });
    });
  });

  it("workbench_record_date_range_reaches_backend", async () => {
    renderWorkbench();
    await screen.findByText(record.content);

    fireEvent.change(screen.getByLabelText("记录起始日期"), { target: { value: "2026-11-29" } });
    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith(
        "list_project_records",
        expect.objectContaining({ from: "2026-11-29", to: null }),
      );
    });
  });

  it("workbench_task_save_invalidates_the_plan_gantt_cache", async () => {
    const user = userEvent.setup();
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    mockedInvoke.mockImplementation(async (cmd: string) => {
      switch (cmd) {
        case "list_projects":
          return [project];
        case "filter_project_tasks":
          return tasks;
        case "list_project_records":
          return [record];
        case "create_project_task":
          return { ...tasks[0], id: 55, title: "缓存失效验证" };
        default:
          return null;
      }
    });
    renderWorkbench();
    await screen.findByText(/阶段 1 · 全量测试回归/);

    await user.click(screen.getByRole("button", { name: "新建任务" }));
    await user.type(screen.getByLabelText("任务标题"), "缓存失效验证");
    await user.click(screen.getByRole("button", { name: "添加任务" }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith(
        "create_project_task",
        expect.objectContaining({
          payload: expect.objectContaining({ title: "缓存失效验证" }),
        }),
      );
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["projectGanttRows"] });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["planProjectTasks"] });
    });
    invalidate.mockRestore();
  });
});
