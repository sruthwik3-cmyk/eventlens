import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({
  children,
  allowedRole,
}: {
  children: React.ReactNode;
  allowedRole?: 'admin' | 'customer';
}) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#09090b]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-brand-600 border-t-transparent animate-spin" />
          <p className="text-sm text-slate-500 dark:text-zinc-400">Loading your workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    const target = allowedRole === 'admin' ? '/admin/login' : '/login';
    return <Navigate to={target} state={{ from: location.pathname }} replace />;
  }

  if (allowedRole) {
    const isOrg = user.role === 'admin' || user.role === 'organizer' || user.role === 'superadmin';
    if (allowedRole === 'admin' && !isOrg) {
      return <Navigate to="/customer" replace />;
    }
    if (allowedRole === 'customer' && user.role !== 'customer') {
      return <Navigate to="/admin" replace />;
    }
  }

  return <>{children}</>;
}
