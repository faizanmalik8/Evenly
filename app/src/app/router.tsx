import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { LoadingState } from '@/components/ui';
import { envResult } from '@/lib/env';
import { AppLayout } from './AppLayout';
import { EnvErrorScreen } from './EnvErrorScreen';
import { RouteErrorScreen } from './RouteErrorScreen';
import { Providers } from './Providers';
import { RouteGuard, type RouteAccess, type RouteHandle } from './RouteGuard';
import { TabsLayout } from './TabsLayout';

// Every screen is loaded on demand to keep the first load small.
const DesignPage = lazy(() => import('@/dev/DesignPage'));
const WelcomePage = lazy(() => import('@/features/auth/components/WelcomePage'));
const SignUpPage = lazy(() => import('@/features/auth/components/SignUpPage'));
const LogInPage = lazy(() => import('@/features/auth/components/LogInPage'));
const ForgotPasswordPage = lazy(() => import('@/features/auth/components/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/features/auth/components/ResetPasswordPage'));
const SetupPage = lazy(() => import('@/features/profile/components/SetupPage'));
const HomePage = lazy(() => import('@/features/groups/components/HomePage'));
const InboxPage = lazy(() => import('@/features/notifications/components/InboxPage'));
const SpendingPage = lazy(() => import('@/features/spending/components/SpendingPage'));
const PersonalExpensePage = lazy(
  () => import('@/features/spending/components/PersonalExpensePage'),
);
const CreateGroupPage = lazy(() => import('@/features/groups/components/CreateGroupPage'));
const GroupReadyPage = lazy(() => import('@/features/groups/components/GroupReadyPage'));
const JoinGroupPage = lazy(() => import('@/features/groups/components/JoinGroupPage'));
const GroupPage = lazy(() => import('@/features/groups/components/GroupPage'));
const AddExpensePage = lazy(() => import('@/features/expenses/components/AddExpensePage'));
const ExpenseDetailPage = lazy(() => import('@/features/expenses/components/ExpenseDetailPage'));
const EditExpensePage = lazy(() => import('@/features/expenses/components/EditExpensePage'));
const PayPage = lazy(() => import('@/features/payments/components/PayPage'));
const ProfilePage = lazy(() => import('@/features/profile/components/ProfilePage'));
const AccountSettingsPage = lazy(() => import('@/features/profile/components/AccountSettingsPage'));
const ChangePasswordPage = lazy(() => import('@/features/profile/components/ChangePasswordPage'));
const PaymentMethodsPage = lazy(() => import('@/features/profile/components/PaymentMethodsPage'));
const PaymentMethodFormPage = lazy(
  () => import('@/features/profile/components/PaymentMethodFormPage'),
);

const access = (a: RouteAccess) => ({ access: a }) satisfies RouteHandle;

/** /dev/design needs no backend, so it works even before .env.local is filled in. Dev builds only. */
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/dev/design',
        element: (
          <Suspense fallback={<LoadingState />}>
            <DesignPage />
          </Suspense>
        ),
      },
    ]
  : [];

const appRoutes: RouteObject[] = envResult.ok
  ? [
      {
        errorElement: <RouteErrorScreen />,
        element: (
          <Providers>
            <AppLayout />
          </Providers>
        ),
        children: [
          {
            element: <RouteGuard />,
            children: [
              // Signed out only
              { path: '/welcome', element: <WelcomePage />, handle: access('public') },
              { path: '/signup', element: <SignUpPage />, handle: access('public') },
              { path: '/login', element: <LogInPage />, handle: access('public') },
              {
                path: '/forgot-password',
                element: <ForgotPasswordPage />,
                handle: access('public'),
              },
              // Opened from the reset email; the screen handles signed-in and expired links itself
              { path: '/reset-password', element: <ResetPasswordPage />, handle: access('any') },
              // Signed in, phone not saved yet
              { path: '/setup', element: <SetupPage />, handle: access('setup') },
              // Signed in and set up (default access is 'protected')
              {
                element: <TabsLayout />,
                children: [
                  { path: '/', element: <HomePage /> },
                  { path: '/spending', element: <SpendingPage /> },
                  { path: '/inbox', element: <InboxPage /> },
                  { path: '/profile', element: <ProfilePage /> },
                ],
              },
              { path: '/spending/new', element: <PersonalExpensePage /> },
              { path: '/spending/:id/edit', element: <PersonalExpensePage /> },
              { path: '/groups/new', element: <CreateGroupPage /> },
              { path: '/groups/:id', element: <GroupPage /> },
              { path: '/groups/:id/ready', element: <GroupReadyPage /> },
              { path: '/groups/:id/expenses/new', element: <AddExpensePage /> },
              { path: '/groups/:id/expenses/:expenseId', element: <ExpenseDetailPage /> },
              { path: '/groups/:id/expenses/:expenseId/edit', element: <EditExpensePage /> },
              { path: '/groups/:id/pay/:userId', element: <PayPage /> },
              // /join/:code is what the group QR link opens
              { path: '/join', element: <JoinGroupPage /> },
              { path: '/join/:code', element: <JoinGroupPage /> },
              { path: '/profile/settings', element: <AccountSettingsPage /> },
              { path: '/profile/settings/password', element: <ChangePasswordPage /> },
              { path: '/profile/payment-methods', element: <PaymentMethodsPage /> },
              { path: '/profile/payment-methods/new', element: <PaymentMethodFormPage /> },
              { path: '/profile/payment-methods/:id/edit', element: <PaymentMethodFormPage /> },
              { path: '*', element: <Navigate to="/" replace />, handle: access('any') },
            ],
          },
        ],
      },
    ]
  : [{ path: '*', element: <EnvErrorScreen problems={envResult.problems} /> }];

export const router = createBrowserRouter([...devRoutes, ...appRoutes]);
