import type { Metadata } from "next";
import { ExamScreen } from "@/components/exam/ExamScreen";

export const metadata: Metadata = { title: "Demo test" };

/** Public practice run of the real test screen. Nothing is sent to the server. */
export default function DemoPage() {
  return (
    <div className="nta">
      <ExamScreen mode="demo" organizer={process.env.COACH_NAME || "Academic Coordinator"} />
    </div>
  );
}
