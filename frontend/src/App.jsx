import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import CustomersPage from './pages/CustomersPage';
import CreateBillPage from './pages/CreateBillPage';
import BillsPage from './pages/BillsPage';
import FormBuilderPage from './pages/FormBuilderPage';
import FormSubmissionsPage from './pages/FormSubmissionsPage';
import PdfDocumentsPage from './pages/PdfDocumentsPage';
import PaymentsPage from './pages/PaymentsPage';
import StaffPage from './pages/StaffPage';
import SettingsPage from './pages/SettingsPage';
import StockPage from './pages/StockPage';
import ReportsPage from './pages/ReportsPage';

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading ForexFlow...</div>;
  }
  return user ? children : <Navigate to="/login" replace />;
};

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster position="top-right" />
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
            <Route path="bills/new" element={<CreateBillPage />} />
            <Route path="bills" element={<BillsPage />} />
            <Route path="bills/:id" element={<BillsPage />} />
            <Route path="stock" element={<StockPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="forms" element={<FormBuilderPage />} />
            <Route path="submissions" element={<FormSubmissionsPage />} />
            <Route path="pdfs" element={<PdfDocumentsPage />} />
            <Route path="payments" element={<PaymentsPage />} />
            <Route path="staff" element={<StaffPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
