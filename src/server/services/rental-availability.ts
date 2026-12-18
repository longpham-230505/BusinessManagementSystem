import type { Prisma } from "@prisma/client";
import { BusinessRuleError } from "@/server/errors";
import type { Db } from "@/server/services/types";

export type RentalPeriod = { pickupAt: Date; returnDueAt: Date };

export type RentableCamera = {
  id: string;
  price1day: Prisma.Decimal;
  priceCombo3: Prisma.Decimal;
};

/**
 * Kiểm tra các máy có cho thuê được trong khoảng thời gian `period` hay không
 * và trả về giá thuê của từng máy.
 *
 * Đây là lớp kiểm tra để có thông báo dễ hiểu. Chốt chặn cuối cùng chống double
 * booking là exclusion constraint `no_double_booking` ở database (xử lý cả trường
 * hợp hai người tạo đơn cùng lúc).
 */
export async function loadRentableCameras(
  db: Db,
  cameraIds: string[],
  period: RentalPeriod
): Promise<RentableCamera[]> {
  const cameras = await loadCamerasForRental(db, cameraIds);
  await assertNoRentalConflicts(db, cameraIds, period);
  return cameras;
}

/** Các máy phải tồn tại và còn sử dụng được; trả về kèm giá thuê hiện tại của từng máy. */
export async function loadCamerasForRental(
  db: Db,
  cameraIds: string[]
): Promise<RentableCamera[]> {
  const cameras = await db.cameraInstance.findMany({
    where: { id: { in: cameraIds }, deletedAt: null },
    select: {
      id: true,
      assetCode: true,
      status: true,
      active: true,
      price1day: true,
      priceCombo3: true,
    },
  });

  if (cameras.length !== cameraIds.length) {
    throw new BusinessRuleError("Một hoặc nhiều máy không còn tồn tại.");
  }

  const unusable = cameras.find(
    (camera) => camera.status === "RETIRED" || !camera.active
  );
  if (unusable) {
    throw new BusinessRuleError(
      `Máy ${unusable.assetCode} đã ngừng sử dụng và không thể cho thuê.`
    );
  }

  return cameras;
}

/**
 * Báo lỗi nếu máy nào đang có đơn thuê (còn hiệu lực) chồng lấn với `period`.
 * Khi sửa đơn, truyền `excludeOrderId` để đơn đang sửa không tự xung đột với chính nó.
 */
export async function assertNoRentalConflicts(
  db: Db,
  cameraIds: string[],
  period: RentalPeriod,
  excludeOrderId?: string
) {
  const conflictingCodes = await findConflictingAssetCodes(
    db,
    cameraIds,
    period,
    excludeOrderId
  );
  if (conflictingCodes.length > 0) {
    throw new BusinessRuleError(
      `Máy ${conflictingCodes.join(", ")} đã có lịch thuê trùng thời gian.`
    );
  }
}

/**
 * Các dòng thuê (còn hiệu lực) của `cameraIds` chồng lấn với `period`, kèm mã máy và mã đơn.
 * Đơn đã trả máy tính đến `returnedAt`, chưa trả thì tính đến `returnDueAt`.
 */
async function findOverlappingItems(
  db: Db,
  cameraIds: string[],
  { pickupAt, returnDueAt }: RentalPeriod,
  excludeOrderId?: string
) {
  return db.rentalItem.findMany({
    where: {
      cameraInstanceId: { in: cameraIds },
      isBlocking: true,
      order: {
        ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}),
        rentalDetail: {
          pickupAt: { lt: returnDueAt },
          OR: [
            { returnedAt: { gt: pickupAt } },
            { returnedAt: null, returnDueAt: { gt: pickupAt } },
          ],
        },
      },
    },
    select: {
      cameraInstance: { select: { assetCode: true } },
      order: { select: { orderCode: true } },
    },
  });
}

async function findConflictingAssetCodes(
  db: Db,
  cameraIds: string[],
  period: RentalPeriod,
  excludeOrderId?: string
): Promise<string[]> {
  const items = await findOverlappingItems(db, cameraIds, period, excludeOrderId);
  return [...new Set(items.map((item) => item.cameraInstance.assetCode))];
}

/**
 * Khi nhận trả máy: thời điểm trả thực tế kéo dài lịch giữ máy của đơn này đến `returnedAt`.
 * Báo lỗi (nêu rõ mã đơn trùng) nếu khoảng đó chồng lên đơn khác của cùng máy.
 */
export async function assertReturnTimeFree(
  db: Db,
  orderId: string,
  cameraIds: string[],
  period: { pickupAt: Date; returnedAt: Date }
) {
  const items = await findOverlappingItems(
    db,
    cameraIds,
    { pickupAt: period.pickupAt, returnDueAt: period.returnedAt },
    orderId
  );
  if (items.length === 0) return;

  const orderCodes = [...new Set(items.map((item) => item.order.orderCode))];
  throw new BusinessRuleError(
    `Thời điểm trả máy trùng lịch thuê của đơn ${orderCodes.join(", ")}. ` +
      "Hãy nhập thời điểm trả thực tế sớm hơn (trước giờ nhận máy của đơn đó)."
  );
}

/**
 * Không cho giao máy nếu máy đang ở chỗ khách ở một đơn khác (đã giao, chưa nhận trả).
 * Phải nhận trả máy ở đơn đó trước.
 */
export async function assertCamerasNotOut(db: Db, orderId: string) {
  const out = await db.rentalItem.findFirst({
    where: {
      isBlocking: true,
      order: {
        id: { not: orderId },
        status: "RENTING",
        deletedAt: null,
        rentalDetail: { returnedAt: null },
      },
      cameraInstance: { rentalItems: { some: { orderId } } },
    },
    select: {
      cameraInstance: { select: { assetCode: true } },
      order: { select: { id: true, orderCode: true } },
    },
  });
  if (out) {
    throw new BusinessRuleError(
      `Máy ${out.cameraInstance.assetCode} đang được giao cho đơn ${out.order.orderCode} và chưa nhận trả. ` +
        "Hãy nhận trả máy ở đơn đó trước.",
      { orderId: out.order.id, orderCode: out.order.orderCode }
    );
  }
}
