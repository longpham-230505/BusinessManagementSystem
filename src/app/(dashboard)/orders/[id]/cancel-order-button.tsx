"use client";

import { ConfirmActionButton } from "@/components/confirm-action-button";

/** Nút "Hủy đơn" màu đỏ (cùng màu nút Xóa ở Cài đặt), có hộp thoại xác nhận trước khi hủy. */
export function CancelOrderButton({
  action,
  orderId,
  from,
  orderCode,
  consequence,
  label = "Hủy đơn",
}: {
  action: (formData: FormData) => void | Promise<void>;
  orderId: string;
  from?: string;
  orderCode: string;
  /** Hậu quả của việc hủy, hiển thị trong hộp thoại. */
  consequence: string;
  label?: string;
}) {
  return (
    <ConfirmActionButton
      action={action}
      fields={from ? { orderId, from } : { orderId }}
      label={label}
      title={`Hủy đơn ${orderCode}?`}
      message={`Bạn có chắc chắn muốn hủy đơn ${orderCode} không? ${consequence}`}
      confirmLabel="Hủy đơn"
      cancelLabel="Giữ lại đơn"
      buttonClassName="rounded border border-red-700 px-3 py-2 text-sm text-red-700 hover:bg-red-50"
    />
  );
}
