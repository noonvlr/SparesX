import { redirect } from "next/navigation";

/** “All tools” directory removed — real config lives in Site settings. */
export default function AdminSettingsRedirect() {
  redirect("/admin/site-settings");
}
