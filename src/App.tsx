import { ReactNode, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { UIHost, toast } from './components/ui';
import { onStorageError, storageIssues } from './core/store';
import Dashboard from './pages/Dashboard';
import Purchases from './pages/Purchases';
import { Batches, ProductionReports } from './pages/Production';
import { Godowns, Movements, StockOverview, Transfers } from './pages/Inventory';
import { BrokerList, BrokerageLedger } from './pages/Brokers';
import { SalesInvoices, SalesOrders, SalesReturns } from './pages/Sales';
import { JobWorkGivenPage, JobWorkReceivedPage } from './pages/JobWork';
import { AccountEditor, AccountingDashboard, AccountsPage, BalanceList, BalanceSheet, CashBook, DayBook, LedgerPage, ProfitLoss, ReportHub, VoucherHub, VoucherPage } from './pages/Accounting';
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
          <Route path="production/batches" element={<Batches />} />
          <Route path="production/reports" element={<ProductionReports />} />
          <Route path="inventory/stock" element={<StockOverview />} />
          <Route path="inventory/godowns" element={<Godowns />} />
          <Route path="inventory/movements" element={<Movements />} />
          <Route path="inventory/transfer" element={<Transfers />} />
          <Route path="brokers/list" element={<BrokerList />} />
          <Route path="brokers/ledger" element={<BrokerageLedger />} />
          <Route path="sales/orders" element={<SalesOrders />} />
          <Route path="sales/invoices" element={<SalesInvoices />} />
          <Route path="sales/returns" element={<SalesReturns />} />
          <Route path="jobwork/given" element={<JobWorkGivenPage />} />
          <Route path="jobwork/received" element={<JobWorkReceivedPage />} />
          <Route path="accounting" element={<AccountingDashboard />} />
          <Route path="accounting/vouchers" element={<VoucherHub />} />
          <Route path="accounting/vouchers/:slug" element={<VoucherPage />} />
          <Route path="accounting/vouchers/:slug/:id" element={<VoucherPage />} />
          <Route path="accounting/accounts/:id" element={<AccountEditor />} />
          <Route path="accounting/accounts" element={<AccountsPage />} />
          <Route path="accounting/ledger" element={<LedgerPage />} />
          <Route path="accounting/report" element={<ReportHub />} />
          <Route path="accounting/day-book" element={<DayBook />} />
          <Route path="accounting/cash-book" element={<CashBook kind="cash" />} />
          <Route path="accounting/bank-book" element={<CashBook kind="bank" />} />
          <Route path="accounting/receivable" element={<BalanceList side="receivable" />} />
          <Route path="accounting/payable" element={<BalanceList side="payable" />} />
          <Route path="accounting/balance-sheet" element={<BalanceSheet />} />
          <Route path="accounting/profit-loss" element={<ProfitLoss />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings/:id" element={<Masters />} />
          <Route path="masters" element={<Navigate to="/settings/lists" replace />} />
          <Route path="accounts/*" element={<Navigate to="/accounting" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <UIHost />
    </>
  );
}
