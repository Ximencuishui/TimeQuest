import { isTauri, invoke } from "@tauri-apps/api/core";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { useUiStore } from "./store/ui";

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => {
    throw new TypeError(
      "Cannot read properties of undefined (reading 'metadata')",
    );
  },
}));

describe("BootSync setAlwaysOnTop", () => {
  beforeEach(() => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockReset();
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      // 看板会直接对列表结果做 filter/map；返回 null 会让整棵树在测试里崩掉。
      if (cmd.startsWith("list_") || cmd.startsWith("stats_")) return [];
      return null;
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("warns once when getCurrentWindow throws and still renders", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    render(<App />);

    expect(
      screen.getByRole("heading", { name: "TimeQuest" }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(warn).toHaveBeenCalledTimes(1);
    });
    expect(String(warn.mock.calls[0]?.[0])).toContain("setAlwaysOnTop");
    expect(error).not.toHaveBeenCalled();
  });

  it("mounts_the_global_toast_host", async () => {
    render(<App />);
    act(() => useUiStore.getState().showNotice("success", "全局提示已挂载"));

    expect(await screen.findByTestId("toast-host")).toHaveTextContent(
      "全局提示已挂载",
    );
  });
});
