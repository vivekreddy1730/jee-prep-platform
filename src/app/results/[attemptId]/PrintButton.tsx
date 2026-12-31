"use client";
import { Button } from "@/components/ui";

/** Opens the browser's print dialog: choose "Save as PDF" to download the report (A4, same layout). */
export function PrintButton() {
  return (
    <Button onClick={() => window.print()} title="In the print window choose “Save as PDF”">
      Download PDF
    </Button>
  );
}
