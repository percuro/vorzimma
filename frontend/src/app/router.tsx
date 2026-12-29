import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { Loading, PageFailed } from '../components/Status';
import { TodayPage } from '../pages/TodayPage';
import { takeAnswer } from '../lib/connected';
import { lazyPage } from './lazy';
import { Moved } from './Moved';

// Today is what people open, so it is in the main chunk. Every other page is its own chunk,
// loaded on first use; the service worker precaches all of them.
const page = {
  invite: lazyPage(() => import('../pages/InvitePage'), (m) => m.InvitePage),
  register: lazyPage(() => import('../pages/RegisterPage'), (m) => m.RegisterPage),
  forgotPassword: lazyPage(() => import('../pages/ForgotPasswordPage'), (m) => m.ForgotPasswordPage),
  display: lazyPage(() => import('../pages/DisplayPage'), (m) => m.DisplayPage),
  signin: lazyPage(() => import('../pages/SigninPage'), (m) => m.SigninPage),
  calendar: lazyPage(() => import('../pages/CalendarPage'), (m) => m.CalendarPage),
  tasks: lazyPage(() => import('../pages/TasksPage'), (m) => m.TasksPage),
  galaxy: lazyPage(() => import('../pages/GalaxyPage'), (m) => m.GalaxyPage),
  areas: lazyPage(() => import('../pages/areas/AreasPage'), (m) => m.AreasPage),
  food: lazyPage(() => import('../pages/areas/FoodPage'), (m) => m.FoodPage),
  car: lazyPage(() => import('../pages/areas/CarPage'), (m) => m.CarPage),
  money: lazyPage(() => import('../pages/areas/MoneyPage'), (m) => m.MoneyPage),
  training: lazyPage(() => import('../pages/areas/TrainingPage'), (m) => m.TrainingPage),
  connected: lazyPage(() => import('../pages/ConnectedPage'), (m) => m.ConnectedPage),
  steps: lazyPage(() => import('../pages/StepsPage'), (m) => m.StepsPage),
  profile: lazyPage(() => import('../pages/ProfilePage'), (m) => m.ProfilePage),
  admin: lazyPage(() => import('../pages/AdminPage'), (m) => m.AdminPage),
};

// Back from an app that was to be connected: its answer leaves the address before anything else reads it
takeAnswer();

// Pages without the app's frame: one-time links (token in the fragment), registration, the screen on the wall
// and the login for other apps
const standalone = { HydrateFallback: Loading, errorElement: <PageFailed /> };

export const router = createBrowserRouter([
  { path: '/invite', lazy: page.invite, ...standalone },
  { path: '/register', lazy: page.register, ...standalone },
  { path: '/forgot-password', lazy: page.forgotPassword, ...standalone },
  { path: '/display', lazy: page.display, ...standalone },
  { path: '/signin', lazy: page.signin, ...standalone },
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
          { path: 'calendar', lazy: page.calendar },
          { path: 'week', element: <Moved to="/calendar" /> },
          { path: 'planner', element: <Moved to="/calendar" also={{ view: 'month' }} /> },
          { path: 'tasks', lazy: page.tasks },
          { path: 'galaxy', lazy: page.galaxy },
          { path: 'areas', lazy: page.areas },
          { path: 'areas/food', lazy: page.food },
          { path: 'areas/car', lazy: page.car },
          { path: 'areas/money', lazy: page.money },
          { path: 'areas/training', lazy: page.training },
          { path: 'apps', element: <Moved to="/areas" /> },
          { path: 'connected', lazy: page.connected },
          { path: 'steps', lazy: page.steps },
          { path: 'profile', lazy: page.profile },
          { path: 'admin', lazy: page.admin },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);
