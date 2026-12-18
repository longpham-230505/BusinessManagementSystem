import { OrderStatus, OrderType, Prisma } from "@prisma/client";
import type { OrderAdjustments } from "@/server/order-adjustments";
import {
  assertDiscountWithinSubtotal,
  sumRentalSubtotal,
} from "@/server/services/order-totals";
import { ORDER_STATUS_LABEL } from "@/lib/labels";
import { prisma } from "@/server/db";
import { BusinessRuleError } from "@/server/errors";
import {
  recordBookingDeposit,
  isDepositPending,
  recordSecurityDeposit,
  settleDeposit,
  type ItemDepositDecision,
  type SecurityDepositKind,
} from "@/server/services/deposit.service";
import { generateOrderCode, withOrderCodeRetry } from "@/server/services/order-code";
import {
  assertCamerasNotOut,
  assertNoRentalConflicts,
  assertReturnTimeFree,
  loadCamerasForRental,
  loadRentableCameras,
  type RentableCamera,
} from "@/server/services/rental-availability";
import {
  diffCameraIds,
  EDITABLE_RENTAL_STATUSES,
  getRentalEditPermissions,
} from "@/server/services/rental-edit-rules";
import {
  calculateRentalPrice,
  resolveRentalDays,
} from "@/server/services/rental-pricing";
import type { Db } from "@/server/services/types";

/**
 * Vòng đời đơn thuê:
 *
 *   PENDING_BOOKING_DEPOSIT → BOOKED → RENTING → RETURNED → COMPLETED
 *
 * Đơn có thể chuyển sang CANCELLED từ bất kỳ trạng thái nào chưa kết thúc.
 * Mỗi hàm public bên dưới là MỘT sự kiện nghiệp vụ và chạy trong MỘT transaction.
 */

/** Trạng thái chưa kết thúc — những trạng thái còn được phép hủy đơn. */
const CANCELLABLE_STATUSES: OrderStatus[] = [
  OrderStatus.PENDING_BOOKING_DEPOSIT,
  OrderStatus.BOOKED,
  OrderStatus.RENTING,
  OrderStatus.RETURNED,
];

// ---------------------------------------------------------------------------
// Chuyển trạng thái
// ---------------------------------------------------------------------------

/**
 * Chuyển đơn thuê từ một trong các trạng thái `allowedFrom` sang `to`.
 *
 * Việc kiểm tra và cập nhật diễn ra trong MỘT câu UPDATE có điều kiện, nên nếu
 * người dùng bấm hai lần hoặc mở hai tab thì chỉ một thao tác được áp dụng.
 */
async function transitionOrder(
  db: Db,
  orderId: string,
  allowedFrom: OrderStatus[],
  to: OrderStatus,
  extraData: Prisma.OrderUpdateManyMutationInput = {}
) {
  const { count } = await db.order.updateMany({
    where: {
      id: orderId,
      orderType: OrderType.RENTAL,
      deletedAt: null,
      status: { in: allowedFrom },
    },
    data: { status: to, ...extraData },
  });

  if (count === 0) {
    // Không cập nhật được: báo rõ đơn không tồn tại hay đang sai trạng thái.
    await assertOrderStatus(db, orderId, allowedFrom);
    throw new BusinessRuleError(
      "Đơn vừa được cập nhật bởi một thao tác khác. Hãy tải lại trang."
    );
  }
}

/** Đảm bảo đơn thuê tồn tại và đang ở một trong các trạng thái `allowed`. */
async function assertOrderStatus(
  db: Db,
  orderId: string,
  allowed: OrderStatus[]
) {
  const order = await db.order.findFirst({
    where: { id: orderId, orderType: OrderType.RENTAL, deletedAt: null },
    select: { status: true },
  });

  if (!order) throw new BusinessRuleError("Không tìm thấy đơn thuê.");
  if (!allowed.includes(order.status)) {
    throw new BusinessRuleError(
      `Đơn đang ở trạng thái "${ORDER_STATUS_LABEL[order.status]}" nên không thể thực hiện thao tác này.`
    );
  }
}

