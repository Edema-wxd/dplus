import { auth } from "@/lib/auth";
import { staffIdForEmail } from "./posts";

/**
 * The signed-in staff member's id, or null. Checked against admin_users on
 * every call, never trusted from the session alone, so removing someone's
 * account takes effect at once.
 */
export async function currentStaffId(): Promise<string | null> {
  const session = await auth();
  return staffIdForEmail(session?.user?.email);
}
