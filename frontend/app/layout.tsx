import type { Metadata, Viewport } from "next";
import { Anton, Archivo, IBM_Plex_Mono } from "next/font/google";
import { Shell } from "@/components/Shell";
import { TelemetryProvider } from "@/lib/telemetry-context";
import "./globals.css";

const anton = Anton({ variable: "--font-anton", subsets: ["latin"], weight: "400" });
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
const plex = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: { default: "AuditMesh · Exploit Arena", template: "%s · AuditMesh" },
  description: "Live war room for the AuditMesh Bittensor subnet: Red Team exploits vs Blue Team patches, scored in a Foundry sandbox.",
};

export const viewport: Viewport = { themeColor: "#0a0a0a", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anton.variable} ${archivo.variable} ${plex.variable}`}>
      <body>
        <TelemetryProvider>
          <Shell>{children}</Shell>
        </TelemetryProvider>
      </body>
    </html>
  );
}
