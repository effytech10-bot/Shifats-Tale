"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Smartphone, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { createPairingCodeAction, revokeDeviceAction } from "@/app/actions/omr";

export interface DeviceRow {
  id: string;
  name: string;
  lastSeenAt: string | null;
  createdAt: string;
}

export function DevicePanel({ devices }: { devices: DeviceRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const siteUrl = typeof window !== "undefined" ? window.location.origin : "";

  const makeCode = () =>
    start(async () => {
      const res = await createPairingCodeAction();
      if (!res.success || !res.data) {
        toast.error(res.success ? "Could not make a code." : res.message);
        return;
      }
      setCode(res.data);
    });

  const revoke = (d: DeviceRow) => {
    if (!window.confirm(`Remove "${d.name}"? It will stop downloading exams and sending scans until paired again.`)) return;
    start(async () => {
      const res = await revokeDeviceAction(d.id);
      if (!res.success) toast.error(res.message);
      else {
        toast.success("Phone removed.");
        router.refresh();
      }
    });
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border/40 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-primary">
          <Smartphone className="h-5 w-5" /> Scanner phones
        </h2>
        <button
          type="button"
          onClick={makeCode}
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" />} Pair a phone
        </button>
      </div>

      {code && (
        <div className="rounded-xl border border-primary/30 bg-bg-soft p-4 text-sm">
          <p>In the OMR app, open the &quot;Shifat&apos;s Tale&quot; tab and enter:</p>
          <p className="mt-2">
            Site: <span className="font-mono font-bold">{siteUrl}</span>
          </p>
          <p className="mt-1">
            Code: <span className="font-mono text-2xl font-extrabold tracking-widest text-primary">{code.code}</span>
          </p>
          <p className="mt-1 text-xs text-muted">
            Works once, until {new Date(code.expiresAt).toLocaleTimeString()}.
          </p>
        </div>
      )}

      {devices.length === 0 ? (
        <p className="text-sm text-muted">No phone is paired yet.</p>
      ) : (
        <ul className="divide-y divide-border/40">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between py-2 text-sm">
              <div>
                <p className="font-semibold">{d.name}</p>
                <p className="text-xs text-muted">
                  Paired {new Date(d.createdAt).toLocaleDateString()}
                  {d.lastSeenAt ? ` · last seen ${new Date(d.lastSeenAt).toLocaleString()}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => revoke(d)}
                disabled={pending}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
