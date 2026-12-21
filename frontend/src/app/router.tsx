import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { Loading, PageFailed } from '../components/Status';
import { TodayPage } from '../pages/TodayPage';
import { lazyPage } from './lazy';

// Today is what people open, so it is in the main chunk. Every other page is its own chunk,
// loaded on first use; the service worker precaches all of them.
const page = {
  invite: lazyPage(() => import('../pages/InvitePage'), (m) => m.InvitePage),
  register: lazyPage(() => import('../pages/RegisterPage'), (m) => m.RegisterPage),
  forgotPassword: lazyPage(() => import('../pages/ForgotPasswordPage'), (m) => m.ForgotPasswordPage),
  week: lazyPage(() => import('../pages/WeekPage'), (m) => m.WeekPage),
  planner: lazyPage(() => import('../pages/PlannerPage'), (m) => m.PlannerPage),
  tasks: lazyPage(() => import('../pages/TasksPage'), (m) => m.TasksPage),
  galaxy: lazyPage(() => import('../pages/GalaxyPage'), (m) => m.GalaxyPage),
  apps: lazyPage(() => import('../pages/AppsPage'), (m) => m.AppsPage),
  profile: lazyPage(() => import('../pages/ProfilePage'), (m) => m.ProfilePage),
  admin: lazyPage(() => import('../pages/AdminPage'), (m) => m.AdminPage),
};

// Pages without the app's frame: one-time links (token in the fragment) and registration
const standalone = { HydrateFallback: Loading, errorElement: <PageFailed /> };

export const router = createBrowserRouter([
  { path: '/invite', lazy: page.invite, ...standalone },
  { path: '/register', lazy: page.register, ...standalone },
  { path: '/forgot-password', lazy: page.forgotPassword, ...standalone },
  {
    path: '/',
    element: <AppLayout />,
    HydrateFallback: Loading,
    children: [
      {
        // A page that fails to load shows inside the frame, with the navigation still there
        errorElement: <PageFailed />,
        children: [
          { index: true, element: <TodayPage /> },
          { path: 'today', element: <Navigate to="/" replace /> },
          { path: 'week', lazy: page.week },
          { path: 'planner', lazy: page.planner },
          { path: 'tasks', lazy: page.tasks },
          { path: 'galaxy', lazy: page.galaxy },
          { path: 'apps', lazy: page.apps },
          { path: 'profile', lazy: page.profile },
          { path: 'admin', lazy: page.admin },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);
