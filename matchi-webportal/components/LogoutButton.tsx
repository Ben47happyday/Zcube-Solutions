"use client";

import { useRouter } from "next/navigation";
import { withBasePath } from "@/lib/basePath";

export default function LogoutButton({
  logoutUrl = "/api/admin/logout",
  redirectUrl = "/adminportal/login",
}: {
  logoutUrl?: string;
  redirectUrl?: string;
}) {
  const router = useRouter();

  async function handleLogout() {
    await fetch(withBasePath(logoutUrl), { method: "POST" });
    router.push(redirectUrl);
    router.refresh();
  }

  return (
    <button onClick={handleLogout} className="text-sm text-neutral-500 underline">
      Log out
    </button>
  );
}
