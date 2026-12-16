"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

/**
 * Unread notification count for the signed-in user, kept live.
 *
 * The dashboard shell calls this once and hands the number to the header and
 * both sidebars. Before, each of those three components fetched it on its
 * own after every page load (an auth check, a profile read and a count each)
 * and opened its own realtime channel on the whole notifications table.
 */
export function useUnreadNotificationCount(profileId: string | null | undefined): number {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!profileId) return;
    let cancelled = false;

    const fetchUnreadCount = async () => {
      try {
        const { count, error } = await supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", profileId)
          .is("read_at", null);

        if (!cancelled && !error && count !== null) {
          setUnreadCount(count);
        }
      } catch (err) {
        console.error("Failed to fetch unread notification count:", err);
      }
    };

    fetchUnreadCount();

    // Only this user's notifications wake the count up.
    const channel = supabase
      .channel("unread-notifications-" + profileId + "-" + Math.random().toString(36).slice(2, 8))
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${profileId}`,
        },
        () => {
          fetchUnreadCount();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [profileId]);

  return unreadCount;
}
