import type { OrderStatus } from "@prisma/client";
import { toVnDateTimeLocal } from "@/lib/datetime";
import { DEPOSIT_KIND_LABEL } from "@/lib/labels";
import { formatVnd } from "@/lib/money";
import {
  cancelRentalAction,
  completeRentalAction,
  receiveBookingDepositAction,
  resolveDepositAction,
  returnRentalAction,
  startRentalAction,
} from "@/server/rental-actions";
import type { RentalOrderDetail } from "@/server/queries/rental-orders.queries";
import { isDepositPending } from "@/server/services/deposit.service";
import { sumBookingDeposits } from "@/server/services/order-totals";
import { CancelOrderButton } from "./cancel-order-button";
import { CompleteOrderButton } from "./complete-order-button";
import { EventForm, INLINE_INPUT_CLASS, InlineField } from "./event-form";

const FINISHED_STATUSES: OrderStatus[] = ["COMPLETED", "CANCELLED"];

type Branch = { id: string; name: string };

/** Các thao tác khả dụng ở trạng thái hiện tại của đơn thuê. */
export function LifecyclePanel({
  order,
  branches,
  from,
}: {
  order: RentalOrderDetail;
  branches: Branch[];
  /** Đơn đang xử lý dở (nếu mở đơn này từ thông báo lỗi của đơn khác). */
  from?: string;
}) {
  const canCancel = !FINISHED_STATUSES.includes(order.status);

  return (
    <section className="space-y-4 rounded border border-line bg-white p-5">
      <h2 className="font-medium">Thao tác vòng đời</h2>

      {order.status === "PENDING_BOOKING_DEPOSIT" && (
        <BookingDepositForm
          from={from}
          orderId={order.id}
          defaultAmount={suggestBookingDeposit(order)}
        />
      )}
      {order.status === "BOOKED" && <StartRentalForm orderId={order.id} from={from} />}
      {order.status === "RENTING" && (
        <ReturnRentalForm
          from={from}
          orderId={order.id}
          branches={branches}
          overdue={!!order.rentalDetail && order.rentalDetail.returnDueAt.getTime() < Date.now()}
        />
      )}
      {order.status === "RETURNED" && <SettlementSection order={order} from={from} />}
      {order.status === "CANCELLED" && <CancelledDepositSection order={order} from={from} />}

      {canCancel && (
        <CancelOrderButton
          action={cancelRentalAction}
          orderId={order.id}
          from={from}
          orderCode={order.orderCode}
          consequence="Lịch giữ máy của đơn sẽ được nhả để đơn khác có thể thuê."
        />
      )}
    </section>
  );
}

/** Cọc giữ chỗ gợi ý = tổng cọc mặc định theo dòng máy của các máy trong đơn. */
function suggestBookingDeposit(order: RentalOrderDetail): string {
  return sumBookingDeposits(
    order.rentalItems.map((item) => item.cameraInstance.cameraModel)
  ).toString();
}

function BookingDepositForm({
  orderId,
  defaultAmount,
  from,
}: {
  orderId: string;
  defaultAmount: string;
  from?: string;
}) {
  return (
    <EventForm
      orderId={orderId}
      from={from}
      action={receiveBookingDepositAction}
      submitLabel="Nhận cọc giữ chỗ"
    >
      <InlineField label="Số tiền (gợi ý theo số máy, có thể sửa)">
        <input
          required
          name="amount"
          type="number"
          min="0"
          defaultValue={defaultAmount}
          className={`${INLINE_INPUT_CLASS} w-36`}
        />
      </InlineField>
    </EventForm>
  );
}

function StartRentalForm({ orderId, from }: { orderId: string; from?: string }) {
  return (
    <EventForm
      orderId={orderId}
      from={from}
      action={startRentalAction}
      submitLabel="Giao máy"
    >
      <InlineField label="Cọc bảo đảm">
        <select name="securityDepositKind" className={INLINE_INPUT_CLASS}>
          <option value="SECURITY_NONE">
            {DEPOSIT_KIND_LABEL.SECURITY_NONE}
          </option>
          <option value="SECURITY_CASH">
            {DEPOSIT_KIND_LABEL.SECURITY_CASH}
          </option>
          <option value="SECURITY_ITEM">
            {DEPOSIT_KIND_LABEL.SECURITY_ITEM}
          </option>
        </select>
      </InlineField>
      <InlineField label="Tiền">
        <input
          name="cashAmount"
          type="number"
          min="0"
          defaultValue="0"
          className={`${INLINE_INPUT_CLASS} w-28`}
        />
      </InlineField>
      <InlineField label="Mô tả tài sản">
        <input name="itemDescription" className={INLINE_INPUT_CLASS} />
      </InlineField>
    </EventForm>
  );
}

