import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './components/ui/Toast';
import AdminLayout from './layouts/AdminLayout';
import AuthLayout from './layouts/AuthLayout';
import { PageLoading } from './components/ui/States';

// Lazy-load pages
import { lazy, Suspense } from 'react';

const Dashboard = lazy(() => import('./pages/dashboard/Dashboard'));
const OrderList = lazy(() => import('./pages/orders/OrderList'));
const OrderDetail = lazy(() => import('./pages/orders/OrderDetail'));
const ProductRequests = lazy(() => import('./pages/orders/ProductRequests'));
const ServiceRequests = lazy(() => import('./pages/orders/ServiceRequests'));
const WorkforceRequests = lazy(() => import('./pages/orders/WorkforceRequests'));
const StoreList = lazy(() => import('./pages/stores/StoreList'));
const StoreDetail = lazy(() => import('./pages/stores/StoreDetail'));
const StoreOnboard = lazy(() => import('./pages/stores/StoreOnboard'));
const PendingApprovals = lazy(() => import('./pages/stores/PendingApprovals'));
const DeliveryApprovalQueue = lazy(() => import('./pages/delivery/DeliveryApprovalQueue'));
const ServiceProviderApprovals = lazy(() => import('./pages/services/ServiceProviderApprovals'));
const DeliveryPartnerList = lazy(() => import('./pages/delivery/DeliveryPartnerList'));
const DeliveryPartnerDetail = lazy(() => import('./pages/delivery/DeliveryPartnerDetail'));

// Marketing
const Banners = lazy(() => import('./pages/marketing/Banners'));
const Reviews = lazy(() => import('./pages/marketing/Reviews'));

// Catalog
const CatalogStructure = lazy(() => import('./pages/catalog/CatalogStructure'));
const Products = lazy(() => import('./pages/catalog/Products'));
const ProviderProductRequests = lazy(() => import('./pages/catalog/ProviderProductRequests'));
const ServiceCategories = lazy(() => import('./pages/catalog/ServiceCategories'));
const CatalogPreview = lazy(() => import('./pages/catalog/CatalogPreview'));
const ImportExport = lazy(() => import('./pages/catalog/ImportExport'));
const CommissionList = lazy(() => import('./pages/finance/CommissionList'));
const CommissionDetail = lazy(() => import('./pages/finance/CommissionDetail'));
const Settlements = lazy(() => import('./pages/finance/Settlements'));
const Payments = lazy(() => import('./pages/finance/Payments'));
const CustomerList = lazy(() => import('./pages/customers/CustomerList'));
const CustomerDetail = lazy(() => import('./pages/customers/CustomerDetail'));
const DeliveryZones = lazy(() => import('./pages/geography/DeliveryZones'));
const PricingRules = lazy(() => import('./pages/geography/PricingRules'));
const StaffAccounts = lazy(() => import('./pages/telecalling/StaffAccounts'));
const CallLogs = lazy(() => import('./pages/telecalling/CallLogs'));
const FormFieldConfig = lazy(() => import('./pages/settings/FormFieldConfig'));
const AppSettings = lazy(() => import('./pages/settings/AppSettings'));
const ThemeSettings = lazy(() => import('./pages/settings/ThemeSettings'));
const AdminStoreRedirect = lazy(() => import('./pages/settings/AdminStoreRedirect'));
const WarehouseSettings = lazy(() => import('./pages/settings/WarehouseSettings'));
const RevenueReport = lazy(() => import('./pages/reports/RevenueReport'));
const StorePerformance = lazy(() => import('./pages/reports/StorePerformance'));
const CustomerGrowth = lazy(() => import('./pages/reports/CustomerGrowth'));
const DeliveryPerformance = lazy(() => import('./pages/reports/DeliveryPerformance'));

function ProtectedRoute({ children, requiredRole }) {
  const { isAuthenticated, loading, role } = useAuth();

  if (loading) return <PageLoading />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (requiredRole && role !== requiredRole && role !== 'super_admin') {
    return <Navigate to="/" replace />;
  }

  return children;
}

