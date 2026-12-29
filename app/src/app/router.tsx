import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { LoadingState } from '@/components/ui';
import { envResult } from '@/lib/env';
import { AppLayout } from './AppLayout';
import { lazyScreen } from './lazyScreen';
import { EnvErrorScreen } from './EnvErrorScreen';
import { RouteErrorScreen } from './RouteErrorScreen';
import { Providers } from './Providers';
import { RouteGuard, type RouteAccess, type RouteHandle } from './RouteGuard';
import { TabsLayout } from './TabsLayout';

// Every screen is loaded on demand to keep the first load small.
// Dev only: plain lazy, so the live app never preloads it.
const DesignPage = lazy(() => import('@/dev/DesignPage'));
const WelcomePage = lazyScreen(() => import('@/features/auth/components/WelcomePage'));
const SignUpPage = lazyScreen(() => import('@/features/auth/components/SignUpPage'));
const LogInPage = lazyScreen(() => import('@/features/auth/components/LogInPage'));
const ForgotPasswordPage = lazyScreen(
  () => import('@/features/auth/components/ForgotPasswordPage'),
);
const ResetPasswordPage = lazyScreen(() => import('@/features/auth/components/ResetPasswordPage'));
const SetupPage = lazyScreen(() => import('@/features/profile/components/SetupPage'));
const HomePage = lazyScreen(() => import('@/features/groups/components/HomePage'));
const InboxPage = lazyScreen(() => import('@/features/notifications/components/InboxPage'));
const SpendingPage = lazyScreen(() => import('@/features/spending/components/SpendingPage'));
const PersonalExpensePage = lazyScreen(
  () => import('@/features/spending/components/PersonalExpensePage'),
);
const CreateGroupPage = lazyScreen(() => import('@/features/groups/components/CreateGroupPage'));
const GroupReadyPage = lazyScreen(() => import('@/features/groups/components/GroupReadyPage'));
const JoinGroupPage = lazyScreen(() => import('@/features/groups/components/JoinGroupPage'));
const GroupPage = lazyScreen(() => import('@/features/groups/components/GroupPage'));
const AddExpensePage = lazyScreen(() => import('@/features/expenses/components/AddExpensePage'));
const ExpenseDetailPage = lazyScreen(
  () => import('@/features/expenses/components/ExpenseDetailPage'),
);
const EditExpensePage = lazyScreen(() => import('@/features/expenses/components/EditExpensePage'));
const PayPage = lazyScreen(() => import('@/features/payments/components/PayPage'));
const PeoplePage = lazyScreen(() => import('@/features/people/components/PeoplePage'));
const PersonPage = lazyScreen(() => import('@/features/payments/components/PersonPage'));
const ProfilePage = lazyScreen(() => import('@/features/profile/components/ProfilePage'));
const AccountSettingsPage = lazyScreen(
  () => import('@/features/profile/components/AccountSettingsPage'),
);
const ChangePasswordPage = lazyScreen(
  () => import('@/features/profile/components/ChangePasswordPage'),
);
const PaymentMethodsPage = lazyScreen(
  () => import('@/features/profile/components/PaymentMethodsPage'),
);
const PaymentMethodFormPage = lazyScreen(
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
                  { path: '/people', element: <PeoplePage /> },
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
              { path: '/people/:userId', element: <PersonPage /> },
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
