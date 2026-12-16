"use client";

import React, { useState } from "react";
import { StudentSidebar } from "./student-sidebar";
import { DashboardHeader } from "./dashboard-header";
import { MobileDashboardNav } from "./mobile-dashboard-nav";
import { GuideButton, GuideProvider } from "@/components/guide/page-guide";
import { useUnreadNotificationCount } from "./use-unread-notifications";

interface StudentShellProps {
  children: React.ReactNode;
  userName: string;
  userEmail: string;
  activeBatches?: any[];
  profileId?: string | null;
}

export function StudentShell({
  children,
  userName,
  userEmail,
  activeBatches = [],
  profileId,
}: StudentShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const unreadCount = useUnreadNotificationCount(profileId);

  return (
    <GuideProvider role="STUDENT">
    <div className="authenticated-shell flex h-screen w-screen bg-bg-soft text-text overflow-hidden">
      {/* Desktop sidebar */}
      <StudentSidebar className="hidden lg:flex lg:w-64 lg:shrink-0" activeBatches={activeBatches} unreadCount={unreadCount} />

      {/* Mobile sidebar drawer */}
      <MobileDashboardNav
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        role="STUDENT"
        activeBatches={activeBatches}
        unreadCount={unreadCount}
      />


      {/* Main viewport area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Portal Header */}
        <DashboardHeader
          role="STUDENT"
          userName={userName}
          userEmail={userEmail}
          onMenuToggle={() => setSidebarOpen(true)}
          unreadCount={unreadCount}
        />

        {/* Scrollable Main Content Container */}
        <main className="flex-1 overflow-y-auto px-6 py-8 focus:outline-none">
          <div className="mx-auto max-w-7xl">
            <GuideButton variant="inline" />
            {children}
          </div>
        </main>
      </div>
    </div>
    </GuideProvider>
  );
}
