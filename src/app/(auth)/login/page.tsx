import React from "react";
import { redirect } from "next/navigation";
import { teacherHomeFor } from "@/lib/roles";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { LoginView } from "./login-view";

export default async function LoginPage() {
  // Authoritative server-side status resolution
  const { destination, profile } = await resolveAuthenticatedDestination();

  // If already authenticated, redirect immediately based on role/status
  if (destination === "TEACHER_DASHBOARD") {
    redirect(teacherHomeFor(profile?.role));
  }
  if (destination === "STUDENT_DASHBOARD") {
    redirect("/student");
  }
  if (destination === "PENDING_APPROVAL") {
    redirect("/pending-approval");
  }
  if (destination === "ACCOUNT_DISABLED") {
    redirect("/account-disabled");
  }

  // If unauthenticated or invalid profile, show the login form
  return <LoginView />;
}