// ---------------------------------------------------------------------------
// Tạo đơn
// ---------------------------------------------------------------------------

export type CreateRentalOrderInput = OrderAdjustments & {
  customerId: string;
  branchId: string;
  cameraIds: string[];
  pickupAt: Date;
  returnDueAt: Date;
  /** Số ngày thuê người dùng chốt; null/undefined = dùng số ngày gợi ý theo thời gian. */
  rentalDays?: number | null;
  notes: string | null;
};

/** Tạo đơn thuê ở trạng thái chờ cọc giữ chỗ và tính sẵn tiền thuê từng máy. */
export async function createRentalOrder(
  input: CreateRentalOrderInput
): Promise<{ id: string }> {
  const { customerId, branchId, cameraIds, pickupAt, returnDueAt, notes } =
    input;
  const adjustments = pickAdjustments(input);

  if (new Set(cameraIds).size !== cameraIds.length) {
    throw new BusinessRuleError("Một máy chỉ được chọn một lần.");
  }
  const rentalDays = resolveRentalDays(pickupAt, returnDueAt, input.rentalDays);

  return withOrderCodeRetry(() =>
    prisma.$transaction(async (db) => {
      const cameras = await loadRentableCameras(db, cameraIds, {
        pickupAt,
        returnDueAt,
      });
      const rentalItems = cameras.map((camera) => buildRentalItem(camera, rentalDays));
      assertDiscountWithinSubtotal(
        adjustments.discountAmount,
        sumRentalSubtotal(
          rentalItems.map((item) => ({ ...item, otherCost: new Prisma.Decimal(0) }))
        )
      );
      const orderCode = await generateOrderCode(db, OrderType.RENTAL);

      return db.order.create({
        data: {
          orderCode,
          orderType: OrderType.RENTAL,
          status: OrderStatus.PENDING_BOOKING_DEPOSIT,
          customerId,
          branchId,
          orderDate: new Date(),
          notes,
          ...adjustments,
          rentalDetail: { create: { pickupAt, returnDueAt, rentalDays } },
          rentalItems: { create: rentalItems },
        },
        select: { id: true },
      });
    })
  );
}

function pickAdjustments(input: OrderAdjustments): OrderAdjustments {
  return {
    discountAmount: input.discountAmount,
    surchargeAmount: input.surchargeAmount,
    surchargeNote: input.surchargeNote,
    shippingFee: input.shippingFee,
  };
}

/** Dòng RentalItem: lưu cả giá tại thời điểm tạo đơn để đổi giá sau này không ảnh hưởng đơn cũ. */
function buildRentalItem(camera: RentableCamera, rentalDays: number) {
  return {
    cameraInstanceId: camera.id,
    unitPrice1day: camera.price1day,
    unitPriceCombo3: camera.priceCombo3,
    ...calculateRentalPrice(rentalDays, camera.price1day, camera.priceCombo3),
  };
}

// ---------------------------------------------------------------------------
// Sửa đơn
// ---------------------------------------------------------------------------

/** Chi phí khác (hư hỏng, vệ sinh...) của một máy trong đơn. */
export type RentalOtherCost = {
  cameraInstanceId: string;
  amount: Prisma.Decimal;
  note: string | null;
};

export type UpdateRentalOrderInput = CreateRentalOrderInput & {
  /** Chi phí khác theo từng máy; bỏ trống = giữ nguyên. Máy không có trong đơn bị bỏ qua. */
  otherCosts?: RentalOtherCost[];
};

/**
 * Sửa đơn thuê (khách, cơ sở, ghi chú, lịch thuê, danh sách máy).
 *
 * Phần nào sửa được tùy trạng thái đơn (xem `rental-edit-rules.ts`). Khi đổi lịch hoặc
 * máy, hệ thống kiểm tra lại double booking (không tính chính đơn này) và tính lại tiền
 * thuê: máy giữ nguyên dùng lại giá đã lưu lúc tạo đơn, máy mới lấy giá hiện tại.
 */