function AppRoutes() {
  const { isAuthenticated, loading } = useAuth();

  if (loading) return <PageLoading />;

  return (
    <Routes>
      {/* Auth */}
      <Route
        path="/login"
        element={isAuthenticated ? <Navigate to="/" replace /> : <AuthLayout />}
      />

      {/* Protected admin routes */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Suspense fallback={<PageLoading />}><Dashboard /></Suspense>} />

        {/* Orders */}
        <Route path="orders" element={<Suspense fallback={<PageLoading />}><OrderList /></Suspense>} />
        <Route path="orders/:id" element={<Suspense fallback={<PageLoading />}><OrderDetail /></Suspense>} />
        <Route path="orders/product-requests" element={<Suspense fallback={<PageLoading />}><ProductRequests /></Suspense>} />
        <Route path="orders/service-requests" element={<Suspense fallback={<PageLoading />}><ServiceRequests /></Suspense>} />
        <Route path="orders/workforce-requests" element={<Suspense fallback={<PageLoading />}><WorkforceRequests /></Suspense>} />

        {/* Stores */}
        <Route path="stores" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><StoreList /></Suspense></ProtectedRoute>} />
        <Route path="stores/new" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><StoreOnboard /></Suspense></ProtectedRoute>} />
        <Route path="stores/approvals" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><PendingApprovals /></Suspense></ProtectedRoute>} />
        <Route path="stores/:id" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><StoreDetail /></Suspense></ProtectedRoute>} />

        {/* Services */}
        <Route path="services/approvals" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><ServiceProviderApprovals /></Suspense></ProtectedRoute>} />

        {/* Delivery */}
        <Route path="delivery" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><DeliveryPartnerList /></Suspense></ProtectedRoute>} />
        <Route path="delivery/approvals" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><DeliveryApprovalQueue /></Suspense></ProtectedRoute>} />
        <Route path="delivery/:id" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><DeliveryPartnerDetail /></Suspense></ProtectedRoute>} />

        {/* Catalog */}
        <Route path="catalog/categories" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><CatalogStructure /></Suspense></ProtectedRoute>} />
        <Route path="catalog/services" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><ServiceCategories /></Suspense></ProtectedRoute>} />
        <Route path="catalog/products" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><Products /></Suspense></ProtectedRoute>} />
        <Route path="catalog/preview" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><CatalogPreview /></Suspense></ProtectedRoute>} />
        <Route path="catalog/import-export" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><ImportExport /></Suspense></ProtectedRoute>} />
        <Route path="catalog/provider-requests" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><ProviderProductRequests /></Suspense></ProtectedRoute>} />

        {/* Marketing */}
        <Route path="marketing/banners" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><Banners /></Suspense></ProtectedRoute>} />
        <Route path="marketing/reviews" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><Reviews /></Suspense></ProtectedRoute>} />

        {/* Finance */}
        <Route path="finance/commissions" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><CommissionList /></Suspense></ProtectedRoute>} />
        <Route path="finance/commissions/:id" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><CommissionDetail /></Suspense></ProtectedRoute>} />
        <Route path="finance/settlements" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><Settlements /></Suspense></ProtectedRoute>} />
        <Route path="finance/payments" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><Payments /></Suspense></ProtectedRoute>} />

        {/* Customers */}
        <Route path="customers" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><CustomerList /></Suspense></ProtectedRoute>} />
        <Route path="customers/:id" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><CustomerDetail /></Suspense></ProtectedRoute>} />

        {/* Geography */}
        <Route path="geography/zones" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><DeliveryZones /></Suspense></ProtectedRoute>} />
        <Route path="geography/pricing" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><PricingRules /></Suspense></ProtectedRoute>} />

        {/* Telecalling */}
        <Route path="telecalling" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><StaffAccounts /></Suspense></ProtectedRoute>} />
        <Route path="telecalling/call-logs" element={<Suspense fallback={<PageLoading />}><CallLogs /></Suspense>} />

        {/* Settings */}
        <Route path="settings" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><AppSettings /></Suspense></ProtectedRoute>} />
        <Route path="settings/admin-store-location" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><AdminStoreRedirect /></Suspense></ProtectedRoute>} />
        <Route path="settings/warehouse" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><WarehouseSettings /></Suspense></ProtectedRoute>} />
        <Route path="settings/form-fields" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><FormFieldConfig /></Suspense></ProtectedRoute>} />
        <Route path="settings/themes" element={<Navigate to="/catalog/categories" replace />} />

        {/* Reports */}
        <Route path="reports/revenue" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><RevenueReport /></Suspense></ProtectedRoute>} />
        <Route path="reports/stores" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><StorePerformance /></Suspense></ProtectedRoute>} />
        <Route path="reports/customers" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><CustomerGrowth /></Suspense></ProtectedRoute>} />
        <Route path="reports/delivery" element={<ProtectedRoute requiredRole="super_admin"><Suspense fallback={<PageLoading />}><DeliveryPerformance /></Suspense></ProtectedRoute>} />
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

