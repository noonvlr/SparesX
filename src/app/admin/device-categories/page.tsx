import { redirect } from "next/navigation";

/** Brands/models editing lives under Devices. */
export default function AdminDeviceCategoriesRedirect() {
  redirect("/admin/device-management");
}
