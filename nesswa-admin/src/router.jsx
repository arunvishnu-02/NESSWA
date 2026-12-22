import { lazy } from 'react';
import { createBrowserRouter, ScrollRestoration, Outlet, Navigate } from 'react-router-dom';
import AdminLayout from './admin/AdminLayout';
import AdminLogin from './admin/pages/AdminLogin';
const AdminDashboard = lazy(() => import('./admin/pages/AdminDashboard'));
const AdminOrders = lazy(() => import('./admin/pages/AdminOrders'));
const AdminOrderDetail = lazy(() => import('./admin/pages/AdminOrderDetail'));
const AdminProducts = lazy(() => import('./admin/pages/AdminProducts'));
const AdminCategories = lazy(() => import('./admin/pages/AdminCategories'));
const AdminProductForm = lazy(() => import('./admin/pages/AdminProductForm'));
const AdminInventory = lazy(() => import('./admin/pages/AdminInventory'));
const AdminCustomers = lazy(() => import('./admin/pages/AdminCustomers'));
const AdminCoupons = lazy(() => import('./admin/pages/AdminCoupons'));
const AdminReports = lazy(() => import('./admin/pages/AdminReports'));
const AdminDelivery = lazy(() => import('./admin/pages/AdminDelivery'));
const AdminSettings = lazy(() => import('./admin/pages/AdminSettings'));

// The dashboard is served from nesswaelitestore.com/admin/ as plain files (see vite.config.js),
// so every route lives under /admin. The shop itself is the plain HTML site one folder up.
const Root = () => (<><ScrollRestoration /><Outlet /></>);

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/admin/login', element: <AdminLogin /> },
      {
        element: <AdminLayout />,
        children: [
          { path: '/admin', element: <AdminDashboard /> },
          { path: '/admin/orders', element: <AdminOrders /> },
          // The New order panel opens over the Orders page, at its own address.
          { path: '/admin/orders/new', element: <AdminOrders /> },
          { path: '/admin/orders/:id', element: <AdminOrderDetail /> },
          { path: '/admin/products', element: <AdminProducts /> },
          { path: '/admin/products/new', element: <AdminProductForm /> },
          { path: '/admin/products/:id/edit', element: <AdminProductForm /> },
          { path: '/admin/categories', element: <AdminCategories /> },
          { path: '/admin/inventory', element: <AdminInventory /> },
          { path: '/admin/customers', element: <AdminCustomers /> },
          { path: '/admin/coupons', element: <AdminCoupons /> },
          { path: '/admin/reports', element: <AdminReports /> },
          { path: '/admin/delivery', element: <AdminDelivery /> },
          { path: '/admin/settings', element: <AdminSettings /> },
        ],
      },
      { path: '*', element: <Navigate to="/admin" replace /> },
    ],
  },
]);
