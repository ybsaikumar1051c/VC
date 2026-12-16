import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { MotionConfig } from 'framer-motion'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { isStale } from '@/lib/version'
import { Toaster } from 'sonner'
import { CelebrationLayer } from '@/components/common/Celebration'
import { Loader } from '@/components/common/Loader'
import { AppLayout } from '@/components/layout/AppLayout'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'
import { useTheme } from '@/components/layout/Header'
import type { Permission } from '@/types/user'

const Login = lazy(() => import('@/pages/auth/Login'))
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'))
const ResetPassword = lazy(() => import('@/pages/auth/ResetPassword'))
const Dashboard = lazy(() => import('@/pages/dashboard/Dashboard'))
const Chandha = lazy(() => import('@/pages/collections/Chandha'))
const AddCollection = lazy(() => import('@/pages/collections/AddCollection'))
const CollectionDetails = lazy(() => import('@/pages/collections/CollectionDetails'))
const Donors = lazy(() => import('@/pages/collections/Donors'))
const DonorProfile = lazy(() => import('@/pages/collections/DonorProfile'))
const Sponsors = lazy(() => import('@/pages/sponsors/Sponsors'))
const Events = lazy(() => import('@/pages/events/Events'))
const LadduAuction = lazy(() => import('@/pages/auction/LadduAuction'))
const AuctionDetails = lazy(() => import('@/pages/auction/AuctionDetails'))
const AddBid = lazy(() => import('@/pages/auction/AddBid'))
const AuctionWinners = lazy(() => import('@/pages/auction/AuctionWinners'))
const Expenses = lazy(() => import('@/pages/expenses/Expenses'))
const AddExpense = lazy(() => import('@/pages/expenses/AddExpense'))
const ExpenseDetails = lazy(() => import('@/pages/expenses/ExpenseDetails'))
const Categories = lazy(() => import('@/pages/expenses/Categories'))
const Transactions = lazy(() => import('@/pages/transactions/Transactions'))
const TransactionDetails = lazy(() => import('@/pages/transactions/TransactionDetails'))
const Reports = lazy(() => import('@/pages/reports/Reports'))
const CollectionReport = lazy(() => import('@/pages/reports/CollectionReport'))
const ExpenseReport = lazy(() => import('@/pages/reports/ExpenseReport'))
const BalanceSheet = lazy(() => import('@/pages/reports/BalanceSheet'))
const CompareYears = lazy(() => import('@/pages/reports/CompareYears'))
const Members = lazy(() => import('@/pages/committee/Members'))
const Roles = lazy(() => import('@/pages/committee/Roles'))
const Permissions = lazy(() => import('@/pages/committee/Permissions'))
const AuditLogs = lazy(() => import('@/pages/audit/AuditLogs'))
const Profile = lazy(() => import('@/pages/settings/Profile'))
const FestivalSettings = lazy(() => import('@/pages/settings/FestivalSettings'))
const GeneralSettings = lazy(() => import('@/pages/settings/GeneralSettings'))
const ImportData = lazy(() => import('@/pages/import/ImportData'))
const Messages = lazy(() => import('@/pages/messages/Messages'))

function Guard({ children, permission }: { children: ReactNode; permission?: Permission }) {
  return <ProtectedRoute permission={permission}>{children}</ProtectedRoute>
}

/** A newer deploy is live: load it on the next page change (nothing typed is lost). */
function useReloadWhenStale() {
  const { pathname } = useLocation()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (isStale()) window.location.reload()
  }, [pathname])
}

export default function App() {
  useReloadWhenStale()
  const { dark } = useTheme()
  return (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<Loader fullScreen />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          <Route
            element={
              <Guard>
                <AppLayout />
              </Guard>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="collections" element={<Chandha />} />
            <Route path="collections/new" element={<Guard permission="collections.create"><AddCollection /></Guard>} />
            <Route path="collections/:id" element={<CollectionDetails />} />
            <Route path="donors" element={<Donors />} />
            <Route path="donors/:id" element={<DonorProfile />} />
            <Route path="sponsors" element={<Sponsors />} />
            <Route path="events" element={<Events />} />

            <Route path="auction" element={<LadduAuction />} />
            <Route path="auction/winners" element={<AuctionWinners />} />
            <Route path="auction/:id" element={<AuctionDetails />} />
            <Route path="auction/:id/live" element={<AddBid />} />

            <Route path="expenses" element={<Expenses />} />
            <Route path="expenses/new" element={<Guard permission="expenses.create"><AddExpense /></Guard>} />
            <Route path="expenses/categories" element={<Categories />} />
            <Route path="expenses/:id" element={<ExpenseDetails />} />

            <Route path="transactions" element={<Transactions />} />
            <Route path="transactions/:id" element={<TransactionDetails />} />

            <Route path="reports" element={<Reports />} />
            <Route path="reports/collections" element={<CollectionReport />} />
            <Route path="reports/expenses" element={<ExpenseReport />} />
            <Route path="reports/balance-sheet" element={<BalanceSheet />} />
            <Route path="reports/compare" element={<CompareYears />} />

            <Route path="committee" element={<Members />} />
            <Route path="committee/roles" element={<Roles />} />
            <Route path="committee/permissions" element={<Permissions />} />

            <Route path="audit" element={<Guard permission="audit.view"><AuditLogs /></Guard>} />
            <Route path="import" element={<Guard permission="settings.manage"><ImportData /></Guard>} />
            <Route path="messages" element={<Guard permission="collections.create"><Messages /></Guard>} />

            <Route path="settings" element={<Navigate to="/settings/profile" replace />} />
            <Route path="settings/profile" element={<Profile />} />
            <Route path="settings/festival" element={<FestivalSettings />} />
            <Route path="settings/general" element={<GeneralSettings />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <CelebrationLayer />
      <Toaster position="top-center" richColors closeButton theme={dark ? 'dark' : 'light'} toastOptions={{ className: 'rounded-xl' }} />
    </MotionConfig>
  )
}
