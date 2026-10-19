"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { generateInvoicePDF, generateShiftReportPDF, type InvoiceData, type ShiftReportData } from "@/lib/exports/pdf-generator";

interface ExportInvoiceButtonProps {
  invoiceData: InvoiceData;
  className?: string;
}

export function ExportInvoiceButton({ invoiceData, className = "" }: ExportInvoiceButtonProps) {
  const [exporting, setExporting] = useState(false);

  const handleExport = () => {
    setExporting(true);
    generateInvoicePDF(invoiceData);
    setTimeout(() => setExporting(false), 500);
  };

  return (
    <motion.button
      onClick={handleExport}
      disabled={exporting}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white text-sm font-medium transition disabled:opacity-50 ${className}`}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
    >
      <DocumentIcon className="w-4 h-4" />
      {exporting ? 'Generating...' : 'Export PDF'}
    </motion.button>
  );
}

interface ExportShiftReportButtonProps {
  reportData: ShiftReportData;
  className?: string;
}

export function ExportShiftReportButton({ reportData, className = "" }: ExportShiftReportButtonProps) {
  const [exporting, setExporting] = useState(false);

  const handleExport = () => {
    setExporting(true);
    generateShiftReportPDF(reportData);
    setTimeout(() => setExporting(false), 500);
  };

  return (
    <motion.button
      onClick={handleExport}
      disabled={exporting}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white text-sm font-medium transition disabled:opacity-50 ${className}`}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
    >
      <DocumentIcon className="w-4 h-4" />
      {exporting ? 'Generating...' : 'Export Report'}
    </motion.button>
  );
}

function DocumentIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  );
}
