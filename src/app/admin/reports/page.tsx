import { redirect } from "next/navigation";

/** Legacy Reports merged into marketplace Analytics. */
export default function AdminReportsRedirect() {
  redirect("/admin/analytics");
}