export async function updateRentalOrder(
  orderId: string,
  input: UpdateRentalOrderInput
) {
  const { customerId, branchId, notes, cameraIds, pickupAt, returnDueAt } = input;

  if (cameraIds.length === 0) {
    throw new BusinessRuleError("Hãy chọn ít nhất một máy.");
  }
  if (new Set(cameraIds).size !== cameraIds.length) {
    throw new BusinessRuleError("Một máy chỉ được chọn một lần.");
  }
  const rentalDays = resolveRentalDays(pickupAt, returnDueAt, input.rentalDays);

  await prisma.$transaction(async (db) => {
    // Cập nhật phần đầu trước: câu UPDATE này khóa dòng đơn đến hết transaction,
    // nên hai người cùng sửa một đơn sẽ lần lượt chứ không đè nhau.
    const { count } = await db.order.updateMany({
      where: {
        id: orderId,
        orderType: OrderType.RENTAL,
        deletedAt: null,
        status: { in: EDITABLE_RENTAL_STATUSES },
      },
      data: { customerId, branchId, notes, ...pickAdjustments(input) },
    });
    if (count === 0) {
      throw new BusinessRuleError(
        "Không tìm thấy đơn thuê, hoặc đơn đã hủy nên không thể sửa."
      );
    }

    const order = await db.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        status: true,
        rentalDetail: { select: { pickupAt: true, returnDueAt: true, rentalDays: true } },
        rentalItems: {
          select: {
            id: true,
            cameraInstanceId: true,
            unitPrice1day: true,
            unitPriceCombo3: true,
          },
        },
      },
    });
    const detail = order.rentalDetail;
    const permissions = getRentalEditPermissions(order.status);
    if (!detail || !permissions) {
      throw new BusinessRuleError("Đơn thuê này không thể sửa.");
    }

    const cameraChanges = diffCameraIds(
      order.rentalItems.map((item) => item.cameraInstanceId),
      cameraIds
    );
    const camerasChanged =
      cameraChanges.added.length > 0 || cameraChanges.removed.length > 0;
    const pickupChanged = pickupAt.getTime() !== detail.pickupAt.getTime();
    const returnDueChanged = returnDueAt.getTime() !== detail.returnDueAt.getTime();
    const rentalDaysChanged = rentalDays !== detail.rentalDays;

    if (camerasChanged && !permissions.canChangeCameras) {
      throw new BusinessRuleError("Đơn đã giao máy nên không thể đổi máy.");
    }
    if (pickupChanged && !permissions.canChangePickup) {
      throw new BusinessRuleError(
        "Đơn đã giao máy nên không thể đổi thời điểm nhận máy."
      );
    }
    if (returnDueChanged && !permissions.canChangeReturnDue) {
      throw new BusinessRuleError("Đơn đã trả máy nên không thể đổi hạn trả.");
    }

    if (rentalDaysChanged && !permissions.canChangeReturnDue) {
      throw new BusinessRuleError("Đơn đã trả máy nên không thể đổi số ngày thuê.");
    }

    const scheduleOrCamerasChanged =
      camerasChanged || pickupChanged || returnDueChanged || rentalDaysChanged;

    if (scheduleOrCamerasChanged) {
      // Kiểm tra máy mới và lịch (không tính chính đơn này) trước khi ghi bất cứ thay đổi nào.
      const addedCameras = await loadCamerasForRental(db, cameraChanges.added);
      await assertNoRentalConflicts(db, cameraIds, { pickupAt, returnDueAt }, orderId);

      if (pickupChanged || returnDueChanged || rentalDaysChanged) {
        await db.rentalDetail.update({
          where: { orderId },
          data: { pickupAt, returnDueAt, rentalDays },
        });
      }

      await db.rentalItem.deleteMany({
        where: { orderId, cameraInstanceId: { in: cameraChanges.removed } },
      });

      // Máy giữ nguyên: tính lại tiền theo số ngày mới nhưng dùng giá đã lưu lúc tạo đơn.
      for (const item of order.rentalItems) {
        if (!cameraChanges.kept.includes(item.cameraInstanceId)) continue;
        await db.rentalItem.update({
          where: { id: item.id },
          data: calculateRentalPrice(rentalDays, item.unitPrice1day, item.unitPriceCombo3),
        });
      }

      await db.rentalItem.createMany({
        data: addedCameras.map((camera) => ({
          orderId,
          ...buildRentalItem(camera, rentalDays),
        })),
      });
    }

    // Chi phí khác theo máy (không ảnh hưởng lịch nên sửa được ở mọi trạng thái chưa hủy).
    for (const cost of input.otherCosts ?? []) {
      await db.rentalItem.updateMany({
        where: { orderId, cameraInstanceId: cost.cameraInstanceId },
        data: { otherCost: cost.amount, otherCostNote: cost.amount.isZero() ? null : cost.note },
      });
    }

    // Tiền hàng có thể đã đổi (số ngày, máy, chi phí khác): giảm giá vẫn không được vượt quá.
    const finalItems = await db.rentalItem.findMany({
      where: { orderId },
      select: { rentalFee: true, otherCost: true },
    });
    assertDiscountWithinSubtotal(input.discountAmount, sumRentalSubtotal(finalItems));
  });
}

