import type { ReactNode } from "react";
import { Modal } from "./Modal";

type Props = {
  open: boolean;
  title: string;
  description?: ReactNode;
  /** 确认失败后留在弹窗里显示，不打断用户重新尝试。 */
  error?: ReactNode;
  confirmLabel?: string;
  /** 不可逆操作用 danger：确认按钮固定为红色。 */
  tone?: "default" | "danger";
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

/** 所有二次确认的统一入口，替掉散落在各页的 window.confirm 与内联伪弹窗。 */
export function ConfirmDialog({
  open,
  title,
  description,
  error,
  confirmLabel = "确认",
  tone = "default",
  busy = false,
  onConfirm,
  onClose,
}: Props) {
  const confirmClass =
    tone === "danger"
      ? "rounded-lg bg-rose-500 px-3 py-1.5 text-sm text-white hover:bg-rose-400 disabled:opacity-50"
      : "rounded-lg bg-accent px-3 py-1.5 text-sm text-white hover:opacity-90 disabled:opacity-50";

  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="rounded-lg border border-white/15 px-3 py-1.5 text-sm text-ink-muted hover:bg-white/5"
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="button"
            className={confirmClass}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      {description ? <div className="text-sm text-ink">{description}</div> : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
