import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { EventAccessPage } from './pages/EventAccessPage';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AdminLayout } from './layouts/AdminLayout';
import { CustomerLayout } from './layouts/CustomerLayout';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { CreateEventPage } from './pages/admin/CreateEventPage';
import { ManageEventsPage } from './pages/admin/ManageEventsPage';
import { PhotoGalleryAdminPage } from './pages/admin/PhotoGalleryAdminPage';
import { QRManagementPage } from './pages/admin/QRManagementPage';
import { GoogleDriveImportPage } from './pages/admin/GoogleDriveImportPage';
import { FaceProcessingPage } from './pages/admin/FaceProcessingPage';
import { DMMLAnalyticsPage } from './pages/admin/DMMLAnalyticsPage';
import { DMMLDocsPage } from './pages/admin/DMMLDocsPage';
import { UserManagementPage, AdminSettingsPage } from './pages/admin/UsersAndSettingsPages';
import {
  CustomerDashboardPage,
  CustomerHistoryPage,
  CustomerProfilePage,
} from './pages/CustomerPages';

export function App() {
  return (
    <Routes>
      {/* Public Routes */}
      <Route path="/" element={<LandingPage />} />
      {/* /events is redirected — no public event catalogue per spec */}
      <Route path="/events" element={<Navigate to="/" replace />} />
      <Route path="/e/:token" element={<EventAccessPage />} />

      {/* Auth Routes */}
      <Route path="/login" element={<AuthPage portal="customer" defaultMode="login" />} />
      <Route path="/register" element={<AuthPage portal="customer" defaultMode="register" />} />
      <Route path="/admin/login" element={<AuthPage portal="admin" defaultMode="login" />} />
      <Route path="/admin/register" element={<AuthPage portal="admin" defaultMode="register" />} />

      {/* Admin Portal */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRole="admin">
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminDashboardPage />} />
        <Route path="events" element={<ManageEventsPage />} />
        <Route path="events/create" element={<CreateEventPage />} />
        <Route path="drive-import" element={<GoogleDriveImportPage />} />
        <Route path="photos" element={<PhotoGalleryAdminPage />} />
        <Route path="qr" element={<QRManagementPage />} />
        <Route path="processing" element={<FaceProcessingPage />} />
        <Route path="dmml" element={<DMMLAnalyticsPage />} />
        <Route path="dmml-docs" element={<DMMLDocsPage />} />
        <Route path="users" element={<UserManagementPage />} />
        <Route path="settings" element={<AdminSettingsPage />} />
      </Route>

      {/* Customer Portal */}
      <Route
        path="/customer"
        element={
          <ProtectedRoute allowedRole="customer">
            <CustomerLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<CustomerDashboardPage />} />
        <Route path="history" element={<CustomerHistoryPage />} />
        <Route path="profile" element={<CustomerProfilePage />} />
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