// ---------------------------------------------------------------------------
// Các sự kiện trong vòng đời
// ---------------------------------------------------------------------------

/** Nhận cọc giữ chỗ: PENDING_BOOKING_DEPOSIT → BOOKED. */
export async function receiveBookingDeposit(input: {
  orderId: string;
  amount: Prisma.Decimal;
  at?: Date;
}) {
  const { orderId, amount, at = new Date() } = input;

  await prisma.$transaction(async (db) => {
    await transitionOrder(
      db,
      orderId,
      [OrderStatus.PENDING_BOOKING_DEPOSIT],
      OrderStatus.BOOKED
    );
    await recordBookingDeposit(db, { orderId, amount, receivedAt: at });
  });
}

/** Giao máy (kèm cọc bảo đảm và CCCD): BOOKED → RENTING. */
export async function startRental(input: {
  orderId: string;
  securityDepositKind: SecurityDepositKind;
  cashAmount: Prisma.Decimal;
  itemDescription: string | null;
  at?: Date;
}) {
  const { orderId, at = new Date() } = input;

  await prisma.$transaction(async (db) => {
    await transitionOrder(
      db,
      orderId,
      [OrderStatus.BOOKED],
      OrderStatus.RENTING
    );
    // Máy còn ở chỗ khách ở đơn khác (chưa nhận trả) thì chưa giao tiếp được.
    await assertCamerasNotOut(db, orderId);
    await recordSecurityDeposit(db, {
      orderId,
      kind: input.securityDepositKind,
      cashAmount: input.cashAmount,
      itemDescription: input.itemDescription,
      receivedAt: at,
    });
    await db.rentalDetail.update({
      where: { orderId },
      data: { idCardReceivedAt: at },
    });
  });
}

/**
 * Nhận máy trả: RENTING → RETURNED. `at` là thời điểm khách trả máy thực tế (mặc định:
 * bây giờ); nhập sớm hơn khi quên bấm trả đúng lúc, để không kéo dài lịch giữ máy
 * chồng lên các đơn thuê sau đó.
 * Máy được trả về cơ sở khác cơ sở hiện tại sẽ tự động ghi CameraMovement
 * và cập nhật cơ sở của máy.
 */
export async function returnRental(input: {
  orderId: string;
  returnBranchId: string;
  at?: Date;
}) {
  const { orderId, returnBranchId, at = new Date() } = input;

  await prisma.$transaction(async (db) => {
    await assertReturnTimeValid(db, orderId, at);
    await transitionOrder(
      db,
      orderId,
      [OrderStatus.RENTING],
      OrderStatus.RETURNED
    );
    await db.rentalDetail.update({
      where: { orderId },
      data: { returnedAt: at, returnBranchId },
    });
    await moveCamerasToBranch(db, orderId, returnBranchId, at);
  });
}

