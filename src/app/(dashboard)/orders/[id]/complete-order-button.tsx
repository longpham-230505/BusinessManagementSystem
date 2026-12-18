"use client";

import { useState } from "react";
import { Modal, PRIMARY_BUTTON_CLASS } from "@/components/modal";

/**
 * Nút "Hoàn tất đơn". Còn khoản cọc chưa xử lý thì không gửi form mà mở cảnh báo nhỏ
 * yêu cầu xử lý cọc trước (server cũng chặn, đây chỉ là nhắc sớm).
 */
export function CompleteOrderButton({
  action,
  orderId,
  from,
  unresolvedCount,
}: {
  action: (formData: FormData) => void | Promise<void>;
  orderId: string;
  from?: string;
  unresolvedCount: number;
}) {
  const [warning, setWarning] = useState(false);
  const blocked = unresolvedCount > 0;

  return (
    <>
      <form action={action}>
        <input type="hidden" name="orderId" value={orderId} />
        {from && <input type="hidden" name="from" value={from} />}
        <button
          type={blocked ? "button" : "submit"}
          onClick={blocked ? () => setWarning(true) : undefined}
          className="rounded bg-accent px-3 py-2 text-sm text-paper"
        >
          Hoàn tất đơn
        </button>
      </form>
      {warning && (
        <Modal title="Chưa thể hoàn tất đơn" onClose={() => setWarning(false)} widthClass="max-w-sm">
          <p className="text-sm text-ink/80">
            Còn {unresolvedCount} khoản cọc chưa xử lý. Hãy xử lý (hoàn hoặc giữ) các khoản cọc trước khi
            hoàn tất đơn.
          </p>
          <div className="mt-5 flex justify-end">
            <button type="button" onClick={() => setWarning(false)} className={PRIMARY_BUTTON_CLASS}>
              Đã hiểu
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
