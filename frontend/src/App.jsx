import { lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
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
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const OrganisationsPage = lazy(() => import('./pages/OrganisationsPage'));
const OrganisationCreatePage = lazy(() => import('./pages/OrganisationCreatePage'));
const CustomerFormPage = lazy(() => import('./pages/CustomerFormPage'));
const TaxInvoiceFormPage = lazy(() => import('./pages/TaxInvoiceFormPage'));
const FormA2Page = lazy(() => import('./pages/FormA2Page'));
const AnnexureFormPage = lazy(() => import('./pages/AnnexureFormPage'));
const FemaDeclarationPage = lazy(() => import('./pages/FemaDeclarationPage'));
const CorporatePartiesPage = lazy(() => import('./pages/CorporatePartiesPage'));
const CreateCorporateBillPage = lazy(() => import('./pages/CreateCorporateBillPage'));

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-4 bg-[#f4f7f8]">
        <img src="/favicon.svg" alt="" className="w-14 h-14 rounded-2xl shadow-lg shadow-teal-900/20" />
        <div className="w-6 h-6 rounded-full border-[3px] border-teal-600/20 border-t-teal-600 animate-spin" />
      </div>
    );
  }
  return user ? children : <Navigate to="/login" replace />;
};

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster position="top-center" toastOptions={{ style: { borderRadius: 12, fontSize: 14 } }} />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="customers/new" element={<CustomerFormPage />} />
            <Route path="customers/:id/edit" element={<CustomerFormPage />} />
            <Route path="bills/new" element={<CreateBillPage />} />
            <Route path="bills" element={<BillsPage />} />
            <Route path="bills/:id" element={<BillsPage />} />
            <Route path="corporate/parties" element={<CorporatePartiesPage />} />
            <Route path="corporate/bills/new" element={<CreateCorporateBillPage />} />
            <Route path="corporate/bills" element={<BillsPage corporate />} />
            <Route path="stock" element={<StockPage />} />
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
            <Route path="organisations" element={<OrganisationsPage />} />
            <Route path="organisations/new" element={<OrganisationCreatePage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