/** Thời điểm trả phải sau giờ nhận máy, không ở tương lai và không đè lên đơn khác của cùng máy. */
async function assertReturnTimeValid(db: Db, orderId: string, returnedAt: Date) {
  // Cho phép lệch nhẹ đồng hồ giữa trình duyệt và server.
  if (returnedAt.getTime() > Date.now() + 5 * 60 * 1000) {
    throw new BusinessRuleError("Thời điểm trả máy không được ở tương lai.");
  }
  const order = await db.order.findFirst({
    where: { id: orderId, orderType: OrderType.RENTAL, deletedAt: null, status: OrderStatus.RENTING },
    select: {
      rentalDetail: { select: { pickupAt: true } },
      rentalItems: { select: { cameraInstanceId: true } },
    },
  });
  // Đơn không tồn tại / sai trạng thái: để `transitionOrder` báo lỗi phù hợp.
  if (!order?.rentalDetail) return;

  const { pickupAt } = order.rentalDetail;
  if (returnedAt.getTime() <= pickupAt.getTime()) {
    throw new BusinessRuleError("Thời điểm trả máy phải sau thời điểm nhận máy.");
  }
  await assertReturnTimeFree(
    db,
    orderId,
    order.rentalItems.map((item) => item.cameraInstanceId),
    { pickupAt, returnedAt }
  );
}

async function moveCamerasToBranch(
  db: Db,
  orderId: string,
  toBranchId: string,
  movedAt: Date
) {
  const items = await db.rentalItem.findMany({
    where: { orderId },
    select: { cameraInstance: { select: { id: true, branchId: true } } },
  });

  for (const { cameraInstance } of items) {
    if (cameraInstance.branchId === toBranchId) continue;

    await db.cameraMovement.create({
      data: {
        cameraInstanceId: cameraInstance.id,
        fromBranchId: cameraInstance.branchId,
        toBranchId,
        orderId,
        movedAt,
      },
    });
    await db.cameraInstance.update({
      where: { id: cameraInstance.id },
      data: { branchId: toBranchId },
    });
  }
}

/**
 * Xử lý (hoàn/giữ) một khoản cọc — làm được sau khi đã trả máy, hoặc khi đơn đã
 * hủy (để hoàn/giữ lại cọc giữ chỗ của đơn bị hủy).
 */
export async function resolveRentalDeposit(input: {
  orderId: string;
  depositId: string;
  refunded: Prisma.Decimal;
  forfeited: Prisma.Decimal;
  note: string | null;
  itemDecision?: ItemDepositDecision;
  at?: Date;
}) {
  const { orderId, at = new Date(), ...settlement } = input;

  await prisma.$transaction(async (db) => {
    await assertOrderStatus(db, orderId, [OrderStatus.RETURNED, OrderStatus.CANCELLED]);
    await settleDeposit(db, { orderId, settledAt: at, ...settlement });
  });
}

/** Hoàn tất đơn: RETURNED → COMPLETED. */
export async function completeRental(input: { orderId: string; at?: Date }) {
  const { orderId, at = new Date() } = input;

  await prisma.$transaction(async (db) => {
    await transitionOrder(db, orderId, [OrderStatus.RETURNED], OrderStatus.COMPLETED, {
      completedAt: at,
    });
    const deposits = await db.deposit.findMany({
      where: { orderId },
      select: { kind: true, resolvedAt: true },
    });
    const pending = deposits.filter(isDepositPending).length;
    if (pending > 0) {
      throw new BusinessRuleError(
        `Còn ${pending} khoản cọc chưa xử lý. Hãy xử lý (hoàn hoặc giữ) trước khi hoàn tất đơn.`
      );
    }
  });
}

/** Hủy đơn và nhả lịch của các máy (để đơn khác có thể thuê lại). */
export async function cancelRental(input: { orderId: string; at?: Date }) {
  const { orderId, at = new Date() } = input;

  await prisma.$transaction(async (db) => {
    await transitionOrder(
      db,
      orderId,
      CANCELLABLE_STATUSES,
      OrderStatus.CANCELLED,
      {
        cancelledAt: at,
      }
    );
    await db.rentalItem.updateMany({
      where: { orderId },
      data: { isBlocking: false },
    });
  });
}
