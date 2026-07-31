'use client';

import React, { useState, useEffect } from 'react';
import { useDashboardStore, useAuthStore } from '@/lib/store';
import Sidebar from './Sidebar';
import Header from './Header';

export default function Layout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const dashboardMode = useDashboardStore((state) => state.dashboardMode);
  const setCredentials = useAuthStore((state) => state.setCredentials);

  // The auth store lives in memory, so a refresh loses the role and state
  // access even though the session cookie is still valid. Restore it from the
  // session the middleware already validated.
  useEffect(() => {
    let cancelled = false;

    fetch('/api/auth/session')
      .then((response) => (response.ok ? response.json() : null))
      .then((session) => {
        if (cancelled || !session?.authenticated) return;
        setCredentials(session.username, '', session.role, session.allowedStates);
      })
      .catch(() => {
        // Middleware still guards every route; leave the store at its default
      });

    return () => {
      cancelled = true;
    };
  }, [setCredentials]);

  return (
    <div className="flex h-screen bg-gray-100">
      {/* Sidebar */}
      <div
        className={`transition-all duration-300 ${
          sidebarOpen ? 'w-72' : 'w-0 overflow-hidden'
        } bg-white shadow-lg`}
      >
        <Sidebar isOpen={sidebarOpen} />
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-auto flex flex-col">
        <Header onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} />
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
