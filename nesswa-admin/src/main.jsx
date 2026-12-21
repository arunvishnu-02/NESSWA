import React from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { AuthProvider } from './context/AuthContext';
import { ProductsProvider } from './context/ProductsContext';
import { SettingsProvider } from './context/SettingsContext';
import { DialogProvider } from './admin/dialogs';
import { installInputGuards } from './admin/inputGuards';
import './styles/global.css';

installInputGuards();

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <SettingsProvider>
        <ProductsProvider>
          <DialogProvider>
            <RouterProvider router={router} />
          </DialogProvider>
        </ProductsProvider>
      </SettingsProvider>
    </AuthProvider>
  </React.StrictMode>,
);
