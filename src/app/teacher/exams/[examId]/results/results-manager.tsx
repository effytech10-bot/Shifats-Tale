"use client";

import React, { useState, useEffect, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import { saveDraftResultsAction, publishResultsAction, unpublishResultsAction } from "@/app/actions/exams";
import { AlertTriangle, Check, CircleCheck, Download, FileText, Search, Send, Undo2, Users } from "lucide-react";
import Link from "next/link";
import toast from "react-hot-toast";
import { calculateGrade, calculatePassFailStatus } from "@/lib/exams/grading";
import { sumParts } from "@/lib/exams/mark-parts";
import { bnMark, bnNum } from "@/lib/results/insights";
import { bnDate, Card, cx, EXAM_TYPE_BN, Pill, SectionTitle, Stat } from "@/components/results/result-ui";
import { Btn, btnCls, Chip, ConfirmDialog, EmptyState, inputCls, Notice, Segmented } from "@/features/question-sets/components/ui";
import { MarksDistributionChart, StatusDonutChart, type StatusSlice } from "./charts";

interface Student {
  enrollmentId: string;
  studentId: string;
  studentCode: string;
  fullName: string;
  enrollmentStatus: string;
}

interface ResultRecord {
  studentId: string;
  enrollmentId: string;
  attendanceStatus: "PRESENT" | "ABSENT";
  obtainedMarks: number | null;
  /** MCQ and CQ parts; when either is set obtainedMarks is their sum. */
  mcqMarks: number | null;
  cqMarks: number | null;
  remarks: string;
}

interface Props {
  examId: string;
  exam: {
    id: string;
    name: string;
    total_marks: number;
    pass_marks: number;
    status: string;
    batch_id: string;
    exam_type: string;
    exam_date: string;
    start_time: string | null;
    duration: number | null;
    description: string | null;
    batches?: { name: string; code: string } | null;
  };
  students: Student[];
  initialResults: ResultRecord[];
  initialMode?: "VIEW" | "EDIT";
  /** Full marks of each part when the exam has an OMR sheet (MCQ = questions × marks). */
  partFullMarks?: { mcq: number; cq: number } | null;
  /** Students whose MCQ mark came from an OMR scan. */
  omrStudentIds?: string[];
  /** Students whose CQ mark came from a scanned CQ strip. */
  cqStripStudentIds?: string[];
  /** OMR scans of this exam that wait on the teacher (unknown roll, on hold). */
  scanIssueCount?: number;
  /** Students with more than one scan (a rescan, or two sheets with the same roll). */
  duplicateStudentCount?: number;
}

export function ResultsManager({
  examId,
  exam,
  students,
  initialResults,
  initialMode,
  partFullMarks = null,
  omrStudentIds = [],
  cqStripStudentIds = [],
  scanIssueCount = 0,
  duplicateStudentCount = 0,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<"VIEW" | "EDIT">(initialMode || (exam.status === "RESULT_PUBLISHED" ? "VIEW" : "EDIT"));

  // In-memory state of results
  const [results, setResults] = useState<Record<string, ResultRecord>>({});
  const [isDirty, setIsDirty] = useState(false);
  // Only rows the teacher changed are saved, so marks that OMR scans wrote
  // while this sheet was open are not overwritten with stale values.
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());

  // MCQ and CQ get their own columns when the exam has an OMR sheet or any
  // result already has a part; otherwise one total per student, as before.
  const splitMode = useMemo(
    () => !!partFullMarks || initialResults.some((r) => r.mcqMarks !== null || r.cqMarks !== null),
    [partFullMarks, initialResults]
  );
  const omrStudents = useMemo(() => new Set(omrStudentIds), [omrStudentIds]);
  const cqStripStudents = useMemo(() => new Set(cqStripStudentIds), [cqStripStudentIds]);

  // Filter and Search states
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState<"ALL" | "PASSED" | "FAILED" | "ABSENT" | "TOP">("ALL");

  // Confirmation modals
  const [showUnpublishConfirm, setShowUnpublishConfirm] = useState(false);
  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  const [publishNote, setPublishNote] = useState("");

  useEffect(() => {
    const initialMap: Record<string, ResultRecord> = {};
    students.forEach((student) => {
      const match = initialResults.find((r) => r.studentId === student.studentId);
      if (match) {
        initialMap[student.studentId] = {
          studentId: student.studentId,
          enrollmentId: student.enrollmentId,
          attendanceStatus: match.attendanceStatus,
          obtainedMarks: match.obtainedMarks !== null ? Number(match.obtainedMarks) : null,
          mcqMarks: match.mcqMarks !== null ? Number(match.mcqMarks) : null,
          cqMarks: match.cqMarks !== null ? Number(match.cqMarks) : null,
          remarks: match.remarks || "",
        };
      } else {
        initialMap[student.studentId] = {
          studentId: student.studentId,
          enrollmentId: student.enrollmentId,
          attendanceStatus: "PRESENT",
          obtainedMarks: null,
          mcqMarks: null,
          cqMarks: null,
          remarks: "",
        };
      }
    });
    setResults(initialMap);
    setIsDirty(false);
    setDirtyIds(new Set());
  }, [students, initialResults]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "You have unsaved marks changes. Are you sure you want to leave?";
        return e.returnValue;
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // Analytics Computation
  const analytics = useMemo(() => {
    const records = Object.values(results);
    const totalEnrolled = students.length;
    let graded = 0;
    let passed = 0;
    let failed = 0;
    let absent = 0;
    let totalMarks = 0;
    let highestScore = -1;
    let lowestScore = exam.total_marks + 1;
    let topPerformer: { name: string; marks: number } | null = null;
    let lowestPerformer: { name: string; marks: number } | null = null;

    const studentMetrics = students.map(student => {
      const r = results[student.studentId];
      const isAbsent = r?.attendanceStatus === "ABSENT";
      const hasMarks = r?.obtainedMarks !== null && r?.obtainedMarks !== undefined;
      const marks = r?.obtainedMarks || 0;
      const status = isAbsent ? "Absent" : (marks >= exam.pass_marks ? "Passed" : "Failed");
      const percentage = hasMarks ? (marks / exam.total_marks) * 100 : 0;
      const grade = hasMarks ? calculateGrade(percentage) : "-";

      if (isAbsent) absent++;
      else if (hasMarks) {
        graded++;
        totalMarks += marks;
        if (marks >= exam.pass_marks) passed++;
        else failed++;
        if (marks > highestScore) { highestScore = marks; topPerformer = { name: student.fullName, marks }; }
        if (marks < lowestScore) { lowestScore = marks; lowestPerformer = { name: student.fullName, marks }; }
      }

      return {
        ...student,
        record: r,
        marks,
        percentage,
        grade,
        status,
        hasMarks,
        isAbsent
      };
    });

    // Ranking Logic
    const sortedForRank = [...studentMetrics].filter(s => s.hasMarks && !s.isAbsent).sort((a, b) => b.marks - a.marks);
    const rankMap = new Map();
    let currentRank = 1;
    sortedForRank.forEach((s, idx) => {
      if (idx > 0 && sortedForRank[idx - 1].marks === s.marks) {
        rankMap.set(s.studentId, rankMap.get(sortedForRank[idx - 1].studentId));
      } else {
        rankMap.set(s.studentId, currentRank);
      }
      currentRank++;
    });

    studentMetrics.forEach(s => {
      (s as any).rank = rankMap.has(s.studentId) ? rankMap.get(s.studentId) : null;
    });

    // Chart Data prep
    let dist90 = 0, dist80 = 0, dist70 = 0, dist60 = 0, distBelow = 0;
    studentMetrics.forEach(s => {
      if (s.hasMarks && !s.isAbsent) {
        if (s.percentage >= 90) dist90++;
        else if (s.percentage >= 80) dist80++;
        else if (s.percentage >= 70) dist70++;
        else if (s.percentage >= 60) dist60++;
        else distBelow++;
      }
    });

    const distChartData = [
      { range: "৯০–১০০%", count: dist90 },
      { range: "৮০–৮৯%", count: dist80 },
      { range: "৭০–৭৯%", count: dist70 },
      { range: "৬০–৬৯%", count: dist60 },
      { range: "৬০% এর কম", count: distBelow },
    ];

    const scoreChartData = studentMetrics
      .filter(s => s.hasMarks && !s.isAbsent)
      .map(s => ({ name: s.fullName.split(' ')[0], marks: s.marks }));

    const donutData: StatusSlice[] = [
      { name: "পাস", value: passed, tone: "success" },
      { name: "ফেল", value: failed, tone: "danger" },
      { name: "অনুপস্থিত", value: absent, tone: "neutral" },
    ];

    return {
      totalEnrolled, graded, passed, failed, absent,
      avgMarks: graded > 0 ? (totalMarks / graded).toFixed(1) : "-",
      highestScore: highestScore >= 0 ? highestScore : "-",
      lowestScore: lowestScore <= exam.total_marks ? lowestScore : "-",
      topPerformer, lowestPerformer,
      passRate: graded > 0 ? ((passed / graded) * 100).toFixed(0) : "0",
      attendanceRate: totalEnrolled > 0 ? (((totalEnrolled - absent) / totalEnrolled) * 100).toFixed(0) : "0",
      studentMetrics,
      distChartData, scoreChartData, donutData
    };
  }, [results, students, exam.pass_marks, exam.total_marks]);

  const handleUpdateResult = (studentId: string, updates: Partial<Omit<ResultRecord, "studentId" | "enrollmentId">>) => {
    setResults((prev) => {
      const next = { ...prev[studentId], ...updates };
      if (next.attendanceStatus === "ABSENT") {
        next.obtainedMarks = null;
        next.mcqMarks = null;
        next.cqMarks = null;
      } else if (updates.mcqMarks !== undefined || updates.cqMarks !== undefined) {
        next.obtainedMarks = sumParts({ mcq: next.mcqMarks, cq: next.cqMarks });
      }
      const updated = { ...prev, [studentId]: next };
      const checked = [next.obtainedMarks, next.mcqMarks, next.cqMarks];
      if (checked.some((m) => m !== null && m !== undefined && m < 0)) setErrorMsg("নম্বর শূন্যের কম হতে পারে না।");
      else if (next.obtainedMarks !== null && next.obtainedMarks > exam.total_marks)
        setErrorMsg(`মোট নম্বর ${bnMark(Number(exam.total_marks))} এর বেশি হতে পারে না।`);
      else setErrorMsg(null);
      setIsDirty(true);
      return updated;
    });
    setDirtyIds((prev) => new Set(prev).add(studentId));
  };

  const changedResults = () => Object.values(results).filter((r) => dirtyIds.has(r.studentId));

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, studentId: string, field: "marks" | "mcq" | "cq" | "remarks", index: number, filteredList: any[]) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter") {
      e.preventDefault();
      const nextIndex = (e.key === "ArrowDown" || e.key === "Enter") ? index + 1 : index - 1;
      if (nextIndex >= 0 && nextIndex < filteredList.length) {
        const targetElement = document.getElementById(`${field}-${filteredList[nextIndex].studentId}`);
        if (targetElement) { (targetElement as HTMLInputElement).focus(); (targetElement as HTMLInputElement).select(); }
      }
    }
  };

  const handleSaveDraft = () => {
    startTransition(async () => {
      setErrorMsg(null);
      const res = await saveDraftResultsAction(examId, changedResults());
      if (!res.success) {
        toast.error(res.message || "নম্বর সেভ করা গেল না।");
        setErrorMsg(res.message || "নম্বর সেভ করা গেল না।");
      } else {
        toast.success("খসড়া নম্বর সেভ হয়েছে।");
        setSuccessMsg("খসড়া নম্বর সেভ হয়েছে। ছাত্ররা এখনো দেখতে পায় না।");
        setIsDirty(false);
        setDirtyIds(new Set());
        router.refresh();
        setTimeout(() => setSuccessMsg(null), 3000);
      }
    });
  };

  const handlePublish = () => {
    startTransition(async () => {
      setErrorMsg(null);
      // First save current draft before publishing to make sure latest changes are persisted
      if (isDirty) {
        const saveRes = await saveDraftResultsAction(examId, changedResults());
        if (!saveRes.success) {
          toast.error(saveRes.message || "প্রকাশের আগে নম্বর সেভ করা গেল না।");
          setErrorMsg(saveRes.message || "প্রকাশের আগে নম্বর সেভ করা গেল না।");
          return;
        }
        setIsDirty(false);
        setDirtyIds(new Set());
      }

      const res = await publishResultsAction(examId, publishNote || "Published from grading dashboard");
      if (!res.success) {
        toast.error(res.message || "ফলাফল প্রকাশ করা গেল না।");
        setErrorMsg(res.message || "ফলাফল প্রকাশ করা গেল না।");
      } else {
        toast.success("ফলাফল প্রকাশ হয়েছে।");
        setMode("VIEW");
        setShowPublishConfirm(false);
        setPublishNote("");
        setSuccessMsg("ফলাফল প্রকাশ হয়েছে। ছাত্ররা এখন নিজের পাতায় নম্বর দেখতে পায়।");
        setTimeout(() => setSuccessMsg(null), 3000);
        router.refresh();
      }
    });
  };

  const handleUnpublish = () => {
    startTransition(async () => {
      setErrorMsg(null);
      const res = await unpublishResultsAction(examId, "Admin requested unpublish from grading sheet");
      if (!res.success) {
        toast.error(res.message || "প্রকাশ তুলে নেওয়া গেল না।");
        setErrorMsg(res.message || "প্রকাশ তুলে নেওয়া গেল না।");
      } else {
        toast.success("প্রকাশ তুলে নেওয়া হয়েছে।");
        setMode("EDIT");
        setShowUnpublishConfirm(false);
        setSuccessMsg("প্রকাশ তুলে নেওয়া হয়েছে। এখন নম্বর বদলানো যাবে।");
        setTimeout(() => setSuccessMsg(null), 3000);
        router.refresh();
      }
    });
  };

  const exportCSV = () => {
    const headers = [
      "SL", "Rank", "Student Name", "Student ID", "Attendance",
      ...(splitMode ? ["MCQ Marks", "CQ Marks"] : []),
      "Obtained Marks", "Total Marks", "Percentage", "Grade", "Status",
    ];
    
    const escapeCSV = (val: any) => {
      if (val === null || val === undefined) return "";
      let str = String(val);
      if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
      if (str.includes(",") || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        str = '"' + str.replace(/"/g, '""') + '"';
      }
      return str;
    };

    const rows = analytics.studentMetrics.map((s, i) => [
      i + 1,
      (s as any).rank || "-",
      s.fullName,
      s.studentCode,
      s.isAbsent ? "Absent" : "Present",
      ...(splitMode ? [s.record?.mcqMarks ?? "-", s.record?.cqMarks ?? "-"] : []),
      s.hasMarks ? s.marks : (s.isAbsent ? "Absent" : "-"),
      exam.total_marks,
      s.hasMarks ? `${s.percentage.toFixed(1)}%` : "-",
      s.grade,
      s.status
    ]);
    
    const BOM = "\uFEFF";
    const csvContent = BOM + [
      headers.map(escapeCSV).join(","), 
      ...rows.map(r => r.map(escapeCSV).join(","))
    ].join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${exam.name.replace(/\s+/g, '_')}_Results.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  let filteredStudents = analytics.studentMetrics.filter(s => {
    const matchesSearch = s.fullName.toLowerCase().includes(searchTerm.toLowerCase()) || s.studentCode.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matchesSearch) return false;
    if (filterType === "PASSED") return s.status === "Passed";
    if (filterType === "FAILED") return s.status === "Failed";
    if (filterType === "ABSENT") return s.isAbsent;
    if (filterType === "TOP") return (s as any).rank && (s as any).rank <= 10;
    return true;
  });

  // Sort: Rank ASC, then unranked (has marks but rank undefined?), then absent
  filteredStudents.sort((a, b) => {
    if (a.isAbsent && !b.isAbsent) return 1;
    if (!a.isAbsent && b.isAbsent) return -1;
    const rankA = (a as any).rank || 9999;
    const rankB = (b as any).rank || 9999;
    return rankA - rankB;
  });

  const published = exam.status === "RESULT_PUBLISHED";
  const total = Number(exam.total_marks);
  const FILTERS: { id: typeof filterType; label: string }[] = [
    { id: "ALL", label: "সবাই" },
    { id: "PASSED", label: "পাস" },
    { id: "FAILED", label: "ফেল" },
    { id: "ABSENT", label: "অনুপস্থিত" },
    { id: "TOP", label: "সেরা ১০" },
  ];
  const markCell = "h-11 w-20 rounded-lg border border-line-strong bg-card px-2 text-base font-medium text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-soft disabled:bg-sunken disabled:text-muted";
  const colSpan = (splitMode ? 6 : 4) + (mode === "VIEW" ? 2 : 0);

  return (
    <div className="font-bengali space-y-6">
      {/* Who sees it, which view, and the actions on the whole sheet */}
      <Card className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-text">{exam.name}</h2>
              {published ? (
                <Pill tone="success">
                  <Check className="h-4 w-4" aria-hidden /> প্রকাশিত
                </Pill>
              ) : (
                <Pill tone="warning">খসড়া</Pill>
              )}
            </div>
            <p className="mt-1 text-[15px] text-muted">
              {published ? "ছাত্ররা নিজের পাতায় নম্বর দেখতে পায়।" : "ছাত্ররা এখনো দেখতে পায় না।"}
            </p>
          </div>
          <div className="w-full sm:w-72">
            <Segmented
              label="কী দেখবেন"
              value={mode}
              onChange={setMode}
              options={[
                { value: "VIEW", label: "সারসংক্ষেপ" },
                { value: "EDIT", label: "নম্বর লেখা" },
              ]}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <a href={`/api/teacher/exams/${examId}/result-pdf`} download className={btnCls("secondary")}>
            <Download className="h-4 w-4" aria-hidden /> PDF নামান
          </a>
          <Btn icon={FileText} onClick={exportCSV}>
            CSV নামান
          </Btn>
          {published ? (
            <Btn icon={Undo2} onClick={() => setShowUnpublishConfirm(true)}>
              প্রকাশ তুলে নিন
            </Btn>
          ) : (
            mode === "VIEW" && (
              <Btn variant="primary" icon={Send} onClick={() => setShowPublishConfirm(true)}>
                ছাত্রদের কাছে প্রকাশ করুন
              </Btn>
            )
          )}
        </div>
      </Card>

      <ConfirmDialog
        open={showUnpublishConfirm}
        title="ফলাফলের প্রকাশ তুলে নেবেন?"
        confirm="প্রকাশ তুলে নিন"
        danger
        busy={isPending}
        onCancel={() => setShowUnpublishConfirm(false)}
        onConfirm={handleUnpublish}
      >
        ছাত্ররা আর নম্বর দেখতে পাবে না। লেখা নম্বর সব থেকে যাবে, ঠিক করে আবার প্রকাশ করা যাবে।
      </ConfirmDialog>

      <ConfirmDialog
        open={showPublishConfirm}
        title="ছাত্রদের কাছে ফলাফল প্রকাশ করবেন?"
        confirm="প্রকাশ করুন"
        busy={isPending}
        onCancel={() => setShowPublishConfirm(false)}
        onConfirm={handlePublish}
      >
        <p>
          <span className="font-semibold text-text">{exam.name}</span> এর সব ছাত্র সাথে সাথে নিজের পাতায় নম্বর, মেধাক্রম আর মন্তব্য দেখতে পাবে।
          {isDirty && " সেভ না করা নম্বর আগে সেভ হবে।"}
        </p>
        <label htmlFor="publish-note" className="mt-4 block text-sm font-semibold text-muted">
          ছাত্রদের জন্য একটা কথা (না দিলেও চলে)
        </label>
        <input
          id="publish-note"
          type="text"
          value={publishNote}
          onChange={(e) => setPublishNote(e.target.value)}
          placeholder="যেমন: সবাইকে অভিনন্দন!"
          className={cx(inputCls, "mt-1.5")}
        />
      </ConfirmDialog>

      {errorMsg && (
        <Notice tone="danger" icon={AlertTriangle}>
          {errorMsg}
        </Notice>
      )}
      {successMsg && (
        <Notice tone="success" icon={CircleCheck}>
          {successMsg}
        </Notice>
      )}

      {duplicateStudentCount > 0 && (
        <Notice
          tone="warning"
          icon={AlertTriangle}
          action={
            <Link href={`/teacher/exams/${examId}/omr`} className="font-semibold underline underline-offset-2">
              স্ক্যান দেখুন
            </Link>
          }
        >
          {bnNum(duplicateStudentCount)} জন ছাত্রের খাতা একবারের বেশি স্ক্যান হয়েছে, নতুনটা ধরা হয়েছে। একই রোলের অন্য কারো খাতা কি না দেখে নিন।
        </Notice>
      )}

      {scanIssueCount > 0 && (
        <Notice
          tone="warning"
          icon={AlertTriangle}
          action={
            <Link href={`/teacher/exams/${examId}/omr`} className="font-semibold underline underline-offset-2">
              OMR পাতায় ঠিক করুন
            </Link>
          }
        >
          {bnNum(scanIssueCount)}টা OMR স্ক্যান এখনো কারো নম্বরে বসেনি (রোল মেলেনি, বা আটকে আছে)।
        </Notice>
      )}

      {mode === "VIEW" && (
        <div className="qs-rise space-y-6">
          <Card className="p-5 sm:p-6">
            <SectionTitle title="পরীক্ষার তথ্য" />
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-3 lg:grid-cols-6">
              {[
                { k: "ব্যাচ", v: exam.batches?.name ?? "–" },
                { k: "ধরন", v: EXAM_TYPE_BN[exam.exam_type] ?? exam.exam_type?.replace("_", " ") },
                { k: "মোট নম্বর", v: bnMark(total) },
                { k: "পাস নম্বর", v: bnMark(Number(exam.pass_marks)) },
                { k: "তারিখ", v: bnDate(exam.exam_date) },
                {
                  k: "শুরু ও সময়",
                  v: `${exam.start_time ? bnNum(exam.start_time.slice(0, 5)) : "–"} · ${exam.duration ? `${bnNum(exam.duration)} মিনিট` : "–"}`,
                },
              ].map((f) => (
                <div key={f.k} className="min-w-0">
                  <dt className="text-sm text-muted">{f.k}</dt>
                  <dd className="mt-0.5 text-base font-semibold text-text">{f.v}</dd>
                </div>
              ))}
            </dl>
            {exam.description && (
              <div className="mt-4 border-t border-line pt-4">
                <p className="text-sm text-muted">সিলেবাস / নোট</p>
                <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-text">{exam.description}</p>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Stat label="নম্বর দেওয়া" value={`${bnNum(analytics.graded)}/${bnNum(analytics.totalEnrolled)}`} />
            <Stat label="গড় নম্বর" value={bnNum(String(analytics.avgMarks))} sub={`মোট ${bnMark(total)}`} />
            <Stat label="সর্বোচ্চ" value={bnNum(String(analytics.highestScore))} />
            <Stat label="সর্বনিম্ন" value={bnNum(String(analytics.lowestScore))} />
            <Stat label="পাসের হার" value={`${bnNum(analytics.passRate)}%`} sub="যাদের নম্বর আছে" />
            <Stat label="উপস্থিতি" value={`${bnNum(analytics.attendanceRate)}%`} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="space-y-4 p-5 sm:p-6 lg:col-span-2">
              <SectionTitle title="নম্বরের ভাগ" hint="কতজন ছাত্র কোন শতকরা ঘরে পড়েছে।" />
              <MarksDistributionChart data={analytics.distChartData} />
            </Card>
            <Card className="space-y-4 p-5 sm:p-6">
              <SectionTitle title="পাস, ফেল, অনুপস্থিত" />
              <StatusDonutChart data={analytics.donutData} />
            </Card>
          </div>

          <Card className="p-5 sm:p-6">
            <SectionTitle title="এক নজরে" />
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <div className="rounded-xl bg-success-soft px-4 py-3 text-success-ink">
                <p className="text-sm font-semibold">সবচেয়ে বেশি নম্বর</p>
                <p className="mt-1 text-base font-bold">
                  {analytics.topPerformer
                    ? `${(analytics.topPerformer as any).name}, ${bnMark((analytics.topPerformer as any).marks)}/${bnMark(total)}`
                    : "এখনো কেউ নেই"}
                </p>
              </div>
              <div className="rounded-xl bg-danger-soft px-4 py-3 text-danger-ink">
                <p className="text-sm font-semibold">সবচেয়ে কম নম্বর</p>
                <p className="mt-1 text-base font-bold">
                  {analytics.lowestPerformer
                    ? `${(analytics.lowestPerformer as any).name}, ${bnMark((analytics.lowestPerformer as any).marks)}/${bnMark(total)}`
                    : "এখনো কেউ নেই"}
                </p>
              </div>
              <div className="rounded-xl bg-warning-soft px-4 py-3 text-warning-ink">
                <p className="text-sm font-semibold">খেয়াল রাখুন</p>
                <p className="mt-1 text-base font-bold">অনুপস্থিত {bnNum(analytics.absent)} জন</p>
                {analytics.failed > 0 && <p className="mt-0.5 text-[15px]">ফেল {bnNum(analytics.failed)} জন</p>}
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* The marks sheet */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              placeholder="নাম বা আইডি দিয়ে খুঁজুন"
              aria-label="ছাত্র খুঁজুন"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={cx(inputCls, "pl-10")}
            />
          </div>
          <div role="group" aria-label="কাদের দেখাবেন" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:pb-0">
            {FILTERS.map((f) => (
              <Chip key={f.id} on={filterType === f.id} onClick={() => setFilterType(f.id)} className="shrink-0">
                {f.label}
              </Chip>
            ))}
          </div>
        </div>

        {splitMode && mode === "EDIT" && !published && (
          <p className="border-b border-line bg-sunken px-4 py-2.5 text-sm text-muted sm:px-5">
            OMR শিট স্ক্যান হলে MCQ নম্বর নিজে বসে (পাশে OMR লেখা)। CQ নম্বর এখানে লিখুন, মোট হয় MCQ + CQ।
          </p>
        )}

        {students.length === 0 ? (
          <div className="p-4 sm:p-5">
            <EmptyState icon={Users} title="এই ব্যাচে কোনো ছাত্র নেই">
              ব্যাচে ছাত্র ভর্তি করলে এখানে তাদের নম্বর লেখা যাবে।
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-[15px]">
              <thead className="sticky top-0 z-10 border-b border-line bg-sunken text-sm text-muted">
                <tr>
                  <th scope="col" className="w-16 px-4 py-3 font-semibold">মেধা</th>
                  <th scope="col" className="px-4 py-3 font-semibold">ছাত্র</th>
                  <th scope="col" className="px-4 py-3 font-semibold">উপস্থিতি</th>
                  {splitMode && (
                    <th scope="col" className="w-32 px-4 py-3 font-semibold">
                      MCQ{partFullMarks ? <span className="font-normal"> / {bnMark(partFullMarks.mcq)}</span> : null}
                    </th>
                  )}
                  {splitMode && (
                    <th scope="col" className="w-32 px-4 py-3 font-semibold">
                      CQ{partFullMarks ? <span className="font-normal"> / {bnMark(partFullMarks.cq)}</span> : null}
                    </th>
                  )}
                  <th scope="col" className="w-32 px-4 py-3 font-semibold">{splitMode ? "মোট" : "প্রাপ্ত নম্বর"}</th>
                  {mode === "VIEW" && <th scope="col" className="px-4 py-3 font-semibold">শতকরা</th>}
                  {mode === "VIEW" && <th scope="col" className="px-4 py-3 font-semibold">গ্রেড</th>}
                  <th scope="col" className="px-4 py-3 font-semibold">মন্তব্য</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={colSpan} className="px-4 py-10 text-center text-muted">
                      এই খোঁজে কোনো ছাত্র নেই।
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((student, idx) => {
                    const isAbsent = student.isAbsent;
                    const rank = (student as any).rank as number | null;
                    const failed = (student as any).status === "Failed" && student.hasMarks;
                    return (
                      <tr key={student.studentId} className={cx("transition-colors duration-150 hover:bg-sunken", failed && "bg-danger-soft/40")}>
                        <td className="px-4 py-3">
                          {rank ? (
                            <span className={cx("font-bold", rank <= 3 ? "text-primary" : "text-muted")}>{bnNum(rank)}</span>
                          ) : (
                            <span className="text-muted">–</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-text">{student.fullName}</p>
                          <p className="text-sm text-muted">{student.studentCode}</p>
                        </td>
                        <td className="px-4 py-3">
                          {mode === "EDIT" ? (
                            <select
                              value={student.record?.attendanceStatus || "PRESENT"}
                              aria-label={`${student.fullName} এর উপস্থিতি`}
                              onChange={(e) =>
                                handleUpdateResult(student.studentId, {
                                  attendanceStatus: e.target.value as "PRESENT" | "ABSENT",
                                  obtainedMarks: e.target.value === "ABSENT" ? null : student.record?.obtainedMarks,
                                })
                              }
                              className={cx(
                                "h-11 rounded-lg border border-line-strong px-2 text-[15px] font-medium focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-soft",
                                student.record?.attendanceStatus === "ABSENT" ? "bg-danger-soft text-danger-ink" : "bg-card text-text"
                              )}
                            >
                              <option value="PRESENT">উপস্থিত</option>
                              <option value="ABSENT">অনুপস্থিত</option>
                            </select>
                          ) : isAbsent ? (
                            <Pill tone="neutral">অনুপস্থিত</Pill>
                          ) : (
                            <Pill tone="success">উপস্থিত</Pill>
                          )}
                        </td>
                        {splitMode && (
                          <td className="px-4 py-3">
                            {mode === "EDIT" ? (
                              <div className="flex items-center gap-2">
                                <input
                                  id={`mcq-${student.studentId}`}
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  step="0.01"
                                  max={partFullMarks?.mcq ?? exam.total_marks}
                                  value={student.record?.mcqMarks ?? ""}
                                  onChange={(e) => handleUpdateResult(student.studentId, { mcqMarks: e.target.value ? Number(e.target.value) : null })}
                                  onKeyDown={(e) => handleKeyDown(e, student.studentId, "mcq", idx, filteredStudents)}
                                  disabled={isAbsent}
                                  placeholder="–"
                                  aria-label={`${student.fullName} এর MCQ নম্বর`}
                                  className={markCell}
                                />
                                {omrStudents.has(student.studentId) && (
                                  <span title="OMR স্ক্যান থেকে">
                                    <Pill tone="info">OMR</Pill>
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 font-medium text-text">
                                {isAbsent || student.record?.mcqMarks === null || student.record?.mcqMarks === undefined ? "–" : bnMark(student.record.mcqMarks)}
                                {!isAbsent && omrStudents.has(student.studentId) && (
                                  <span title="OMR স্ক্যান থেকে">
                                    <Pill tone="info">OMR</Pill>
                                  </span>
                                )}
                              </span>
                            )}
                          </td>
                        )}
                        {splitMode && (
                          <td className="px-4 py-3">
                            {mode === "EDIT" ? (
                              <div className="flex items-center gap-2">
                                <input
                                  id={`cq-${student.studentId}`}
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  step="0.01"
                                  max={partFullMarks?.cq ?? exam.total_marks}
                                  value={student.record?.cqMarks ?? ""}
                                  onChange={(e) => handleUpdateResult(student.studentId, { cqMarks: e.target.value ? Number(e.target.value) : null })}
                                  onKeyDown={(e) => handleKeyDown(e, student.studentId, "cq", idx, filteredStudents)}
                                  disabled={isAbsent}
                                  placeholder="–"
                                  aria-label={`${student.fullName} এর CQ নম্বর`}
                                  className={markCell}
                                />
                                {cqStripStudents.has(student.studentId) && (
                                  <span title="স্ক্যান করা CQ স্ট্রিপ থেকে">
                                    <Pill tone="primary">স্ট্রিপ</Pill>
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 font-medium text-text">
                                {isAbsent || student.record?.cqMarks === null || student.record?.cqMarks === undefined ? "–" : bnMark(student.record.cqMarks)}
                                {!isAbsent && cqStripStudents.has(student.studentId) && (
                                  <span title="স্ক্যান করা CQ স্ট্রিপ থেকে">
                                    <Pill tone="primary">স্ট্রিপ</Pill>
                                  </span>
                                )}
                              </span>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          {mode === "EDIT" && splitMode && !!student.record && (student.record.mcqMarks !== null || student.record.cqMarks !== null) ? (
                            <span className="font-semibold text-text">
                              {isAbsent ? "–" : `${bnMark(student.record?.obtainedMarks ?? 0)} / ${bnMark(total)}`}
                            </span>
                          ) : mode === "EDIT" ? (
                            <div className="flex items-center gap-2">
                              <input
                                id={`marks-${student.studentId}`}
                                type="number"
                                inputMode="decimal"
                                min="0"
                                max={exam.total_marks}
                                value={student.record?.obtainedMarks ?? ""}
                                onChange={(e) => handleUpdateResult(student.studentId, { obtainedMarks: e.target.value ? Number(e.target.value) : null })}
                                onKeyDown={(e) => handleKeyDown(e, student.studentId, "marks", idx, filteredStudents)}
                                disabled={student.record?.attendanceStatus === "ABSENT"}
                                placeholder="–"
                                aria-label={`${student.fullName} এর নম্বর`}
                                className={markCell}
                              />
                              <span className="text-sm text-muted">/ {bnMark(total)}</span>
                            </div>
                          ) : (
                            <span className={cx("font-semibold", failed ? "text-danger" : "text-text")}>
                              {isAbsent ? "–" : `${bnMark(student.marks)} / ${bnMark(total)}`}
                            </span>
                          )}
                        </td>
                        {mode === "VIEW" && (
                          <td className="px-4 py-3 text-muted">{isAbsent || !student.hasMarks ? "–" : `${bnNum((student as any).percentage.toFixed(1))}%`}</td>
                        )}
                        {mode === "VIEW" && (
                          <td className="px-4 py-3">
                            <span className={cx("font-bold", (student as any).grade === "F" ? "text-danger" : "text-success")}>
                              {isAbsent ? "–" : (student as any).grade}
                            </span>
                          </td>
                        )}
                        <td className="px-4 py-3">
                          {mode === "EDIT" ? (
                            <input
                              id={`remarks-${student.studentId}`}
                              type="text"
                              value={student.record?.remarks || ""}
                              onChange={(e) => handleUpdateResult(student.studentId, { remarks: e.target.value })}
                              onKeyDown={(e) => handleKeyDown(e, student.studentId, "remarks", idx, filteredStudents)}
                              placeholder="ঐচ্ছিক"
                              aria-label={`${student.fullName} এর মন্তব্য`}
                              className="h-11 w-full rounded-lg border border-line-strong bg-card px-3 text-[15px] text-text placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-soft sm:w-48"
                            />
                          ) : (
                            <span className="text-sm text-muted">{student.record?.remarks || "–"}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {mode === "EDIT" && !published && (
          <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-card px-4 py-3 shadow-sheet sm:px-5">
            {isDirty ? (
              <Pill tone="warning">
                <AlertTriangle className="h-4 w-4" aria-hidden /> সেভ না করা নম্বর আছে
              </Pill>
            ) : (
              <Pill tone="success">
                <Check className="h-4 w-4" aria-hidden /> সব নম্বর সেভ করা
              </Pill>
            )}
            <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
              <Btn icon={Check} busy={isPending && !showPublishConfirm} disabled={isPending || !isDirty} onClick={handleSaveDraft}>
                খসড়া সেভ করুন
              </Btn>
              <Btn variant="primary" icon={Send} disabled={isPending} onClick={() => setShowPublishConfirm(true)}>
                ছাত্রদের কাছে প্রকাশ করুন
              </Btn>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
