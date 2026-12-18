import type { ReactNode } from "react";
import {
  FlashMessages,
  type FlashSearchParams,
} from "@/components/flash-messages";
import { RowActions, SubmitButton } from "@/components/form-fields";
import { buildBranchColorMap, firstUnusedBranchColorKey } from "@/lib/branch-colors";
import { formatVnd } from "@/lib/money";
import { saveMasterData } from "@/server/master-data";
import {
  listBranches,
  listCameraModels,
  listFilmTypes,
  listPrintServices,
  listTransactionCategories,
  type SettingsEntityName,
} from "@/server/queries/master-data.queries";
import {
  BranchFields,
  CameraModelFields,
  FilmTypeFields,
  PrintServiceFields,
  TransactionCategoryFields,
} from "./entity-fields";

const activeLabel = (active: boolean) => (active ? "Đang dùng" : "Ngưng dùng");

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<FlashSearchParams>;
}) {
  const [branches, models, films, services, categories, flash] = await Promise.all([
    listBranches(),
    listCameraModels(),
    listFilmTypes(),
    listPrintServices(),
    listTransactionCategories(),
    searchParams,
  ]);

  const branchColors = buildBranchColorMap(branches);

  return (
    <div className="mx-auto max-w-6xl space-y-10">
      <header>
        <h1 className="text-2xl font-medium">Cài đặt dữ liệu nền</h1>
      </header>

      <FlashMessages {...flash} />

      <SettingsSection>
        <EntityForm title="Cơ sở mới" entity="branch">
          <BranchFields defaultColor={firstUnusedBranchColorKey(branches.map((b) => b.color))} />
        </EntityForm>
        <EntityList
          title="Cơ sở"
          entity="branch"
          items={branches}
          render={(branch) => (
            <>
              <b className="flex items-center gap-2">
                <span
                  className="inline-block h-3 w-3 rounded-sm border"
                  style={{
                    backgroundColor: branchColors.get(branch.id)?.bg,
                    borderColor: branchColors.get(branch.id)?.border,
                  }}
                />
                {branch.name}
              </b>
              <span>{branch.address ?? "Chưa có địa chỉ"}</span>
            </>
          )}
        />
      </SettingsSection>

      <SettingsSection>
        <EntityForm title="Model máy mới" entity="cameraModel">
          <CameraModelFields />
        </EntityForm>
        <EntityList
          title="Model máy"
          entity="cameraModel"
          items={models}
          render={(model) => (
            <>
              <b>{model.name}</b>
              <span>
                Cọc {formatVnd(model.defaultBookingDeposit)} · {activeLabel(model.active)}
              </span>
            </>
          )}
        />
      </SettingsSection>

      <SettingsSection>
        <EntityForm title="Loại phim mới" entity="filmType">
          <FilmTypeFields />
        </EntityForm>
        <EntityList
          title="Loại phim"
          entity="filmType"
          items={films}
          render={(film) => (
            <>
              <b>{film.name}</b>
              <span>
                {formatVnd(film.defaultSalePrice)} · {activeLabel(film.active)}
              </span>
            </>
          )}
        />
      </SettingsSection>

      <SettingsSection>
        <EntityForm title="Dịch vụ in mới" entity="printService">
          <PrintServiceFields />
        </EntityForm>
        <EntityList
          title="Dịch vụ in"
          entity="printService"
          items={services}
          render={(service) => (
            <>
              <b>{service.name}</b>
              <span>
                {formatVnd(service.unitPrice)} · {activeLabel(service.active)}
              </span>
            </>
          )}
        />
      </SettingsSection>

      <SettingsSection>
        <EntityForm title="Danh mục tài chính mới" entity="transactionCategory">
          <TransactionCategoryFields />
        </EntityForm>
        <EntityList
          title="Danh mục tài chính"
          entity="transactionCategory"
          items={categories}
          render={(category) => (
            <>
              <b>{category.name}</b>
              <span>
                {category.transactionType === "EXPENSE" ? "Chi phí" : "Thu nhập"} ·{" "}
                {activeLabel(category.active)}
              </span>
            </>
          )}
        />
      </SettingsSection>
    </div>
  );
}

/** Mỗi loại dữ liệu nền: form thêm mới bên trái, danh sách bên phải. */
function SettingsSection({ children }: { children: ReactNode }) {
  return <section className="grid gap-6 lg:grid-cols-2">{children}</section>;
}

function EntityForm({
  title,
  entity,
  children,
}: {
  title: string;
  entity: SettingsEntityName;
  children: ReactNode;
}) {
  return (
    <form
      action={saveMasterData}
      className="rounded-lg border border-line bg-white p-5 shadow-sm"
    >
      <h2 className="mb-4 font-medium">{title}</h2>
      <input type="hidden" name="entity" value={entity} />
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
      <SubmitButton className="mt-5">Lưu</SubmitButton>
    </form>
  );
}

function EntityList<T extends { id: string }>({
  title,
  entity,
  items,
  render,
}: {
  title: string;
  entity: SettingsEntityName;
  items: T[];
  render: (item: T) => ReactNode;
}) {
  return (
    <div className="rounded-lg border border-line bg-white p-5">
      <h2 className="mb-4 font-medium">{title}</h2>
      <div className="divide-y divide-line">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-3 py-3 text-sm"
          >
            <div className="grid">{render(item)}</div>
            <RowActions
              editHref={`/settings/${entity}/${item.id}/edit`}
              entity={entity}
              id={item.id}
            />
          </div>
        ))}
        {items.length === 0 && (
          <p className="py-3 text-sm text-ink/50">Chưa có dữ liệu.</p>
        )}
      </div>
    </div>
  );
}
