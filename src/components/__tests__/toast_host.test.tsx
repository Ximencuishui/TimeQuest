import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ToastHost } from "../ToastHost";
import { BACKEND_ERROR_EVENT } from "../../lib/backendError";
import { useUiStore } from "../../store/ui";

function emit(error: unknown) {
  act(() => {
    window.dispatchEvent(new CustomEvent(BACKEND_ERROR_EVENT, { detail: error }));
  });
}

describe("统一反馈层", () => {
  afterEach(() => {
    cleanup();
    act(() => useUiStore.getState().clearNotice());
  });

  it("中文业务错误原样显示", () => {
    render(<ToastHost />);
    emit("日期格式不对：2026-1-1");
    expect(screen.getByRole("alert")).toHaveTextContent("日期格式不对：2026-1-1");
  });

  it("英文技术错误换成中文兜底，且相同错误不重复堆叠", () => {
    render(<ToastHost />);
    emit(new Error("UNIQUE_SQLITE_FAILURE"));
    emit(new Error("UNIQUE_SQLITE_FAILURE"));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("操作失败，请重试。");
  });

  it("页面级成功提示走同一层，且层级高于专注模式", () => {
    render(<ToastHost />);
    act(() => useUiStore.getState().showNotice("success", "任务创建成功。"));
    const toast = screen.getByTestId("toast-host");
    expect(toast).toHaveTextContent("任务创建成功。");
    expect(toast.className).toContain("z-[100]");
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});
