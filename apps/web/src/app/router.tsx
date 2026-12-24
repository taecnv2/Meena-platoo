import { Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { RequirePasswordChange } from '@/features/auth/RequirePasswordChange'
import { useAuth } from '@/features/auth/AuthContext'
import { AuthLayout } from '@/layouts/AuthLayout'
import { LoadingState } from '@/components/LoadingState'
import { ServerWakingNotice } from '@/components/ServerWakingNotice'
import { PageBoundary } from './PageBoundary'
import * as Pages from './pages'
import { PERMISSIONS } from '@/constants/permissions'
import { getDefaultRouteForUser } from '@/constants/nav'
import { LoginPage } from '@/pages/LoginPage'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'

export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequirePasswordChange>
            <AuthLayout>
              <PageBoundary>
                <Pages.ChangePasswordPage />
              </PageBoundary>
            </AuthLayout>
          </RequirePasswordChange>
        }
      />

      <Route element={<ProtectedRoute />}>
        <Route path="/home" element={<HomePage />} />
        <Route path="/whats-new" element={<Pages.WhatsNewPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.DASHBOARD_READ} />}>
        <Route path="/dashboard" element={<Pages.DashboardPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.INVENTORY_READ} />}>
        <Route path="/inventory/expiry" element={<Pages.ExpiryPage />} />
        <Route path="/inventory/balances" element={<Pages.StockBalancePage />} />
        <Route path="/inventory/movements" element={<Pages.MovementsPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.INVENTORY_CREATE} />}>
        <Route path="/inventory/stock-in" element={<Pages.StockInPage />} />
        <Route path="/inventory/stock-out" element={<Pages.StockOutPage />} />
        <Route path="/inventory/scan" element={<Pages.ScanPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.INVENTORY_ADJUST} />}>
        <Route path="/inventory/adjust" element={<Pages.AdjustmentPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.TRANSFER_READ} />}>
        <Route path="/inventory/transfers" element={<Pages.TransfersPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.STOCK_COUNT_READ} />}>
        <Route path="/stock-counts" element={<Pages.StockCountsPage />} />
        <Route path="/stock-counts/:id" element={<Pages.StockCountDetailPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.STOCK_COUNT_CREATE} />}>
        <Route path="/stock-counts/new" element={<Pages.CountSheetPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.INGREDIENTS_UPDATE} />}>
        <Route path="/stock-counts/rounds" element={<Pages.CountRoundsPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.SALES_READ} />}>
        <Route path="/sales" element={<Pages.SalesPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.SALES_CREATE} />}>
        <Route path="/sales/manual" element={<Pages.ManualSalesPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.REQUISITION_READ} />}>
        <Route path="/requisitions" element={<Pages.RequisitionsListPage />} />
        <Route path="/requisitions/:id" element={<Pages.RequisitionDetailPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.REQUISITION_CREATE} />}>
        <Route path="/requisitions/new" element={<Pages.CreateRequisitionPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.PURCHASING_READ} />}>
        <Route path="/purchasing" element={<Pages.PurchaseOrdersListPage />} />
        <Route path="/purchasing/prices" element={<Pages.PriceComparisonPage />} />
        <Route path="/purchasing/bills" element={<Pages.BillsPage />} />
        <Route path="/purchasing/bills/:id" element={<Pages.BillDetailPage />} />
        <Route path="/purchasing/:id" element={<Pages.PurchaseOrderDetailPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.PURCHASING_RECEIVE} />}>
        <Route path="/purchasing/:id/receive" element={<Pages.StockInPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.PURCHASING_CREATE} />}>
        <Route path="/purchasing/reorder" element={<Pages.ReorderPage />} />
        <Route path="/purchasing/bills/new" element={<Pages.CreateBillPage />} />
        <Route path="/purchasing/new" element={<Pages.CreatePurchaseOrderPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.WASTE_READ} />}>
        <Route path="/waste" element={<Pages.WastePage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.WASTE_CREATE} />}>
        <Route path="/waste/new" element={<Pages.ReportWastePage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.PRODUCTION_READ} />}>
        <Route path="/production" element={<Pages.ProductionPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.REPORTS_READ} />}>
        <Route path="/reports/ledger" element={<Pages.LedgerReportPage />} />
        <Route path="/reports/menu-profit" element={<Pages.MenuProfitPage />} />
        <Route path="/reports/usage-variance" element={<Pages.UsageVariancePage />} />
        <Route path="/reports/supplier-statement" element={<Pages.SupplierStatementPage />} />
        <Route path="/reports/consignment" element={<Pages.ConsignmentReportPage />} />
        <Route path="/reports/inventory" element={<Pages.InventoryReportPage />} />
        <Route path="/reports/zone" element={<Pages.ZoneReportPage />} />
        <Route path="/reports/requisition" element={<Pages.RequisitionReportPage />} />
        <Route path="/reports/purchase" element={<Pages.PurchaseReportPage />} />
        <Route path="/reports/waste" element={<Pages.WasteReportPage />} />
        <Route path="/reports/cost" element={<Pages.CostReportPage />} />
        <Route path="/reports/comparison" element={<Pages.ComparisonReportPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.INGREDIENTS_READ} />}>
        <Route path="/master-data/ingredients" element={<Pages.IngredientsPage />} />
      </Route>
      {/* Stock figures, so it follows inventory.read rather than the master-data permission. */}
      <Route element={<ProtectedRoute permission={PERMISSIONS.INVENTORY_READ} />}>
        <Route path="/master-data/ingredients/:id" element={<Pages.IngredientDetailPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.INGREDIENTS_UPDATE} />}>
        <Route path="/master-data/pricing" element={<Pages.PricingPage />} />
        <Route path="/master-data/zone-minimums" element={<Pages.ZoneMinimumsPage />} />
        <Route path="/master-data/order-setup" element={<Pages.OrderSetupPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.RECIPES_READ} />}>
        <Route path="/master-data/recipes" element={<Pages.RecipesPage />} />
        <Route path="/master-data/prep-recipes" element={<Pages.PrepRecipesPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.INGREDIENTS_IMPORT} />}>
        <Route path="/master-data/import" element={<Pages.ImportIngredientsPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.CATEGORIES_READ} />}>
        <Route path="/master-data/categories" element={<Pages.CategoriesPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.UNITS_READ} />}>
        <Route path="/master-data/units" element={<Pages.UnitsPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.SUPPLIERS_READ} />}>
        <Route path="/master-data/suppliers" element={<Pages.SuppliersPage />} />
        <Route path="/master-data/suppliers/:id" element={<Pages.SupplierDetailPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.ZONES_READ} />}>
        <Route path="/master-data/zones" element={<Pages.ZonesPage />} />
      </Route>

      <Route element={<ProtectedRoute permission={PERMISSIONS.USERS_READ} />}>
        <Route path="/management/users" element={<Pages.UsersPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.ROLES_READ} />}>
        <Route path="/management/roles" element={<Pages.RolesPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.LINE_MANAGE} />}>
        <Route path="/management/line" element={<Pages.LineSettingsPage />} />
      </Route>
      <Route element={<ProtectedRoute permission={PERMISSIONS.AUDIT_READ} />}>
        <Route path="/management/audit-logs" element={<Pages.AuditLogListPage />} />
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
      <div className="flex h-dvh flex-col items-center justify-center">
        <LoadingState />
        <ServerWakingNotice />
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
