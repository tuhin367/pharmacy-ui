import React from 'react';
import { useAuth } from '@/core/auth/authContext';
import { OwnerDashboard } from '@/features/dashboard/OwnerDashboard';
import { ManagerDashboard } from '@/features/dashboard/ManagerDashboard';
import { StaffDashboard } from '@/features/dashboard/StaffDashboard';
import { CustomerDashboard } from '@/features/dashboard/CustomerDashboard';

export default function HomeScreen() {
  const { session } = useAuth();

  const role = (session?.role || '').toLowerCase();
  const designation = (session?.designation || '').toLowerCase();

  if (role.includes('owner') || designation.includes('owner')) {
    return <OwnerDashboard />;
  }

  if (role.includes('manager') || designation.includes('manager')) {
    return <ManagerDashboard />;
  }

  if (role.includes('customer') || designation.includes('customer')) {
    return <CustomerDashboard />;
  }

  return <StaffDashboard />;
}
