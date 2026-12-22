import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import AccessPaused from './components/AccessPaused';
import PublicPage from './pages/public/PublicPage';
import RouteHead from './seo/RouteHead';
import { PAGES } from './seo/site';
import { isStandalone } from './pwa/installPrompt';
import { ChooseOwnPassword, ForgotPasswordPage, ResetPasswordPage } from './pages/PasswordPages';
const SecurityPage = lazy(() => import('./pages/SecurityPage'));
const PlatformLayout = lazy(() => import('./pages/platform/PlatformLayout'));
const PlatformOverviewPage = lazy(() => import('./pages/platform/PlatformOverviewPage'));
const PlatformCompaniesPage = lazy(() => import('./pages/platform/PlatformCompaniesPage'));
const PlatformCompanyPage = lazy(() => import('./pages/platform/PlatformCompanyPage'));
const PlatformNewCompanyPage = lazy(() => import('./pages/platform/PlatformNewCompanyPage'));
const PlatformOrganisationsPage = lazy(() => import('./pages/platform/PlatformOrganisationsPage'));
const PlatformNewOrganisationPage = lazy(() => import('./pages/platform/PlatformNewOrganisationPage'));
const PlatformPlansPage = lazy(() => import('./pages/platform/PlatformPlansPage'));
const PlatformAuditPage = lazy(() => import('./pages/platform/PlatformAuditPage'));
const PlatformAdminsPage = lazy(() => import('./pages/platform/PlatformAdminsPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const CustomersPage = lazy(() => import('./pages/CustomersPage'));
const CreateBillPage = lazy(() => import('./pages/CreateBillPage'));
const BillsPage = lazy(() => import('./pages/BillsPage'));
const FormBuilderPage = lazy(() => import('./pages/FormBuilderPage'));
const FormSubmissionsPage = lazy(() => import('./pages/FormSubmissionsPage'));
const PdfDocumentsPage = lazy(() => import('./pages/PdfDocumentsPage'));
const PaymentsPage = lazy(() => import('./pages/PaymentsPage'));
const StaffPage = lazy(() => import('./pages/StaffPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const StockPage = lazy(() => import('./pages/StockPage'));
const CashBookPage = lazy(() => import('./pages/CashBookPage'));
const ExpensesPage = lazy(() => import('./pages/ExpensesPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const CustomerFormPage = lazy(() => import('./pages/CustomerFormPage'));
const TaxInvoiceFormPage = lazy(() => import('./pages/TaxInvoiceFormPage'));
const FormA2Page = lazy(() => import('./pages/FormA2Page'));
const AnnexureFormPage = lazy(() => import('./pages/AnnexureFormPage'));
const FemaDeclarationPage = lazy(() => import('./pages/FemaDeclarationPage'));
const CorporatePartiesPage = lazy(() => import('./pages/CorporatePartiesPage'));
const CreateCorporateBillPage = lazy(() => import('./pages/CreateCorporateBillPage'));
const BackdatedBillsPage = lazy(() => import('./pages/BackdatedBillsPage'));
const BillTemplatePage = lazy(() => import('./pages/BillTemplatePage'));

const Splash = () => (
  <div className="min-h-dvh flex flex-col items-center justify-center gap-4 bg-[#f5f7fc]">
    <img src="/favicon.svg" alt="" className="w-14 h-14 rounded-2xl shadow-lg shadow-teal-900/20" />
    <div className="w-6 h-6 rounded-full border-[3px] border-teal-600/20 border-t-teal-600 animate-spin" />
  </div>
);

// The superadmin portal: only for superadmins.
const PlatformRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.isSuperadmin) return <Navigate to="/" replace />;
  if (user.mustChangePassword) return <ChooseOwnPassword />;
  return <Suspense fallback={<Splash />}>{children}</Suspense>;
};

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (!loading && user?.isSuperadmin) return <Navigate to="/platform" replace />;
  if (!loading && user?.tenant?.blocked) return <AccessPaused />;
  if (!loading && user?.mustChangePassword) return <ChooseOwnPassword />;
  if (loading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-4 bg-[#f5f7fc]">
        <img src="/favicon.svg" alt="" className="w-14 h-14 rounded-2xl shadow-lg shadow-teal-900/20" />
        <div className="w-6 h-6 rounded-full border-[3px] border-teal-600/20 border-t-teal-600 animate-spin" />
      </div>
    );
  }
  return user ? children : <Navigate to="/login" replace />;
};

const usedAppBefore = () => {
  try {
    return !!localStorage.getItem('holdonn.usedApp');
  } catch {
    return false;
  }
};

// "/" is the public home page for visitors, and the app for staff. The installed app, and devices
// where someone has signed in before, never see the public page there.
const HomeGate = ({ children }) => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (pathname === '/' && !user && !isStandalone() && !usedAppBefore()) return <PublicPage page={PAGES[0]} />;
  return <ProtectedRoute>{children}</ProtectedRoute>;
};

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster position="top-center" toastOptions={{ style: { borderRadius: 12, fontSize: 14 } }} />
        <RouteHead />
        <Routes>
          {PAGES.filter((p) => p.path !== '/').map((p) => (
            <Route key={p.path} path={p.path} element={<PublicPage page={p} />} />
          ))}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route
            path="/platform"
            element={
              <PlatformRoute>
                <PlatformLayout />
              </PlatformRoute>
            }
          >
            <Route index element={<PlatformOverviewPage />} />
            <Route path="companies" element={<PlatformCompaniesPage />} />
            <Route path="companies/new" element={<PlatformNewCompanyPage />} />
            <Route path="companies/:id" element={<PlatformCompanyPage />} />
            <Route path="organisations" element={<PlatformOrganisationsPage />} />
            <Route path="organisations/new" element={<PlatformNewOrganisationPage />} />
            <Route path="plans" element={<PlatformPlansPage />} />
            <Route path="audit" element={<PlatformAuditPage />} />
            <Route path="admins" element={<PlatformAdminsPage />} />
            <Route path="security" element={<SecurityPage />} />
          </Route>
          <Route
            path="/"
            element={
              <HomeGate>
                <Layout />
              </HomeGate>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="customers/new" element={<CustomerFormPage />} />
            <Route path="customers/:id/edit" element={<CustomerFormPage />} />
            <Route path="bills/new" element={<CreateBillPage />} />
            <Route path="bills/backdated" element={<BackdatedBillsPage />} />
            <Route path="advanced/bill-template" element={<BillTemplatePage />} />
            <Route path="bills/backdated/new" element={<CreateBillPage key="backdated" backdated />} />
            <Route path="corporate/bills/backdated/new" element={<CreateCorporateBillPage key="backdated" backdated />} />
            <Route path="bills" element={<BillsPage />} />
            <Route path="bills/:id" element={<BillsPage />} />
            <Route path="corporate/parties" element={<CorporatePartiesPage />} />
            <Route path="corporate/bills/new" element={<CreateCorporateBillPage />} />
            <Route path="corporate/bills" element={<BillsPage corporate />} />
            <Route path="stock" element={<StockPage />} />
            <Route path="cash-book" element={<CashBookPage />} />
            <Route path="expenses" element={<ExpensesPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="forms" element={<FormBuilderPage />} />
            <Route path="forms/tax-invoice" element={<TaxInvoiceFormPage />} />
            <Route path="forms/form-a2" element={<FormA2Page />} />
            <Route path="forms/annexure" element={<AnnexureFormPage />} />
            <Route path="forms/fema-declaration" element={<FemaDeclarationPage />} />
            <Route path="submissions" element={<FormSubmissionsPage />} />
            <Route path="pdfs" element={<PdfDocumentsPage />} />
            <Route path="payments" element={<PaymentsPage />} />
            <Route path="staff" element={<StaffPage />} />
            {/* Organisations moved to the superadmin portal; old links go home. */}
            <Route path="organisations/*" element={<Navigate to="/" replace />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="security" element={<SecurityPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
