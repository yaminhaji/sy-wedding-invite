"use client";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="gold-btn gold-btn-solid px-8">
      Print / Save as PDF
    </button>
  );
}
