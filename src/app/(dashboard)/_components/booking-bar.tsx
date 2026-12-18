"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Modal, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/components/modal";

const LONG_PRESS_MS = 500;
/** Ngón tay lệch quá ngưỡng này (px) được coi là đang cuộn, không phải nhấn giữ. */
const MOVE_TOLERANCE_PX = 10;

/**
 * Thanh một lượt thuê trên timeline. Chạm nhanh / bấm chuột: mở đơn. Rê chuột (máy tính):
 * tooltip gốc của trình duyệt. Nhấn giữ bằng cảm ứng (điện thoại, tablet): mở hộp thoại
 * hiện cùng thông tin cơ bản của đơn.
 */
export function BookingBar({
  href,
  className,
  style,
  title,
  detailLines,
  modalTitle,
  warningLine,
  children,
}: {
  href: string;
  className: string;
  style: CSSProperties;
  title: string;
  detailLines: string[];
  modalTitle: string;
  /** Dòng cảnh báo (nếu có) — in màu đỏ trong hộp thoại. */
  warningLine: string | null;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const longPressed = useRef(false);

  function cancelTimer() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  return (
    <>
      <Link
        href={href}
        title={title}
        className={className}
        style={{ ...style, WebkitTouchCallout: "none", userSelect: "none" }}
        onPointerDown={(event) => {
          if (event.pointerType === "mouse") return;
          longPressed.current = false;
          start.current = { x: event.clientX, y: event.clientY };
          cancelTimer();
          timer.current = setTimeout(() => {
            timer.current = null;
            longPressed.current = true;
            setOpen(true);
          }, LONG_PRESS_MS);
        }}
        onPointerMove={(event) => {
          if (!timer.current) return;
          const moved = Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y);
          if (moved > MOVE_TOLERANCE_PX) cancelTimer();
        }}
        onPointerUp={cancelTimer}
        onPointerCancel={cancelTimer}
        onPointerLeave={cancelTimer}
        // Chặn menu ngữ cảnh / xem trước liên kết của trình duyệt khi nhấn giữ bằng cảm ứng.
        onContextMenu={(event) => {
          if (longPressed.current || timer.current) event.preventDefault();
        }}
        onClick={(event) => {
          if (longPressed.current) {
            event.preventDefault();
            longPressed.current = false;
          }
        }}
      >
        {children}
      </Link>

      {open && (
        <Modal title={modalTitle} onClose={() => setOpen(false)} widthClass="max-w-md">
          <ul className="space-y-1.5 text-sm">
            {detailLines.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
            {warningLine && <li className="font-medium text-red-600">⚠ {warningLine}</li>}
          </ul>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className={SECONDARY_BUTTON_CLASS}>
              Đóng
            </button>
            <Link href={href} className={PRIMARY_BUTTON_CLASS}>
              Mở đơn
            </Link>
          </div>
        </Modal>
      )}
    </>
  );
}
