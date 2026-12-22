import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { insightsApi, type IngredientInsight } from '@/api/endpoints/insights'
import { Badge } from '@/components/Badge'
import { ChipGroup } from '@/components/ChipGroup'
import { CompactTable } from '@/components/CompactTable'
import { DataTable } from '@/components/DataTable'
import { SupplierLink } from '@/components/DetailLink'
import { ErrorState } from '@/components/ErrorState'
import { LinkButton } from '@/components/LinkButton'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { SectionCard } from '@/components/SectionCard'
import { StatusTile } from '@/components/StatusTile'
import { MOVEMENT_TYPE_LABEL } from '@/constants/labels'
import { PERMISSIONS } from '@/constants/permissions'
import { useCategories, useIngredientNames, useSuppliers, useUnits, useZones } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { useUserNames } from '@/hooks/useUserNames'
import { PriceChart } from '@/components/PriceChart'
import { zoneMinimumOf } from '@/utils/zoneMinimum'
import { WeekdayUsageCard } from './components/WeekdayUsageCard'
import { IN_MOVEMENT_TYPES } from '@/types/entities'
import { daysBetween, formatCalendarDate, formatShortDateTime, today } from '@/utils/calendarDate'
import { formatCurrency, formatDate, formatFactor, formatNumber, formatQuantity } from '@/utils/format'
import { formatPackBreakdown } from '@/utils/units'
import { formatMovementReason } from '@/utils/ingredientFormat'

type Tab = 'movements' | 'suppliers' | 'menus'

const PRICE_COLOR = '#2563eb'

