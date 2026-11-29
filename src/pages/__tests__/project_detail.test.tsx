import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project, ProjectTask } from "../../types";
import { ProjectDetail } from "../ProjectDetail";

const mockedInvoke = vi.mocked(invoke);

const project: Project = {
  id: 7,
  name: "网站重构",
  description: null,
  color: null,
  archived: 0,
  created_at: "2026-11-01 10:00:00",
  updated_at: "2026-11-01 10:00:00",
  total_minutes: 0,
  task_count: 1,
  done_task_count: 0,
};

const task: ProjectTask = {
  id: 11,
  project_id: 7,
  phase: 1,
  title: "需求梳理",
  status: "planned",
  owner: "hao",
  start_date: null,
  due_date: null,
  created_at: "2026-11-01 10:00:00",
  updated_at: "2026-11-01 10:00:00",
  completed_at: null,
  total_minutes: 0,
  note_count: 0,
};

function renderDetail() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/projects/7"]}>
        <Routes>
          <Route path="/projects/:id" element={<ProjectDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ProjectDetail page", () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
    mockedInvoke.mockImplementation(async (cmd: string) => {
      switch (cmd) {
        case "list_projects":
          return [project];
        case "list_project_tasks":
          return [task];
        case "list_project_logs":
        case "list_task_notes":
          return [];
        case "update_project_task":
          return { ...task, status: "in_progress" };
        case "create_log":
          return {
            id: 1,
            date: "2026-11-29",
            start_at: null,
            end_at: null,
            duration_min: 45,
            subject: null,
            method: null,
            tag_type: "other",
            session_id: null,
            note: null,
            created_at: "2026-11-29 10:00:00",
            project_id: 7,
            project_task_id: null,
          };
        default:
          return null;
      }
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("project_detail_cycles_task_status_with_camel_case_payload", async () => {
    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText("需求梳理")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "未开始" }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith("update_project_task", {
        id: 11,
        payload: { status: "in_progress" },
      });
    });
  });

  it("project_detail_logs_time_with_project_and_task_ownership", async () => {
    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText("需求梳理")).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText("例如：90"), "45");
    await user.click(screen.getByRole("button", { name: "记录工时" }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith(
        "create_log",
        expect.objectContaining({
          payload: expect.objectContaining({
            durationMin: 45,
            projectId: 7,
            projectTaskId: null,
          }),
        }),
      );
    });
  });
});