function ReturnRentalForm({
  orderId,
  branches,
  overdue,
  from,
}: {
  orderId: string;
  branches: Branch[];
  overdue: boolean;
  from?: string;
}) {
  return (
    <>
      {overdue && (
        <p className="text-sm text-amber-700">
          Đơn đã quá hạn trả. Nếu khách đã trả máy từ trước, hãy nhập đúng thời điểm trả thực tế
          (không để mặc định là bây giờ) để không chiếm lịch của các đơn sau.
        </p>
      )}
      <ReturnRentalFormFields orderId={orderId} branches={branches} from={from} />
    </>
  );
}

function ReturnRentalFormFields({
  orderId,
  branches,
  from,
}: {
  orderId: string;
  branches: Branch[];
  from?: string;
}) {
  return (
    <EventForm
      orderId={orderId}
      from={from}
      action={returnRentalAction}
      submitLabel="Nhận trả máy"
    >
      <InlineField label="Cơ sở nhận">
        <select required name="returnBranchId" className={INLINE_INPUT_CLASS}>
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </select>
      </InlineField>
      <InlineField label="Thời điểm trả">
        <input
          required
          name="returnedAt"
          type="datetime-local"
          defaultValue={toVnDateTimeLocal(new Date())}
          className={INLINE_INPUT_CLASS}
        />
      </InlineField>
    </EventForm>
  );
}

/** Các form xử lý (hoàn/giữ) từng khoản cọc chưa giải quyết của đơn. */
function DepositResolutionForms({ order, from }: { order: RentalOrderDetail; from?: string }) {
  const unresolvedDeposits = order.deposits.filter(isDepositPending);

  return (
    <div className="space-y-2">
      {unresolvedDeposits.map((deposit) => (
        <EventForm
          key={deposit.id}
          from={from}
          orderId={order.id}
          action={resolveDepositAction}
          submitLabel="Xử lý cọc"
        >
          <input type="hidden" name="depositId" value={deposit.id} />
          {deposit.kind === "SECURITY_ITEM" ? (
            <>
              <span className="text-sm">
                {DEPOSIT_KIND_LABEL[deposit.kind]}: {deposit.itemDescription}
              </span>
              {/* Radio cùng tên: luôn có đúng một lựa chọn, mặc định là Hoàn. */}
              <label className="flex items-center gap-1.5 text-sm">
                <input type="radio" name="itemDecision" value="RETURN" defaultChecked />
                Hoàn
              </label>
              <label className="flex items-center gap-1.5 text-sm">
                <input type="radio" name="itemDecision" value="KEEP" />
                Giữ
              </label>
            </>
          ) : (
            <>
              <span className="text-sm">
                {DEPOSIT_KIND_LABEL[deposit.kind]}: đã nhận{" "}
                {formatVnd(deposit.amountReceived)}
              </span>
              <InlineField label="Hoàn">
                <input
                  name="refunded"
                  type="number"
                  min="0"
                  max={deposit.amountReceived.toString()}
                  defaultValue={deposit.amountReceived.toString()}
                  className={`${INLINE_INPUT_CLASS} w-28`}
                />
              </InlineField>
              <InlineField label="Giữ">
                <input
                  name="forfeited"
                  type="number"
                  min="0"
                  max={deposit.amountReceived.toString()}
                  defaultValue="0"
                  className={`${INLINE_INPUT_CLASS} w-28`}
                />
              </InlineField>
            </>
          )}
          <input
            name="resolutionNote"
            placeholder="Lý do"
            className="rounded border border-line p-2 text-sm"
          />
        </EventForm>
      ))}
    </div>
  );
}

/** Đơn đã hủy nhưng còn cọc chưa xử lý (thường là cọc giữ chỗ): cho hoàn/giữ cọc. */
function CancelledDepositSection({ order, from }: { order: RentalOrderDetail; from?: string }) {
  if (!order.deposits.some(isDepositPending)) return null;

  return (
    <div className="space-y-2">
      <p className="text-sm text-ink/70">
        Đơn đã hủy — hãy hoàn hoặc giữ lại các khoản cọc đã nhận.
      </p>
      <DepositResolutionForms order={order} from={from} />
    </div>
  );
}

/** Sau khi trả máy: xử lý từng khoản cọc chưa giải quyết, rồi hoàn tất đơn. */
function SettlementSection({ order, from }: { order: RentalOrderDetail; from?: string }) {
  return (
    <>
      <DepositResolutionForms order={order} from={from} />
      <CompleteOrderButton
        action={completeRentalAction}
        orderId={order.id}
        from={from}
        unresolvedCount={order.deposits.filter(isDepositPending).length}
      />
    </>
  );
}
