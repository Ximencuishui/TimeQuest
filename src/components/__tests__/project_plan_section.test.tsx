import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { PlanProjectTask } from "../../types";
import { ProjectPlanSection } from "../ProjectPlanSection";

afterEach(cleanup);

const dated: PlanProjectTask = {
  id: 11,
  project_id: 7,
  projectName: "投产验收",
  color: "#5ecb9a",
  phase: 1,
  title: "全量测试回归",
  status: "in_progress",
  owner: "hao",
  start_date: "2026-12-01",
  due_date: "2026-12-05",
  total_minutes: 90,
  note_count: 2,
};

const undated: PlanProjectTask = {
  ...dated,
  id: 12,
  title: "还没排期的任务",
  status: "planned",
  start_date: null,
  due_date: null,
};

describe("总计划项目阶段区块", () => {
  it("project_plan_section_shows_dated_and_undated_tasks", () => {
    render(
      <MemoryRouter>
        <ProjectPlanSection tasks={[dated, undated]} view="grid" />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("project-plan-section")).toBeInTheDocument();
    expect(screen.getAllByText("投产验收")).toHaveLength(2);
    expect(screen.getByText("阶段 1 · 全量测试回归")).toBeInTheDocument();
    expect(screen.getByText("计划：2026-12-01 → 2026-12-05")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "去工作台补充计划日期" }),
    ).toHaveAttribute("href", "/projects/workbench");
    expect(screen.getByText("进行中")).toBeInTheDocument();
    expect(screen.getByText("未开始")).toBeInTheDocument();
  });

  it("project_plan_section_hides_when_no_projects", () => {
    render(<ProjectPlanSection tasks={[]} view="list" />);

    expect(screen.queryByTestId("project-plan-section")).toBeNull();
  });
});
