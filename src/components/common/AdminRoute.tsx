import React, { type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { isAdmin as checkIsAdmin, isMarketing, isSuperAdmin } from '../../utils/rbac';
import AppPageLoader from './AppPageLoader';

interface AdminRouteProps {
  children: ReactNode;
  superOnly?: boolean;
  /** Also open to the marketing team */
  marketing?: boolean;
}

export default function AdminRoute({ children, superOnly, marketing }: AdminRouteProps) {
  const { user, loading } = useAuth();

  if (loading) {
    return <AppPageLoader message="Loading..." />;
  }

  const isAdmin = checkIsAdmin(user) || (marketing && isMarketing(user));

  if (!isAdmin || (superOnly && !isSuperAdmin(user))) {
    // Non-admin staff attempting to access admin-only route are redirected to Overview
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
