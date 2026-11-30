import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Achievements } from "../Achievements";

const mockedInvoke = vi.mocked(invoke);

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Achievements />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("成就页", () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("achievements_page_handles_null_response_without_crash", async () => {
    mockedInvoke.mockImplementation(async (cmd: string) => {
      // 后端异常返回 null：useAchievements 归一成空数组，不能白屏。
      if (cmd === "list_user_achievements") return null;
      return null;
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("尚未解锁成就")).toBeInTheDocument();
    });
    expect(mockedInvoke).toHaveBeenCalledWith("list_user_achievements");
  });

  it("achievements_page_lists_unlocked_achievements", async () => {
    mockedInvoke.mockImplementation(async (cmd: string) => {
      if (cmd === "list_user_achievements") {
        return [
          {
            achievement_id: "first_round",
            name: "首轮通关",
            description: "完成第一轮",
            unlocked_at: "2026-11-20",
          },
        ];
      }
      if (cmd === "get_user_stats") {
        return {
          id: 1,
          total_xp: 120,
          current_level: 3,
          current_streak: 4,
          longest_streak: 9,
          last_done_date: "2026-11-28",
        };
      }
      return null;
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("首轮通关")).toBeInTheDocument();
    });
    expect(screen.getByText("2026-11-20")).toBeInTheDocument();
    expect(screen.getByText("120 XP")).toBeInTheDocument();
  });
});
