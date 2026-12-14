"use client";

import React, { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Smartphone, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { createPairingCodeAction, revokeDeviceAction } from "@/app/actions/omr";
import { QrSvg } from "@/components/omr/qr-svg";
import { pairingQrText } from "@/lib/omr/pairing-qr";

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
  const [now, setNow] = useState(() => Date.now());
  // Phones already paired when the code was made; a new one in the list means the scan worked.
  const [knownIds, setKnownIds] = useState<Set<string> | null>(null);

  const expired = code ? new Date(code.expiresAt).getTime() <= now : false;
  const fresh = code && knownIds ? devices.find((d) => !knownIds.has(d.id)) : undefined;
  const waiting = Boolean(code && !expired && !fresh);

  // While a code is showing, check every few seconds whether the phone has paired.
  useEffect(() => {
    if (!waiting) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => router.refresh(), 4000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [waiting, router]);

  const freshName = fresh?.name;
  useEffect(() => {
    if (freshName) toast.success(`"${freshName}" is paired.`);
  }, [freshName]);

  const secondsLeft = code ? Math.max(0, Math.round((new Date(code.expiresAt).getTime() - now) / 1000)) : 0;

  const makeCode = () =>
    start(async () => {
      const res = await createPairingCodeAction();
      if (!res.success || !res.data) {
        toast.error(res.success ? "Could not make a code." : res.message);
        return;
      }
      setKnownIds(new Set(devices.map((d) => d.id)));
      setNow(Date.now());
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

      {fresh && (
        <p className="flex items-center gap-2 rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800">
          <CheckCircle2 className="h-4 w-4" /> &quot;{fresh.name}&quot; is paired and can download exams now.
        </p>
      )}

      {code && waiting && (
        <div className="flex flex-wrap items-center gap-5 rounded-xl border border-primary/30 bg-bg-soft p-4 text-sm">
          <QrSvg text={pairingQrText(siteUrl, code.code)} label="QR code for pairing a phone" />
          <div className="min-w-[200px] flex-1 space-y-2">
            <p className="font-bold text-primary">Scan this with the OMR app</p>
            <p>
              In the app, open the &quot;Shifat&apos;s Tale&quot; tab, tap the pair button and then &quot;Scan QR&quot;. The
              phone fills in the site and the code itself.
            </p>
            <p className="flex items-center gap-2 text-xs text-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Waiting for the phone · works once,{" "}
              {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")} left
            </p>
            <details className="text-xs text-muted">
              <summary className="cursor-pointer font-semibold">Type it in instead</summary>
              <p className="mt-2">
                Site: <span className="font-mono font-bold text-text">{siteUrl}</span>
              </p>
              <p className="mt-1">
                Code:{" "}
                <span className="font-mono text-xl font-extrabold tracking-widest text-primary">{code.code}</span>
              </p>
            </details>
          </div>
        </div>
      )}

      {code && expired && !fresh && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <span>This code has expired. Make a new one to pair a phone.</span>
          <button type="button" onClick={makeCode} disabled={pending} className="rounded-lg bg-white px-3 py-1.5 font-bold text-primary">
            New code
          </button>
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
