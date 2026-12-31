import type { Metadata } from "next";
import { ExamScreen } from "@/components/exam/ExamScreen";
import { requirePage } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "Test in progress" };
export const dynamic = "force-dynamic";

export default async function ExamPage({ params }: { params: Promise<{ attemptId: string }> }) {
  await requirePage("student");
  const { attemptId } = await params;
  return (
    <div className="nta">
      <ExamScreen mode="live" attemptId={attemptId} organizer={process.env.COACH_NAME || "Academic Coordinator"} />
    </div>
  );
}
