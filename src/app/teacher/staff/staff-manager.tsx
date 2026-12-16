"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Eye, EyeOff, KeyRound, Loader2, Power, UserPlus } from "lucide-react";
import {
  createStaffAction,
  setStaffActiveAction,
  setStaffPasswordAction,
} from "@/app/actions/staff";
import type { StaffRow } from "@/lib/staff/service";

const inputClass =
  "mt-1.5 min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10";
const labelClass = "text-xs font-black tracking-wide text-slate-600";
const buttonBase =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-black transition disabled:cursor-not-allowed disabled:opacity-60";

function statusLabel(status: StaffRow["status"]) {
  return status === "ACTIVE" ? "চালু" : "বন্ধ";
}

export function StaffManager({
  initialStaff,
  loadError,
}: {
  initialStaff: StaffRow[];
  loadError: string | null;
}) {
  const router = useRouter();
  const [staff, setStaff] = useState<StaffRow[]>(initialStaff);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [creating, startCreate] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");

  function onCreate(event: React.FormEvent) {
    event.preventDefault();
    startCreate(async () => {
      const result = await createStaffAction({ fullName, email, password });
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      setStaff((rows) => [...rows, result.data]);
      setFullName("");
      setEmail("");
      setPassword("");
      toast.success(`${result.data.fullName}-এর staff অ্যাকাউন্ট বানানো হয়েছে`);
      router.refresh();
    });
  }

  async function onToggle(row: StaffRow) {
    const turnOn = row.status !== "ACTIVE";
    if (!turnOn && !window.confirm(`${row.fullName}-এর লগইন বন্ধ করবেন? পরে আবার চালু করা যাবে।`)) return;
    setBusyId(row.id);
    const result = await setStaffActiveAction(row.id, turnOn);
    setBusyId(null);
    if (!result.success) {
      toast.error(result.message);
      return;
    }
    setStaff((rows) => rows.map((r) => (r.id === row.id ? result.data : r)));
    toast.success(turnOn ? "লগইন আবার চালু হয়েছে" : "লগইন বন্ধ করা হয়েছে");
    router.refresh();
  }

  async function onPasswordSave(row: StaffRow) {
    setBusyId(row.id);
    const result = await setStaffPasswordAction(row.id, newPassword);
    setBusyId(null);
    if (!result.success) {
      toast.error(result.message);
      return;
    }
    setPasswordFor(null);
    setNewPassword("");
    toast.success(`${row.fullName}-এর নতুন পাসওয়ার্ড সেভ হয়েছে`);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <form
        onSubmit={onCreate}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-center gap-2 text-base font-black text-slate-900">
          <UserPlus className="h-5 w-5 text-primary" />
          নতুন staff যোগ করুন
        </div>
        <label className="block">
          <span className={labelClass}>নাম</span>
          <input
            className={inputClass}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            minLength={2}
            maxLength={80}
            autoComplete="off"
          />
        </label>
        <label className="block">
          <span className={labelClass}>ইমেইল (এটা দিয়েই লগইন করবে)</span>
          <input
            className={inputClass}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="off"
          />
        </label>
        <label className="block">
          <span className={labelClass}>পাসওয়ার্ড (অন্তত ৮ অক্ষর)</span>
          <div className="relative">
            <input
              className={`${inputClass} pr-12`}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-0 top-1.5 flex h-12 w-12 items-center justify-center text-slate-500"
              aria-label={showPassword ? "পাসওয়ার্ড লুকান" : "পাসওয়ার্ড দেখুন"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </label>
        <button type="submit" disabled={creating} className={`${buttonBase} w-full bg-primary text-white`}>
          {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
          অ্যাকাউন্ট বানান
        </button>
        <p className="text-xs font-semibold leading-relaxed text-slate-500">
          ইমেইল আর পাসওয়ার্ডটা staff-কে নিজে জানিয়ে দিন। তারা সাধারণ লগইন পাতা থেকেই ঢুকবে।
        </p>
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 text-base font-black text-slate-900">Staff তালিকা</div>
        {loadError ? (
          <p className="rounded-xl bg-amber-50 p-4 text-sm font-semibold text-amber-800">{loadError}</p>
        ) : staff.length === 0 ? (
          <p className="text-sm font-semibold text-slate-500">এখনো কোনো staff অ্যাকাউন্ট নেই।</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {staff.map((row) => (
              <li key={row.id} className="space-y-3 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-black text-slate-900">{row.fullName}</div>
                    <div className="truncate text-xs font-semibold text-slate-500">{row.email}</div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-black ${
                      row.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {statusLabel(row.status)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => onToggle(row)}
                    className={`${buttonBase} border ${
                      row.status === "ACTIVE"
                        ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                        : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                    }`}
                  >
                    {busyId === row.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}
                    {row.status === "ACTIVE" ? "লগইন বন্ধ করুন" : "আবার চালু করুন"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => {
                      setPasswordFor(passwordFor === row.id ? null : row.id);
                      setNewPassword("");
                    }}
                    className={`${buttonBase} border border-slate-200 text-slate-700 hover:bg-slate-50`}
                  >
                    <KeyRound className="h-4 w-4" />
                    নতুন পাসওয়ার্ড
                  </button>
                </div>
                {passwordFor === row.id && (
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="block min-w-[220px] flex-1">
                      <span className={labelClass}>নতুন পাসওয়ার্ড (অন্তত ৮ অক্ষর)</span>
                      <input
                        className={inputClass}
                        type="text"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        minLength={8}
                        maxLength={72}
                        autoComplete="new-password"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busyId === row.id || newPassword.length < 8}
                      onClick={() => onPasswordSave(row)}
                      className={`${buttonBase} bg-primary text-white`}
                    >
                      সেভ করুন
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
