import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Layout } from "../Layout";

const mockedInvoke = vi.mocked(invoke);

function renderLayout(path = "/") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Layout />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("侧边栏分组导航", () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
    mockedInvoke.mockImplementation(async () => null);
  });

  afterEach(() => {
    cleanup();
  });

  it("layout_groups_navigation_by_user_intent", () => {
    renderLayout();

    expect(screen.getByTestId("nav-group-overview")).toHaveTextContent("总览");
    expect(screen.getByTestId("nav-group-plan")).toHaveTextContent("学习计划");
    expect(screen.getByTestId("nav-group-growth")).toHaveTextContent("成长复盘");
    expect(screen.getByTestId("nav-group-space")).toHaveTextContent("我的空间");
    expect(screen.getByTestId("nav-group-tools")).toHaveTextContent("工具");
    expect(screen.queryByTestId("nav-group-settings")).not.toBeInTheDocument();
  });

  it("layout_exposes_every_page_in_a_readable_order", () => {
    const { container } = renderLayout();
    const aside = container.querySelector("aside");
    expect(aside).not.toBeNull();

    // 只统计导航区：侧边栏底部的头像是设置入口，不算导航项。
    const links = Array.from(aside?.querySelectorAll("nav a") ?? []);
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      "看板",
      "总计划",
      "今日任务",
      "统计",
      "成绩",
      "成就",
      "便签",
      "错题本",
      "项目",
      "工具箱",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/",
      "/tasks",
      "/today",
      "/stats",
      "/scores",
      "/achievements",
      "/notes",
      "/mistakes",
      "/projects",
      "/toolbox",
    ]);
    // 工作台是项目子入口，不再占一级导航位。
    expect(links.some((link) => link.getAttribute("href") === "/projects/workbench")).toBe(false);
  });

  it("layout_marks_the_current_page_in_the_navigation", () => {
    const { container } = renderLayout("/tasks");
    const aside = container.querySelector("aside");
    const links = Array.from(aside?.querySelectorAll("nav a") ?? []);

    const active = links.filter((link) =>
      link.className.includes("bg-accent/15"),
    );
    expect(active).toHaveLength(1);
    expect(active[0].textContent?.trim()).toBe("总计划");
  });

  it("layout_opens_settings_from_the_profile_avatar", () => {
    const { container } = renderLayout();
    const aside = container.querySelector("aside") as HTMLElement;
    const chip = within(aside).getByTestId("profile-chip");

    expect(chip).toHaveAttribute("href", "/settings");
    // 默认没有文字形式的设置入口；头像在桌面侧栏和窄屏顶栏各一个。
    expect(screen.queryAllByRole("link", { name: "设置" })).toHaveLength(0);
    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("href") === "/settings"),
    ).toHaveLength(2);
  });

  it("layout_keeps_four_primary_entries_and_a_more_menu_on_narrow_screens", () => {
    const { container } = renderLayout();
    const bottom = container.querySelector('nav[aria-label="底部导航"]') as HTMLElement;

    expect(Array.from(bottom.querySelectorAll("a")).map((a) => a.textContent?.trim())).toEqual([
      "看板",
      "今日",
      "总计划",
      "统计",
    ]);
    expect(screen.queryByTestId("mobile-more-menu")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("mobile-more-toggle"));
    const menu = screen.getByTestId("mobile-more-menu");
    const hrefs = Array.from(menu.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/achievements");
    expect(hrefs).toContain("/mistakes");
    expect(hrefs).toContain("/projects/workbench");
    expect(hrefs).toContain("/settings");

    fireEvent.click(within(menu).getByRole("link", { name: "设置" }));
    expect(screen.queryByTestId("mobile-more-menu")).not.toBeInTheDocument();
  });
});
