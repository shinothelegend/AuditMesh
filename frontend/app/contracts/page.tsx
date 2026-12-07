import type { Metadata } from "next";
import Contracts from "@/components/Contracts";

export const metadata: Metadata = { title: "Contracts" };

export default function Page() {
  return <Contracts />;
}
