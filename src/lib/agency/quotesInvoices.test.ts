import { describe, expect, it } from "vitest";
import {
  invoicedShiftIds,
  invoicedQuoteIds,
  billableQuotesForInvoice,
  nextInvoiceNumber,
  nextQuoteNumber,
  type Invoice,
  type Quote,
} from "./quotesInvoices";

function quote(quoteNumber: string): Quote {
  return {
    id: crypto.randomUUID(),
    quoteNumber,
    clientName: "",
    clientEmail: "",
    clientReference: "",
    clientAddress: "",
    eventName: "",
    eventDate: "",
    eventLocation: "",
    lineItems: [],
    notes: "",
    validUntil: "",
    status: "draft",
    createdAt: "2026-01-01",
  };
}

function invoice(invoiceNumber: string, shiftIds: string[] = []): Invoice {
  return {
    id: crypto.randomUUID(),
    invoiceNumber,
    quoteId: null,
    clientName: "",
    clientEmail: "",
    clientAddress: "",
    clientReference: "",
    lineItems: shiftIds.map((shiftId, index) => ({
      id: String(index),
      description: "",
      date: "",
      staffName: "",
      hours: 1,
      rate: 1,
      shiftId,
    })),
    subtotal: 0,
    vatRate: 20,
    vat: 0,
    total: 0,
    status: "draft",
    source: "manual",
    issueDate: "",
    dueDate: "",
  };
}

describe("quote numbering", () => {
  it("starts at Q-001", () => {
    expect(nextQuoteNumber([])).toBe("Q-001");
  });

  it("continues from the highest number, not the count", () => {
    // A deleted draft must not cause a number to be reused.
    expect(nextQuoteNumber([quote("Q-001"), quote("Q-007")])).toBe("Q-008");
  });

  it("ignores numbers it does not recognise", () => {
    expect(nextQuoteNumber([quote("legacy-quote"), quote("Q-002")])).toBe("Q-003");
  });
});

describe("invoice numbering", () => {
  const year = new Date().getFullYear();

  it("starts at 001 for the current year", () => {
    expect(nextInvoiceNumber([])).toBe(`INV-${year}-001`);
  });

  it("continues from the highest number in the current year", () => {
    expect(
      nextInvoiceNumber([invoice(`INV-${year}-001`), invoice(`INV-${year}-004`)]),
    ).toBe(`INV-${year}-005`);
  });

  it("does not let a previous year's numbering bleed into this year", () => {
    expect(nextInvoiceNumber([invoice(`INV-${year - 1}-042`)])).toBe(`INV-${year}-001`);
  });
});

describe("invoicedShiftIds", () => {
  it("collects every shift already billed", () => {
    const ids = invoicedShiftIds([invoice("A", ["s1", "s2"]), invoice("B", ["s3"])]);
    expect([...ids].sort()).toEqual(["s1", "s2", "s3"]);
  });

  it("ignores lines with no shift, so manual invoices do not hide shifts", () => {
    expect(invoicedShiftIds([invoice("A")]).size).toBe(0);
  });
});

describe("invoicedQuoteIds", () => {
  it("collects quote ids already linked to an invoice", () => {
    const q1 = quote("Q-001");
    const q2 = quote("Q-002");
    const inv = invoice("INV-1");
    inv.quoteId = q1.id;
    expect([...invoicedQuoteIds([inv])]).toEqual([q1.id]);
    expect(invoicedQuoteIds([invoice("INV-2")]).size).toBe(0);

    const billable = billableQuotesForInvoice([q1, q2], [inv]);
    expect(billable.map((q) => q.id)).toEqual([q2.id]);
  });

  it("includes draft quotes that have not been invoiced", () => {
    const draft = quote("Q-003");
    expect(billableQuotesForInvoice([draft], [])).toHaveLength(1);
  });

  it("excludes rejected and expired quotes", () => {
    const rejected = { ...quote("Q-004"), status: "rejected" as const };
    const expired = { ...quote("Q-005"), status: "expired" as const };
    expect(billableQuotesForInvoice([rejected, expired], [])).toHaveLength(0);
  });
});
