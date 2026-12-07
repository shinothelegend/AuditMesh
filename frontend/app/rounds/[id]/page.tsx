import { Suspense } from "react";
import RoundDetail from "@/components/RoundDetail";
import { SkeletonRows } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<SkeletonRows n={6} />}>
      <RoundDetail />
    </Suspense>
  );
}
