import type { Metadata } from "next";
import RoundsList from "@/components/RoundsList";

export const metadata: Metadata = { title: "Rounds" };

export default function Page() {
  return <RoundsList />;
}
