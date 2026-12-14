import type { GuideRule, PageGuide } from "./types";

/* Student pages speak to the student as "তুমি", the way those pages already do. */

export const studentGuides = {
  results: {
    id: "s-results",
    title: "আমার ফলাফল",
    summary: "প্রকাশিত সব পরীক্ষার নম্বর, MCQ আর CQ আলাদা, আর কোন অধ্যায়ে কেমন করছ।",
    steps: [
      "শিক্ষক ফল প্রকাশ করলে তবেই এখানে পরীক্ষা আসে।",
      "ব্যাচ, পরীক্ষার ধরন বা তারিখ বেছে তালিকা ছোট করতে পারো।",
      "**পরীক্ষাগুলো** তালিকায় একটায় চাপলে সেই পরীক্ষার প্রশ্ন ধরে উত্তর দেখবে।",
    ],
    autoOpen: false,
  },
  exam: {
    id: "s-exam",
    title: "এক পরীক্ষার ফল",
    summary: "এই পরীক্ষায় তোমার নম্বর, মেধাক্রম, আর কোন প্রশ্নে কী দাগিয়েছিলে।",
    steps: [
      "উপরে তোমার নম্বর, গ্রেড, মেধাক্রম আর ব্যাচের গড় থাকে।",
      "**অধ্যায় ধরে** অংশে যে অধ্যায়ে সবচেয়ে কম ঠিক, সেটা সবার উপরে। ৫০% এর নিচে মানে ওই অধ্যায় আবার পড়া দরকার।",
      "**প্রশ্ন ধরে উত্তর** অংশে দেখো তুমি কোনটা দাগিয়েছ আর সঠিক উত্তর কোনটা।",
    ],
    after: { label: "আমার ফলাফল", href: "/student/results" },
    autoOpen: false,
  },
  practice: {
    id: "s-practice",
    title: "প্র্যাকটিস",
    summary: "স্যাররা তোমার ব্যাচে যে প্রশ্নের PDF দিয়েছেন, পড়ে নিজে যাচাই করার জন্য।",
    steps: [
      "নতুন PDF এলে একটা নোটিফিকেশন পাবে, আর এই পাতায় সবার উপরে দেখাবে।",
      "**পড়ো** চাপলে ফোনেই খুলবে। **PDF নামাও** চাপলে ফোনে রেখে দিতে পারবে।",
      "আগে নিজে উত্তর ভাবো, তারপর শেষের উত্তরমালা (বা প্রশ্নের নিচের উত্তর) দেখে মিলাও।",
    ],
    autoOpen: false,
  },
} satisfies Record<string, PageGuide>;

export const studentRules: GuideRule[] = [
  { role: "STUDENT", path: "/student/results", guide: studentGuides.results },
  { role: "STUDENT", path: "/student/practice", guide: studentGuides.practice },
  { role: "STUDENT", path: "/student/batches/*/exams/*", guide: studentGuides.exam },
];
