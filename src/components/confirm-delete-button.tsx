"use client";

import { ConfirmActionButton } from "@/components/confirm-action-button";

/** Nút "Xóa" có bước xác nhận (xem `ConfirmActionButton`). */
export function ConfirmDeleteButton({
  action,
  fields,
  title = "Xác nhận xóa",
  message = "Bạn có chắc chắn muốn xóa mục này không?",
  buttonTitle,
}: {
  action: (formData: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  title?: string;
  message?: string;
  buttonTitle?: string;
}) {
  return (
    <ConfirmActionButton
      action={action}
      fields={fields}
      label="Xóa"
      title={title}
      message={message}
      buttonTitle={buttonTitle}
    />
  );
}
