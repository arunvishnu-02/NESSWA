import { createBrowserRouter, ScrollRestoration, Outlet, Navigate } from 'react-router-dom';
import AdminLayout from './admin/AdminLayout';
import AdminLogin from './admin/pages/AdminLogin';
import AdminDashboard from './admin/pages/AdminDashboard';
import AdminOrders from './admin/pages/AdminOrders';
import AdminOrderDetail from './admin/pages/AdminOrderDetail';
import AdminProducts from './admin/pages/AdminProducts';
import AdminCategories from './admin/pages/AdminCategories';
import AdminProductForm from './admin/pages/AdminProductForm';
import AdminInventory from './admin/pages/AdminInventory';
import AdminCustomers from './admin/pages/AdminCustomers';
import AdminCoupons from './admin/pages/AdminCoupons';
import AdminReports from './admin/pages/AdminReports';
import AdminDelivery from './admin/pages/AdminDelivery';
import AdminSettings from './admin/pages/AdminSettings';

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
