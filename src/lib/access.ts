import "server-only";
/** Who may see a given student's data: the student, staff, or a linked parent. */
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { AuthContext } from "@/lib/auth/guard";

export async function canViewStudent(ctx: AuthContext, studentId: string): Promise<boolean> {
  const role = ctx.profile.role;
  if (role === "admin" || role === "faculty") return true;
  if (role === "student") return ctx.userId === studentId;
  if (role === "parent") {
    const { data } = await supabaseAdmin().from("parent_links").select("student_id").eq("parent_id", ctx.userId).eq("student_id", studentId).maybeSingle();
    return !!data;
  }
  return false;
}

/** Students linked to a parent account. */
export async function linkedStudents(parentId: string): Promise<{ id: string; name: string; rollNo: string | null }[]> {
  const { data } = await supabaseAdmin().from("parent_links").select("student_id, profiles!parent_links_student_id_fkey(full_name, roll_no)").eq("parent_id", parentId);
  return ((data ?? []) as unknown as { student_id: string; profiles: { full_name: string; roll_no: string | null } | null }[]).map((r) => ({
    id: r.student_id,
    name: r.profiles?.full_name ?? "",
    rollNo: r.profiles?.roll_no ?? null,
  }));
}

/** Batch ids the user belongs to. */
export async function batchIdsOf(userId: string): Promise<string[]> {
  const { data } = await supabaseAdmin().from("batch_members").select("batch_id").eq("user_id", userId);
  return (data ?? []).map((m) => m.batch_id);
}

/**
 * The student a request is about: students always get themselves; staff and parents pass ?studentId
 * (parents only for linked children). Throws 404 when not allowed.
 */
export async function resolveStudent(ctx: AuthContext, studentId: string | null): Promise<string> {
  if (ctx.profile.role === "student") return ctx.userId;
  if (!studentId) {
    if (ctx.profile.role === "parent") {
      const kids = await linkedStudents(ctx.userId);
      if (kids.length) return kids[0].id;
    }
    throw new (await import("@/lib/api")).ApiError(400, "STUDENT_REQUIRED", "Choose a student.");
  }
  if (!(await canViewStudent(ctx, studentId))) throw new (await import("@/lib/api")).ApiError(404, "NOT_FOUND", "Student not found.");
  return studentId;
}
