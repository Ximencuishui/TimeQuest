import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MistakeReviewCards } from "../MistakeReviewCards";
import type { Mistake } from "../../types";

const mockedInvoke = vi.mocked(invoke);

function card(id: number, title: string): Mistake {
  return {
    id,
    subject: "数学",
    title,
    reason: "概念不清",
    correct_note: "先看定义域",
    is_mastered: 0,
    graph_topic_id: null,
    graph_subject: null,
    graph_topic_name: null,
    created_at: "2026-12-01 09:00:00",
    updated_at: "2026-12-01 09:00:00",
    last_reviewed_at: null,
    review_count: 0,
  };
}

function renderCards() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MistakeReviewCards />
    </QueryClientProvider>,
  );
}

describe("MistakeReviewCards", () => {
  let dueTotal: number;

  beforeEach(() => {
    dueTotal = 2;
    mockedInvoke.mockReset();
    mockedInvoke.mockImplementation(async (cmd: string) => {
      if (cmd === "mistake_review_counts") {
        return { total: dueTotal, by_subject: [{ subject: "数学", count: dueTotal }] };
      }
      if (cmd === "list_mistake_review_cards") {
        return [card(1, "题一"), card(2, "题二")];
      }
      if (cmd === "complete_mistake_review") {
        dueTotal = 1;
        return { total: dueTotal, by_subject: [{ subject: "数学", count: dueTotal }] };
      }
      return null;
    });
  });

  afterEach(() => cleanup());

  it("按科目抽卡、翻面看思路、完成后更新待复习数", async () => {
    renderCards();

    expect(await screen.findByText("题一")).toBeInTheDocument();
    expect(screen.getByTestId("review-due-total")).toHaveTextContent("2 张");
    expect(screen.getAllByTestId("review-card")).toHaveLength(2);

    fireEvent.click(screen.getAllByTestId("review-reveal")[0]);
    expect(await screen.findByTestId("review-answer")).toHaveTextContent("先看定义域");

    fireEvent.click(screen.getAllByTestId("review-complete")[0]);
    await waitFor(() => {
      expect(screen.getByTestId("review-due-total")).toHaveTextContent("1 张");
    });
    expect(mockedInvoke).toHaveBeenCalledWith("complete_mistake_review", { id: 1 });
  });

  it("没有到期错题时显示空态", async () => {
    mockedInvoke.mockImplementation(async (cmd: string) => {
      if (cmd === "mistake_review_counts") return { total: 0, by_subject: [] };
      if (cmd === "list_mistake_review_cards") return [];
      return null;
    });
    renderCards();

    expect(await screen.findByText("今天没有待复习的错题")).toBeInTheDocument();
    expect(screen.queryAllByTestId("review-card")).toHaveLength(0);
  });
});
