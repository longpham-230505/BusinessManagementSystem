"use server";

import { FormReader } from "@/lib/form-reader";
import { BusinessRuleError } from "@/server/errors";
import {
  attempt,
  redirectWithError,
  redirectWithNotice,
} from "@/server/form-action";
import { readOrderAdjustments } from "@/server/order-adjustments";
import {
  ITEM_DEPOSIT_DECISIONS,
  SECURITY_DEPOSIT_KINDS,
} from "@/server/services/deposit.service";
import {
  cancelRental,
  completeRental,
  createRentalOrder,
  receiveBookingDeposit,
  resolveRentalDeposit,
  returnRental,
  startRental,
  updateRentalOrder,
  type CreateRentalOrderInput,
  type RentalOtherCost,
} from "@/server/services/rental.service";

/**
 * Server Actions của đơn thuê. Mỗi action chỉ làm 3 việc:
 * đọc form → gọi service → chuyển trang. Logic nghiệp vụ nằm trong `services/`.
 */

const ORDERS_PATH = "/orders";
const NEW_ORDER_PATH = "/orders/new/rental";
const orderDetailPath = (orderId: string) => `/orders/${orderId}`;

// ---------------------------------------------------------------------------
// Tạo đơn
// ---------------------------------------------------------------------------

function readCreateRentalOrderForm(form: FormReader): CreateRentalOrderInput {
  const cameraIds = form.textList("cameraIds");
  if (cameraIds.length === 0) {
    throw new BusinessRuleError("Hãy chọn ít nhất một máy.");
  }

  return {
    customerId: form.requiredText("customerId", "Khách hàng"),
    branchId: form.requiredText("branchId", "Cơ sở giao máy"),
    cameraIds,
    pickupAt: form.requiredDateTime("pickupAt", "Thời điểm nhận máy"),
    returnDueAt: form.requiredDateTime("returnDueAt", "Hạn trả máy"),
    rentalDays: form.text("rentalDays") === null ? null : form.positiveInt("rentalDays", "Số ngày thuê"),
    ...readOrderAdjustments(form),
    notes: form.text("notes"),
  };
}

/** Chi phí khác của từng máy (chỉ có trong form sửa đơn). */
function readOtherCosts(form: FormReader): RentalOtherCost[] {
  return form.rows(["otherCostCameraId", "otherCost", "otherCostNote"]).map((row) => ({
    cameraInstanceId: row.requiredText("otherCostCameraId", "Máy"),
    amount: row.vndOrZero("otherCost", "Chi phí khác"),
    note: row.text("otherCostNote"),
  }));
}

export async function createRentalOrderAction(formData: FormData) {
  const form = new FormReader(formData);

  const result = await attempt(() =>
    createRentalOrder(readCreateRentalOrderForm(form))
  );
  if (!result.ok) redirectWithError(NEW_ORDER_PATH, result.message);

  redirectWithNotice(
    orderDetailPath(result.value.id),
    "Đã tạo đơn thuê. Hãy nhận cọc giữ chỗ để xác nhận đặt máy.",
    [ORDERS_PATH]
  );
}

export async function updateRentalOrderAction(formData: FormData) {
  const form = new FormReader(formData);
  const orderId = String(formData.get("orderId") ?? "");

  const result = await attempt(() =>
    updateRentalOrder(orderId, {
      ...readCreateRentalOrderForm(form),
      otherCosts: readOtherCosts(form),
    })
  );
  if (!result.ok) redirectWithError(`/orders/${orderId}/edit`, result.message);

  redirectWithNotice(orderDetailPath(orderId), "Đã cập nhật đơn thuê.", [ORDERS_PATH]);
}

// ---------------------------------------------------------------------------
// Các sự kiện trong vòng đời đơn
// ---------------------------------------------------------------------------

/**
 * Khung chung của mọi sự kiện trên trang chi tiết đơn: đọc `orderId`, chạy sự
 * kiện, rồi quay lại trang chi tiết kèm thông báo thành công hoặc lỗi.
 */
async function handleOrderEvent(
  formData: FormData,
  successNotice: string,
  runEvent: (orderId: string, form: FormReader) => Promise<void>
) {
  const form = new FormReader(formData);
  const detailPath = orderDetailPath(String(formData.get("orderId") ?? ""));
  // Đơn đang xử lý dở (nếu người dùng mở đơn này từ một thông báo lỗi của đơn khác).
  const from = form.text("from");
  const extraQuery: Record<string, string> = from ? { from } : {};

  const result = await attempt(() =>
    runEvent(form.requiredText("orderId", "Đơn hàng"), form)
  );
  if (!result.ok) {
    redirectWithError(detailPath, result.message, result.relatedOrder, extraQuery);
  }

  redirectWithNotice(detailPath, successNotice, [ORDERS_PATH], extraQuery);
}

export async function receiveBookingDepositAction(formData: FormData) {
  await handleOrderEvent(
    formData,
    "Đã ghi nhận cọc giữ chỗ.",
    (orderId, form) =>
      receiveBookingDeposit({
        orderId,
        amount: form.vndOrZero("amount", "Số tiền cọc giữ chỗ"),
      })
  );
}

export async function startRentalAction(formData: FormData) {
  await handleOrderEvent(formData, "Đã giao máy cho khách.", (orderId, form) =>
    startRental({
      orderId,
      securityDepositKind: form.oneOf(
        "securityDepositKind",
        "Loại cọc bảo đảm",
        SECURITY_DEPOSIT_KINDS
      ),
      cashAmount: form.vndOrZero("cashAmount", "Số tiền cọc"),
      itemDescription: form.text("itemDescription"),
    })
  );
}

export async function returnRentalAction(formData: FormData) {
  await handleOrderEvent(formData, "Đã nhận máy trả.", (orderId, form) =>
    returnRental({
      orderId,
      returnBranchId: form.requiredText("returnBranchId", "Cơ sở nhận máy"),
      at: form.requiredDateTime("returnedAt", "Thời điểm trả máy"),
    })
  );
}

export async function resolveDepositAction(formData: FormData) {
  await handleOrderEvent(formData, "Đã xử lý khoản cọc.", (orderId, form) =>
    resolveRentalDeposit({
      orderId,
      depositId: form.requiredText("depositId", "Khoản cọc"),
      refunded: form.vndOrZero("refunded", "Số tiền hoàn"),
      forfeited: form.vndOrZero("forfeited", "Số tiền giữ lại"),
      note: form.text("resolutionNote"),
      // Chỉ cọc tài sản có lựa chọn này; cọc tiền không gửi trường này.
      itemDecision:
        form.text("itemDecision") === null
          ? undefined
          : form.oneOf("itemDecision", "Hoàn hoặc giữ tài sản", ITEM_DEPOSIT_DECISIONS),
    })
  );
}

export async function completeRentalAction(formData: FormData) {
  await handleOrderEvent(formData, "Đã hoàn tất đơn thuê.", (orderId) =>
    completeRental({ orderId })
  );
}

export async function cancelRentalAction(formData: FormData) {
  await handleOrderEvent(formData, "Đã hủy đơn thuê.", (orderId) =>
    cancelRental({ orderId })
  );
}
