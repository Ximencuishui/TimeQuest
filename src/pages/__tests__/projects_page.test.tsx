import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project, ProjectTimeRow } from "../../types";
import { Projects } from "../Projects";

const mockedInvoke = vi.mocked(invoke);

const project: Project = {
  id: 7,
  name: "个人网站重构",
  description: "把老站迁到新框架",
  color: "#7c9cff",
  archived: 0,
  created_at: "2026-11-01 10:00:00",
  updated_at: "2026-11-20 10:00:00",
  total_minutes: 150,
  task_count: 3,
  done_task_count: 1,
};

function renderProjects() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Projects />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Projects page", () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
    mockedInvoke.mockImplementation(async (cmd: string) => {
      if (cmd === "list_projects") return [project];
      if (cmd === "project_time_totals") {
        return [
          {
            project_id: project.id,
            project_name: project.name,
            color: project.color,
            duration_min: 150,
          } satisfies ProjectTimeRow,
        ];
      }
      return null;
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("projects_page_lists_projects_with_time_and_task_progress", async () => {
    renderProjects();

    expect(await screen.findByText("个人网站重构")).toBeInTheDocument();
    expect(screen.getByText("把老站迁到新框架")).toBeInTheDocument();
    expect(screen.getByText("⏱ 2 小时 30 分")).toBeInTheDocument();
    expect(screen.getByText("1/3 任务")).toBeInTheDocument();
    expect(screen.getByText(/累计投入/).parentElement).toHaveTextContent("2 小时 30 分");
  });

  it("projects_page_passes_include_archived_flag_to_backend", async () => {
    const user = userEvent.setup();
    renderProjects();

    await screen.findByText("个人网站重构");
    await user.click(screen.getByLabelText("显示已归档"));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith("list_projects", {
        includeArchived: true,
      });
    });
  });

  it("projects_page_opens_create_modal_and_calls_create_project", async () => {
    const user = userEvent.setup();
    renderProjects();

    await user.click(screen.getByRole("button", { name: "新建项目" }));
    const nameInput = screen.getByPlaceholderText("例如：个人网站重构");
    await user.type(nameInput, "新项目 A");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith(
        "create_project",
        expect.objectContaining({
          payload: expect.objectContaining({ name: "新项目 A" }),
        }),
      );
    });
  });
});
