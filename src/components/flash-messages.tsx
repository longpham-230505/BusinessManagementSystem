import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Query string do Server Action gắn vào khi chuyển trang:
 * `notice`, `error`; `errorOrderId`/`errorOrderCode` = đơn liên quan đến lỗi (mã đơn trong
 * thông báo thành đường dẫn); `from` = đơn đang xử lý dở, để nút Quay lại trở về đúng đơn đó.
 */
export type FlashSearchParams = {
  notice?: string;
  error?: string;
  errorOrderId?: string;
  errorOrderCode?: string;
  from?: string;
};

const TONE_CLASSES = {
  success: "bg-green-50 text-green-800",
  error: "bg-red-50 text-red-700",
  warning: "bg-amber-50 text-amber-900",
} as const;

export function Alert({
  tone,
  children,
}: {
  tone: keyof typeof TONE_CLASSES;
  children: ReactNode;
}) {
  return (
    <p className={`rounded p-3 text-sm ${TONE_CLASSES[tone]}`}>{children}</p>
  );
}

/**
 * Hiển thị thông báo thành công / lỗi sau khi gửi form.
 * `currentOrderId`: đơn của trang hiện tại — gắn vào đường dẫn tới đơn liên quan (`?from=`)
 * để từ đơn đó bấm Quay lại sẽ về đúng đơn đang xử lý dở.
 */
export function FlashMessages({
  notice,
  error,
  errorOrderId,
  errorOrderCode,
  currentOrderId,
}: FlashSearchParams & { currentOrderId?: string }) {
  return (
    <>
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && (
        <Alert tone="error">
          {linkOrderCode(error, errorOrderId, errorOrderCode, currentOrderId)}
        </Alert>
      )}
    </>
  );
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function linkOrderCode(
  message: string,
  orderId: string | undefined,
  orderCode: string | undefined,
  currentOrderId: string | undefined
): ReactNode {
  if (!orderId || !orderCode || !UUID_PATTERN.test(orderId)) return message;
  const index = message.indexOf(orderCode);
  if (index < 0) return message;

  const href =
    currentOrderId && UUID_PATTERN.test(currentOrderId)
      ? `/orders/${orderId}?from=${currentOrderId}`
      : `/orders/${orderId}`;
  return (
    <>
      {message.slice(0, index)}
      <Link href={href} className="font-semibold underline">
        {orderCode}
      </Link>
      {message.slice(index + orderCode.length)}
    </>
  );
}
