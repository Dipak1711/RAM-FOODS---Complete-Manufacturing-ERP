import { ReactNode, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { UIHost, toast } from './components/ui';
import { onStorageError, storageIssues } from './core/store';
import Dashboard from './pages/Dashboard';
import Purchases from './pages/Purchases';
import Yard from './pages/Yard';
import { Batches, ProductionReports } from './pages/Production';
import { Godowns, Movements, StockOverview, Transfers } from './pages/Inventory';
import { BrokerList, BrokerOrders, BrokerageLedger } from './pages/Brokers';
import { SalesInvoices, SalesOrders, SalesReturns } from './pages/Sales';
import { JobWorkGivenPage, JobWorkReceivedPage } from './pages/JobWork';
import { Expenses, Outstanding, Payments } from './pages/Accounts';
import Reports from './pages/Reports';
import Masters from './pages/Masters';
import Login from './pages/Login';
import { useAuth } from './core/auth';

/** Sends anyone who is not signed in to the login page, then back to where they were going. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { me } = useAuth(); const loc = useLocation();
  if (!me) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return <>{children}</>;
}

export default function App() {
  const [, setTick] = useState(0);
  useEffect(() => {
    storageIssues.splice(0).forEach((m) => toast(m, 'error'));
    const off = onStorageError(() => { storageIssues.splice(0).forEach((m) => toast(m, 'error')); setTick((t) => t + 1); });
    return () => { off(); };
  }, []);
  return (
    <>
      <Routes>
        <Route path="login" element={<Login />} />
        <Route element={<RequireAuth><Layout /></RequireAuth>}>
          <Route index element={<Dashboard />} />
          <Route path="purchase/onion" element={<Purchases mode="own" />} />
          <Route path="purchase/outside" element={<Purchases mode="outside" />} />
          <Route path="purchase/invoices" element={<Purchases mode="all" />} />
          <Route path="yard" element={<Yard />} />
          <Route path="production/batches" element={<Batches />} />
          <Route path="production/reports" element={<ProductionReports />} />
          <Route path="inventory/stock" element={<StockOverview />} />
          <Route path="inventory/godowns" element={<Godowns />} />
          <Route path="inventory/movements" element={<Movements />} />
          <Route path="inventory/transfer" element={<Transfers />} />
          <Route path="brokers/list" element={<BrokerList />} />
          <Route path="brokers/orders" element={<BrokerOrders />} />
          <Route path="brokers/ledger" element={<BrokerageLedger />} />
          <Route path="sales/orders" element={<SalesOrders />} />
          <Route path="sales/invoices" element={<SalesInvoices />} />
          <Route path="sales/returns" element={<SalesReturns />} />
          <Route path="jobwork/given" element={<JobWorkGivenPage />} />
          <Route path="jobwork/received" element={<JobWorkReceivedPage />} />
          <Route path="accounts/receivables" element={<Outstanding direction="receivable" />} />
          <Route path="accounts/payables" element={<Outstanding direction="payable" />} />
          <Route path="accounts/payments" element={<Payments />} />
          <Route path="accounts/expenses" element={<Expenses />} />
          <Route path="reports" element={<Reports />} />
          <Route path="masters" element={<Masters />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <UIHost />
    </>
  );
}
