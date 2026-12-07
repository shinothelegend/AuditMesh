import type { Metadata } from "next";
import MetagraphView from "@/components/MetagraphView";

export const metadata: Metadata = { title: "Metagraph" };

export default function Page() {
  return <MetagraphView />;
}
