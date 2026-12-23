import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ConfirmDialog, Layout, StartupGate, ToastContainer } from './components';
import { CommandPaletteProvider } from './components/CommandPalette';
import { QuickActionsProvider } from './components/QuickActions';
import { AppProvider } from './context/AppContext';
import { CalendarPage } from './features/calendar/CalendarPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { ExpenseDetailPage } from './features/expenses/ExpenseDetailPage';
import { ExpensesListPage } from './features/expenses/ExpensesListPage';
import { IncomeListPage } from './features/income/IncomeListPage';
import { IncomeSourceDetailPage } from './features/income/IncomeSourceDetailPage';
import { SavingsGoalDetailPage } from './features/savings/SavingsGoalDetailPage';
import { SavingsListPage } from './features/savings/SavingsListPage';
import { ProjectionDetailPage } from './features/projections/ProjectionDetailPage';
import { ProjectionsListPage } from './features/projections/ProjectionsListPage';
import { ScenarioComparePage } from './features/projections/ScenarioComparePage';
import { ReviewPage } from './features/review/ReviewPage';
import { SettingsPage } from './features/settings/SettingsPage';

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <StartupGate>
        <QuickActionsProvider>
        <CommandPaletteProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/review/:period" element={<ReviewPage />} />
            <Route path="/expenses" element={<ExpensesListPage />} />
            <Route path="/expenses/:id" element={<ExpenseDetailPage />} />
            <Route path="/income" element={<IncomeListPage />} />
            <Route path="/income/:id" element={<IncomeSourceDetailPage />} />
            <Route path="/savings" element={<SavingsListPage />} />
            <Route path="/savings/:id" element={<SavingsGoalDetailPage />} />
            <Route path="/projections" element={<ProjectionsListPage />} />
            <Route path="/projections/compare" element={<ScenarioComparePage />} />
            <Route path="/projections/:id" element={<ProjectionDetailPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
        </CommandPaletteProvider>
        </QuickActionsProvider>
        </StartupGate>
        <ToastContainer />
        <ConfirmDialog />
      </BrowserRouter>
    </AppProvider>
  );
}
