"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAccessControl } from "@/lib/access-control";

export default function ToolsIndexPage() {
  const router = useRouter();
  const access = useAccessControl();

  useEffect(() => {
    if (!access.hydrated) return;
    if (access.canAccessAiTracker) {
      router.replace("/tools/ai-usage");
    } else {
      router.replace("/dashboard");
    }
  }, [access.hydrated, access.canAccessAiTracker, router]);

  return null;
}
