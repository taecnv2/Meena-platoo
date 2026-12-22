import { Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { RequirePasswordChange } from '@/features/auth/RequirePasswordChange'
import { useAuth } from '@/features/auth/AuthContext'
import { AuthLayout } from '@/layouts/AuthLayout'
import { LoadingState } from '@/components/LoadingState'
import { PERMISSIONS } from '@/constants/permissions'
import { getDefaultRouteForUser } from '@/constants/nav'
import { LoginPage } from '@/pages/LoginPage'
import { ChangePasswordPage } from '@/pages/ChangePasswordPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { IngredientsPage } from '@/pages/master-data/IngredientsPage'
import { PricingPage } from '@/pages/master-data/PricingPage'
import { OrderSetupPage } from '@/pages/master-data/OrderSetupPage'
import { ExpiryPage } from '@/pages/inventory/ExpiryPage'
import { ReorderPage } from '@/pages/purchasing/ReorderPage'
import { PriceComparisonPage } from '@/pages/purchasing/PriceComparisonPage'
import { CategoriesPage } from '@/pages/master-data/CategoriesPage'
import { IngredientDetailPage } from '@/pages/master-data/IngredientDetailPage'
import { SupplierDetailPage } from '@/pages/master-data/SupplierDetailPage'
import { ReportWastePage } from '@/pages/waste/ReportWastePage'
import { UnitsPage } from '@/pages/master-data/UnitsPage'
import { SuppliersPage } from '@/pages/master-data/SuppliersPage'
import { ZonesPage } from '@/pages/master-data/ZonesPage'
import { StockBalancePage } from '@/pages/inventory/StockBalancePage'
import { StockInPage } from '@/pages/inventory/StockInPage'
import { StockOutPage } from '@/pages/inventory/StockOutPage'
import { AdjustmentPage } from '@/pages/inventory/AdjustmentPage'
import { TransfersPage } from '@/pages/inventory/TransfersPage'
import { MovementsPage } from '@/pages/inventory/MovementsPage'
import { StockCountsPage } from '@/pages/stock-counts/StockCountsPage'
import { CountSheetPage } from '@/pages/stock-counts/CountSheetPage'
import { StockCountDetailPage } from '@/pages/stock-counts/StockCountDetailPage'
import { RequisitionsListPage } from '@/pages/requisitions/RequisitionsListPage'
import { CreateRequisitionPage } from '@/pages/requisitions/CreateRequisitionPage'
import { RequisitionDetailPage } from '@/pages/requisitions/RequisitionDetailPage'
import { PurchaseOrdersListPage } from '@/pages/purchasing/PurchaseOrdersListPage'
import { CreatePurchaseOrderPage } from '@/pages/purchasing/CreatePurchaseOrderPage'
import { PurchaseOrderDetailPage } from '@/pages/purchasing/PurchaseOrderDetailPage'
import { WastePage } from '@/pages/waste/WastePage'
import { InventoryReportPage } from '@/pages/reports/InventoryReportPage'
import { ZoneReportPage } from '@/pages/reports/ZoneReportPage'
import { RequisitionReportPage } from '@/pages/reports/RequisitionReportPage'
import { PurchaseReportPage } from '@/pages/reports/PurchaseReportPage'
import { WasteReportPage } from '@/pages/reports/WasteReportPage'
import { CostReportPage } from '@/pages/reports/CostReportPage'
import { ComparisonReportPage } from '@/pages/reports/ComparisonReportPage'
import { LedgerReportPage } from '@/pages/reports/LedgerReportPage'
import { SupplierStatementPage } from '@/pages/reports/SupplierStatementPage'
import { ConsignmentReportPage } from '@/pages/reports/ConsignmentReportPage'
import { ImportIngredientsPage } from '@/pages/master-data/ImportIngredientsPage'
import { RecipesPage } from '@/pages/master-data/RecipesPage'
import { SalesPage } from '@/pages/sales/SalesPage'
import { ManualSalesPage } from '@/pages/sales/ManualSalesPage'
import { MenuProfitPage } from '@/pages/reports/MenuProfitPage'
import { UsageVariancePage } from '@/pages/reports/UsageVariancePage'
import { ScanPage } from '@/pages/inventory/ScanPage'
import { LineSettingsPage } from '@/pages/management/LineSettingsPage'
import { ProductionPage } from '@/pages/production/ProductionPage'
import { UsersPage } from '@/pages/management/UsersPage'
import { RolesPage } from '@/pages/management/RolesPage'
import { AuditLogListPage } from '@/pages/management/AuditLogListPage'

export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequirePasswordChange>
            <AuthLayout>
              <ChangePasswordPage />
            </AuthLayout>
          </RequirePasswordChange>
        }
      />

      <Route element={<ProtectedRoute />}>
        <Route path="/home" element={<HomePage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.DASHBOARD_READ} />}>
        <Route path="/dashboard" element={<DashboardPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.INVENTORY_READ} />}>
        <Route path="/inventory/expiry" element={<ExpiryPage />} />
        <Route path="/inventory/balances" element={<StockBalancePage />} />
        <Route path="/inventory/movements" element={<MovementsPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.INVENTORY_CREATE} />}>
        <Route path="/inventory/stock-in" element={<StockInPage />} />
        <Route path="/inventory/stock-out" element={<StockOutPage />} />
        <Route path="/inventory/scan" element={<ScanPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.INVENTORY_ADJUST} />}>
        <Route path="/inventory/adjust" element={<AdjustmentPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.TRANSFER_READ} />}>
        <Route path="/inventory/transfers" element={<TransfersPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.STOCK_COUNT_READ} />}>
        <Route path="/stock-counts" element={<StockCountsPage />} />
        <Route path="/stock-counts/:id" element={<StockCountDetailPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.STOCK_COUNT_CREATE} />}>
        <Route path="/stock-counts/new" element={<CountSheetPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.SALES_READ} />}>
        <Route path="/sales" element={<SalesPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.SALES_CREATE} />}>
        <Route path="/sales/manual" element={<ManualSalesPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.REQUISITION_READ} />}>
        <Route path="/requisitions" element={<RequisitionsListPage />} />
        <Route path="/requisitions/:id" element={<RequisitionDetailPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.REQUISITION_CREATE} />}>
        <Route path="/requisitions/new" element={<CreateRequisitionPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.PURCHASING_READ} />}>
        <Route path="/purchasing" element={<PurchaseOrdersListPage />} />
        <Route path="/purchasing/prices" element={<PriceComparisonPage />} />
        <Route path="/purchasing/:id" element={<PurchaseOrderDetailPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.PURCHASING_RECEIVE} />}>
        <Route path="/purchasing/:id/receive" element={<StockInPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.PURCHASING_CREATE} />}>
        <Route path="/purchasing/reorder" element={<ReorderPage />} />
        <Route path="/purchasing/new" element={<CreatePurchaseOrderPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.WASTE_READ} />}>
        <Route path="/waste" element={<WastePage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.WASTE_CREATE} />}>
        <Route path="/waste/new" element={<ReportWastePage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.PRODUCTION_READ} />}>
        <Route path="/production" element={<ProductionPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.REPORTS_READ} />}>
        <Route path="/reports/ledger" element={<LedgerReportPage />} />
        <Route path="/reports/menu-profit" element={<MenuProfitPage />} />
        <Route path="/reports/usage-variance" element={<UsageVariancePage />} />
        <Route path="/reports/supplier-statement" element={<SupplierStatementPage />} />
        <Route path="/reports/consignment" element={<ConsignmentReportPage />} />
        <Route path="/reports/inventory" element={<InventoryReportPage />} />
        <Route path="/reports/zone" element={<ZoneReportPage />} />
        <Route path="/reports/requisition" element={<RequisitionReportPage />} />
        <Route path="/reports/purchase" element={<PurchaseReportPage />} />
        <Route path="/reports/waste" element={<WasteReportPage />} />
        <Route path="/reports/cost" element={<CostReportPage />} />
        <Route path="/reports/comparison" element={<ComparisonReportPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.INGREDIENTS_READ} />}>
        <Route path="/master-data/ingredients" element={<IngredientsPage />} />
      </Route>
      {/* Stock figures, so it follows inventory.read rather than the master-data permission. */}
      <Route element={<ProtectedRoute permission={PERMISSIONS.INVENTORY_READ} />}>
        <Route path="/master-data/ingredients/:id" element={<IngredientDetailPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.INGREDIENTS_UPDATE} />}>
        <Route path="/master-data/pricing" element={<PricingPage />} />
        <Route path="/master-data/order-setup" element={<OrderSetupPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.RECIPES_READ} />}>
        <Route path="/master-data/recipes" element={<RecipesPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.INGREDIENTS_IMPORT} />}>
        <Route path="/master-data/import" element={<ImportIngredientsPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.CATEGORIES_READ} />}>
        <Route path="/master-data/categories" element={<CategoriesPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.UNITS_READ} />}>
        <Route path="/master-data/units" element={<UnitsPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.SUPPLIERS_READ} />}>
        <Route path="/master-data/suppliers" element={<SuppliersPage />} />
        <Route path="/master-data/suppliers/:id" element={<SupplierDetailPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.ZONES_READ} />}>
        <Route path="/master-data/zones" element={<ZonesPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.USERS_READ} />}>
        <Route path="/management/users" element={<UsersPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.ROLES_READ} />}>
        <Route path="/management/roles" element={<RolesPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.LINE_MANAGE} />}>
        <Route path="/management/line" element={<LineSettingsPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.AUDIT_READ} />}>
        <Route path="/management/audit-logs" element={<AuditLogListPage />} />
      </Route>

      <Route path="/" element={<RootRedirect />} />
      <Route element={<ProtectedRoute />}>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

function RootRedirect() {
  const { user, isLoading, isAuthenticated } = useAuth()
  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <LoadingState />
      </div>
    )
  }
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />
  }
  if (user.mustChangePassword) {
    return <Navigate to="/change-password" replace />
  }
  return <Navigate to={getDefaultRouteForUser(user)} replace />
}
