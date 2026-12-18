"use client";

import { useId, useState } from "react";
import { Modal } from "@/components/modal";

/**
 * Nút có bước xác nhận: bấm nút chỉ mở hộp thoại, chỉ khi bấm nút xác nhận trong hộp thoại
 * thì form mới được gửi đi. `action` là server action sẵn có, `fields` là các input ẩn của nó.
 * Dùng cho các thao tác khó hoàn tác (xóa mục, hủy đơn...).
 */
export function ConfirmActionButton({
  action,
  fields,
  label,
  title,
  message,
  confirmLabel = label,
  cancelLabel = "Hủy",
  buttonClassName = "text-red-700",
  buttonTitle,
}: {
  action: (formData: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  label: string;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  buttonClassName?: string;
  buttonTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const formId = useId();

  return (
    <>
      <form id={formId} action={action} onSubmit={() => setOpen(false)}>
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
      </form>
      <button type="button" className={buttonClassName} title={buttonTitle} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)} widthClass="max-w-sm">
          <p className="text-sm text-ink/80">{message}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded border border-line px-4 py-2 text-sm hover:bg-ink/5"
            >
              {cancelLabel}
            </button>
            <button
              type="submit"
              form={formId}
              className="rounded bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
            >
              {confirmLabel}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
