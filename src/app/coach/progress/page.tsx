import { redirect } from "next/navigation";

/** The coach sees the same Progress screen as the student. */
export default function CoachProgress() {
  redirect("/progress");
}
