import React from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { STAFF_HOME } from "@/lib/roles";

export const metadata = { title: "এই পাতা আপনার জন্য খোলা নেই" };

/** Where a staff member lands after opening a page only the main teacher may use. */
export default function TeacherNoAccessPage() {
  return (
    <div className="font-bengali mx-auto max-w-xl rounded-2xl border border-line bg-card p-8 text-center">
      <span aria-hidden className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-amber-50 text-amber-600">
        <Lock className="h-7 w-7" />
      </span>
      <h1 className="mt-4 text-xl font-bold text-text">এই পাতা শুধু মূল শিক্ষকের অ্যাকাউন্ট থেকে খোলা যায়</h1>
      <p className="mt-2 text-base text-muted">
        ছাত্র, ব্যাচ, পেমেন্ট আর আয়-ব্যয়ের পাতাগুলো staff অ্যাকাউন্টে বন্ধ। দরকার হলে মূল শিক্ষককে বলুন।
      </p>
      <Link
        href={STAFF_HOME}
        className="mt-6 inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-6 text-base font-bold text-white hover:bg-primary-dark"
      >
        পরীক্ষার পাতায় যান
      </Link>
    </div>
  );
}
