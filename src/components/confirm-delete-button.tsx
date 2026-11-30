"use client";

import { useId, useState } from "react";
import { Modal } from "@/components/modal";

/**
 * Nút "Xóa" có bước xác nhận: bấm nút chỉ mở hộp thoại, chỉ khi bấm "Xóa" trong hộp thoại
 * thì form mới được gửi đi. `action` là server action sẵn có, `fields` là các input ẩn của nó.
 */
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
  const [open, setOpen] = useState(false);
  const formId = useId();

  return (
    <>
      <form id={formId} action={action} onSubmit={() => setOpen(false)}>
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
      </form>
      <button type="button" className="text-red-700" title={buttonTitle} onClick={() => setOpen(true)}>
        Xóa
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
              Hủy
            </button>
            <button
              type="submit"
              form={formId}
              className="rounded bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
            >
              Xóa
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
