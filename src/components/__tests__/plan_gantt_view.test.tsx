import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ProjectGanttRow } from "../../lib/planViews";
import { PlanGanttView } from "../PlanGanttView";

afterEach(cleanup);

const projectRow: ProjectGanttRow = {
  id: 11,
  title: "阶段 1 · 全量测试回归",
  projectName: "投产验收",
  color: "#5ecb9a",
  start: "2026-12-01",
  end: "2026-12-05",
  status: "in_progress",
};

describe("总计划甘特图的项目行", () => {
  it("plan_gantt_renders_project_rows_even_without_study_tasks", () => {
    render(
      <PlanGanttView
        tasks={[]}
        sessions={[]}
        today="2026-11-29"
        projectRows={[projectRow]}
      />,
    );

    expect(screen.getByText("来自项目工作台的计划时间")).toBeTruthy();
    expect(screen.getByTestId("plan-gantt-project-row-11")).toBeTruthy();
    expect(screen.getByText("阶段 1 · 全量测试回归")).toBeTruthy();
    expect(screen.getByText("投产验收")).toBeTruthy();
    expect(screen.getAllByTestId("plan-gantt-project-bar")).toHaveLength(1);
    expect(screen.queryByText(/当前筛选下没有任务/)).toBeNull();
  });

  it("plan_gantt_stays_empty_with_no_tasks_and_no_project_rows", () => {
    render(
      <PlanGanttView
        tasks={[]}
        sessions={[]}
        today="2026-11-29"
        projectRows={[]}
      />,
    );

    expect(screen.getByText(/当前筛选下没有任务/)).toBeTruthy();
    expect(screen.queryByTestId("plan-gantt-project-bar")).toBeNull();
  });
});
