"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { withBasePath } from "@/lib/basePath";

export default function PageViewTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith("/adminportal")) return;
    const productMatch = pathname.match(/\/product\/([^/]+)/);
    fetch(withBasePath("/api/track"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname, sku: productMatch?.[1] }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return null;
}