export function IngredientDetailPage() {
  const { id = '' } = useParams<{ id: string }>()
  const [tab, setTab] = useState<Tab>('movements')
  const canEdit = usePermission(PERMISSIONS.INGREDIENTS_UPDATE)
  const canOrder = usePermission(PERMISSIONS.PURCHASING_CREATE)
  const canMove = usePermission(PERMISSIONS.INVENTORY_CREATE)
  const canRequest = usePermission(PERMISSIONS.REQUISITION_CREATE)
  const canCompare = usePermission(PERMISSIONS.PURCHASING_READ)
  const { byId, units, unitName, ingredients } = useIngredientNames()
  const { nameByCode: unitNames } = useUnits()
  const { nameOf: supplierName } = useSuppliers()
  const { nameOf: zoneName } = useZones()
  const userNames = useUserNames()
  const { rows: categories } = useCategories()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['inventory', 'insight', id],
    queryFn: () => insightsApi.ingredient(id),
  })

  if (isLoading || (!ingredients && !error)) {
    return <LoadingState />
  }
  const ingredient = byId.get(id)
  if (!data || !ingredient) {
    return (
      <ErrorState
        error={error}
        onRetry={() => void refetch()}
        itemLabel="วัตถุดิบ"
        backTo={{ path: '/inventory/balances', label: 'กลับไปสต๊อกคงเหลือ' }}
      />
    )
  }

  const unit = unitName(id)
  const suppliers = data.purchases?.suppliers ?? []
  const usual = suppliers.find((row) => row.supplierId === data.purchases?.usualSupplierId) ?? suppliers[0]
  const category = categories?.find((row) => row._id === ingredient.categoryId)
  const breakdown = formatPackBreakdown(data.quantity, ingredient, units)
  const stockTone = data.status === 'OUT_OF_STOCK' ? 'danger' : data.status === 'LOW_STOCK' ? 'warning' : 'default'
  const scope = data.isWholeRestaurant ? 'ทั้งร้าน' : 'ในโซนของคุณ'
  const tabs: Array<{ value: Tab; label: string }> = [
    { value: 'movements', label: 'ความเคลื่อนไหว' },
    ...(data.purchases ? [{ value: 'suppliers' as const, label: 'Supplier ที่เคยซื้อ' }] : []),
    ...(data.menus ? [{ value: 'menus' as const, label: 'ใช้ในเมนูไหน' }] : []),
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={ingredient.name}
        badge={ingredient.status === 'INACTIVE' ? <Badge>ปิดใช้งาน</Badge> : undefined}
        description={[
          `รหัส ${ingredient.code}`,
          category?.name,
          data.purchases?.usualSupplierId ? `ซื้อประจำจาก ${supplierName(data.purchases.usualSupplierId)}` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          canEdit ? (
            <LinkButton to={`/master-data/ingredients?edit=${id}`} variant="secondary">
              แก้ไขวัตถุดิบ
            </LinkButton>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatusTile
          label={`คงเหลือ${scope}`}
          value={formatQuantity(data.quantity, unit)}
          hint={
            data.status === 'NORMAL' || ingredient.minimumStock <= 0
              ? (breakdown ?? (ingredient.minimumStock > 0 ? `ขั้นต่ำ ${formatQuantity(ingredient.minimumStock, unit)}` : 'ยังไม่ตั้งขั้นต่ำ'))
              : `ทั้งร้านถึงขั้นต่ำ ${formatQuantity(ingredient.minimumStock, unit)} แล้ว`
          }
          tone={stockTone}
        />
        <StatusTile
          label="พอใช้อีก"
          value={data.daysLeft === null ? '-' : data.daysLeft === 0 ? 'ไม่ถึง 1 วัน' : `${formatNumber(data.daysLeft)} วัน`}
          hint={
            data.averageDailyUsage > 0
              ? `ทั้งร้านใช้เฉลี่ยวันละ ${formatQuantity(data.averageDailyUsage, unit)}`
              : 'ยังไม่มีการใช้ให้คำนวณ'
          }
          tone={data.daysLeft !== null && data.daysLeft <= 3 ? 'warning' : 'default'}
        />
        <StatusTile
          label="ราคาเฉลี่ย"
          value={ingredient.defaultCost > 0 ? formatCurrency(ingredient.defaultCost) : 'ยังไม่มีราคา'}
          hint={ingredient.defaultCost > 0 ? `ต่อ${unit} มูลค่ารวม ${formatCurrency(data.value)}` : 'มูลค่าสต๊อกจะนับเป็น 0'}
        />
        <StatusTile
          label="ของเสียเดือนนี้"
          value={formatCurrency(data.waste.value)}
          hint={data.waste.count > 0 ? `${formatQuantity(data.waste.quantity, unit)} จาก ${formatNumber(data.waste.count)} ครั้ง` : 'ไม่มีของเสีย'}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <SectionCard
          title="อยู่ที่ไหนบ้าง"
          subtitle={`รวม ${formatQuantity(data.quantity, unit)}${data.isWholeRestaurant ? '' : ' เฉพาะโซนที่คุณดูแล'}`}
          className="xl:col-span-2"
        >
          <CompactTable
            rows={data.zones}
            rowKey={(row) => row.zoneId}
            emptyMessage={data.isWholeRestaurant ? 'ไม่มีของเหลือในทุกโซน' : 'ไม่มีของในโซนของคุณ'}
            columns={[
              { key: 'zone', header: 'โซน', render: (row) => <span className="font-medium">{zoneName(row.zoneId)}</span> },
              { key: 'quantity', header: 'คงเหลือ', isNumber: true, render: (row) => formatQuantity(row.quantity, unit) },
              ...(ingredient.zoneMinimums?.length
                ? [
                    {
                      key: 'minimum',
                      header: 'ขั้นต่ำ',
                      isNumber: true,
                      render: (row: IngredientInsight['zones'][number]) => {
                        const minimum = zoneMinimumOf(ingredient, row.zoneId)
                        return minimum > 0 ? <span className={row.quantity <= minimum ? 'font-semibold text-amber-700' : undefined}>{formatNumber(minimum)}</span> : '-'
                      },
                    },
                  ]
                : []),
              { key: 'expires', header: 'หมดอายุก่อนสุด', render: (row) => <ExpiryCell expiresOn={row.expiresOn} /> },
            ]}
          />
          <div className="flex flex-wrap gap-2">
            {canOrder ? <LinkButton to={`/purchasing/new?ingredientId=${id}${usual ? `&supplierId=${usual.supplierId}` : ''}`}>สั่งซื้อ</LinkButton> : null}
            {canMove ? (
              <>
                <LinkButton to="/inventory/stock-in" variant="secondary">
                  รับเข้า
                </LinkButton>
                <LinkButton to="/inventory/stock-out" variant="secondary">
                  จ่ายออก
                </LinkButton>
              </>
            ) : canRequest ? (
              <LinkButton to="/requisitions/new" state={{ items: [{ ingredientId: id }] }} variant="secondary">
                เบิก
              </LinkButton>
            ) : null}
          </div>
        </SectionCard>

        {data.purchases ? (
          <SectionCard
            title="ราคาที่ซื้อจริง"
            subtitle={usual ? `${supplierName(usual.supplierId)} บาทต่อ${unit} ${formatNumber(usual.history.length)} ครั้งล่าสุด` : undefined}
            link={canCompare && usual ? { to: `/purchasing/prices?ingredientId=${id}`, label: 'เทียบทุกเจ้า' } : undefined}
            className="xl:col-span-3"
          >
            {usual && usual.history.length > 1 ? (
              <PriceChart
                label={`ราคาซื้อ ${ingredient.name} จาก ${supplierName(usual.supplierId)}`}
                series={[{ id: usual.supplierId, name: supplierName(usual.supplierId), color: PRICE_COLOR, points: usual.history }]}
              />
            ) : (
              <p className="rounded-xl bg-white/60 px-4 py-6 text-center text-sm text-text-secondary">
                {usual
                  ? `ซื้อครั้งเดียว ${formatDate(usual.lastAt)} ราคา ${formatCurrency(usual.lastCost)} กราฟจะขึ้นเมื่อซื้อครั้งที่สอง`
                  : 'ยังไม่มีการรับเข้าที่ระบุ Supplier และราคา'}
              </p>
            )}
          </SectionCard>
        ) : null}
      </div>

      {data.usageByWeekday ? <WeekdayUsageCard usage={data.usageByWeekday} unit={unit} /> : null}

      {tabs.length > 1 ? <ChipGroup label="ข้อมูลเพิ่มเติม" options={tabs} value={tab} onChange={setTab} /> : null}

      {tab === 'movements' ? (
        <DataTable
          rows={data.movements}
          rowKey={(row) => row.id}
          emptyMessage="ยังไม่มีความเคลื่อนไหว"
          columns={[
            { key: 'at', header: 'เมื่อไร', render: (row) => <span className="font-medium">{formatShortDateTime(row.createdAt)}</span> },
            {
              key: 'type',
              header: 'ทำอะไร',
              render: (row) => {
                const reason = formatMovementReason(row.reason)
                return (
                  <span className="flex flex-col">
                    <span>
                      {MOVEMENT_TYPE_LABEL[row.movementType]} · {zoneName(row.zoneId)}
                    </span>
                    {reason ? <span className="text-xs text-text-secondary">{reason}</span> : null}
                  </span>
                )
              },
            },
            {
              key: 'quantity',
              header: 'จำนวน',
              className: 'num',
              render: (row) =>
                `${IN_MOVEMENT_TYPES.includes(row.movementType) ? '+' : '-'}${formatQuantity(row.quantity, unitNames.get(row.unit) ?? row.unit)}`,
            },
            { key: 'balance', header: 'เหลือในโซน', className: 'num', render: (row) => formatQuantity(row.balanceAfter, unitNames.get(row.unit) ?? row.unit) },
            { key: 'by', header: 'ใครทำ', render: (row) => userNames.get(row.performedBy) ?? '-' },
          ]}
        />
      ) : null}

      {tab === 'suppliers' && data.purchases ? (
        <DataTable
          rows={suppliers}
          rowKey={(row) => row.supplierId}
          emptyMessage="ยังไม่เคยซื้อโดยระบุ Supplier และราคา"
          columns={[
            {
              key: 'name',
              header: 'Supplier',
              render: (row) => (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <SupplierLink id={row.supplierId}>{supplierName(row.supplierId)}</SupplierLink>
                  {row.supplierId === data.purchases?.usualSupplierId ? <Badge color="info">เจ้าประจำ</Badge> : null}
                </span>
              ),
            },
            { key: 'cost', header: `ราคาล่าสุดต่อ${unit}`, className: 'num', render: (row) => formatCurrency(row.lastCost) },
            { key: 'at', header: 'ซื้อล่าสุด', render: (row) => formatDate(row.lastAt) },
            {
              key: 'bought',
              header: `ซื้อไปใน ${formatNumber(data.purchases.days)} วัน`,
              className: 'num',
              render: (row) => formatQuantity(row.boughtQuantity, unit),
            },
          ]}
        />
      ) : null}

      {tab === 'menus' && data.menus ? <MenuTable menus={data.menus} unit={unit} /> : null}
    </div>
  )
}

function ExpiryCell({ expiresOn }: { expiresOn: string | null }) {
  if (!expiresOn) {
    return <span className="text-text-secondary">ไม่มีวันระบุ</span>
  }
  const daysLeft = daysBetween(today(), expiresOn)
  return daysLeft <= 2 ? (
    <Badge color={daysLeft < 0 ? 'danger' : 'warning'}>{formatCalendarDate(expiresOn)}</Badge>
  ) : (
    formatCalendarDate(expiresOn)
  )
}

function MenuTable({ menus, unit }: { menus: NonNullable<IngredientInsight['menus']>; unit: string }) {
  return (
    <DataTable
      rows={menus}
      rowKey={(row) => row.recipeId}
      emptyMessage="ยังไม่มีสูตรอาหารที่ใช้วัตถุดิบนี้"
      columns={[
        {
          key: 'name',
          header: 'เมนู',
          render: (row) => (
            <span className="inline-flex flex-wrap items-center gap-2 font-medium">
              {row.name}
              {row.status === 'INACTIVE' ? <Badge>ปิดใช้งาน</Badge> : null}
            </span>
          ),
        },
        {
          key: 'per',
          header: 'ใช้ต่อ 1 จาน',
          className: 'num',
          render: (row) => (row.perServing === null ? '-' : `${formatFactor(row.perServing)} ${unit}`),
        },
        { key: 'sold', header: 'ขายเดือนนี้', className: 'num', render: (row) => `${formatNumber(row.soldQuantity)} จาน` },
        { key: 'used', header: 'ใช้ไปเดือนนี้', className: 'num', render: (row) => formatQuantity(row.usedQuantity, unit) },
      ]}
    />
  )
}
