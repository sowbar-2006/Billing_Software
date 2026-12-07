/**
 * Integer minor-unit (cents / paise) billing and tax calculation helpers.
 * Avoids floating-point rounding drift in invoices, taxes, and ledgers.
 */

export function calculateLineItem({
  qty,
  unitPriceCents,
  taxRateBps = 0,
  discountCents = 0,
  taxInclusive = true,
}) {
  const safeQty = Number(qty);
  if (!Number.isFinite(safeQty) || safeQty <= 0) {
    throw new Error('Item quantity must be greater than zero');
  }
  if (!Number.isInteger(unitPriceCents) || unitPriceCents < 0) {
    throw new Error('Unit price must be a non-negative integer in minor units');
  }
  if (!Number.isInteger(taxRateBps) || taxRateBps < 0) {
    throw new Error('Tax rate (bps) must be a non-negative integer');
  }

  const grossCents = Math.round(safeQty * unitPriceCents);
  const clampedDiscount = Math.min(Math.max(0, Math.round(discountCents || 0)), grossCents);
  const netCents = grossCents - clampedDiscount;

  let taxableCents;
  let taxCents;
  let totalCents;

  if (taxInclusive) {
    taxableCents = Math.round((netCents * 10000) / (10000 + taxRateBps));
    taxCents = netCents - taxableCents;
    totalCents = netCents;
  } else {
    taxableCents = netCents;
    taxCents = Math.round((netCents * taxRateBps) / 10000);
    totalCents = taxableCents + taxCents;
  }

  return {
    qty: safeQty,
    grossCents,
    lineDiscountCents: clampedDiscount,
    taxableCents,
    taxCents,
    totalCents,
  };
}

/**
 * Computes full invoice totals.
 * If an invoice-level discount is provided, it is distributed proportionally
 * across lines before computing per-item tax so multi-rate GST/VAT sums stay exact.
 */
export function calculateInvoiceTotals({
  items,
  invoiceDiscountType = 'NONE', // 'NONE' | 'PERCENT' | 'FLAT'
  invoiceDiscountValue = 0, // percent (0-100) or flat cents
  taxInclusive = true,
  taxMode = 'GST', // 'GST' | 'SINGLE'
  autoRoundOff = false,
}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Invoice must contain at least one item');
  }

  // First pass: line-level discounts only
  const baseLines = items.map((item) => {
    const safeQty = Number(item.qty);
    if (!Number.isFinite(safeQty) || safeQty <= 0) {
      throw new Error(`Invalid quantity for ${item.productName || 'item'}`);
    }
    const grossCents = Math.round(safeQty * item.unitPriceCents);
    const itemDisc = Math.min(
      Math.max(0, Math.round(item.discountCents || 0)),
      grossCents
    );
    return {
      ...item,
      qty: safeQty,
      grossCents,
      itemDiscountCents: itemDisc,
      afterItemDiscountCents: grossCents - itemDisc,
    };
  });

  const preInvoiceDiscountSum = baseLines.reduce(
    (sum, l) => sum + l.afterItemDiscountCents,
    0
  );

  let invoiceLevelDiscountCents = 0;
  if (invoiceDiscountType === 'PERCENT' && invoiceDiscountValue > 0) {
    const pct = Math.min(100, Math.max(0, Number(invoiceDiscountValue)));
    invoiceLevelDiscountCents = Math.round((preInvoiceDiscountSum * pct) / 100);
  } else if (invoiceDiscountType === 'FLAT' && invoiceDiscountValue > 0) {
    invoiceLevelDiscountCents = Math.min(
      preInvoiceDiscountSum,
      Math.round(Number(invoiceDiscountValue))
    );
  }

  // Distribute invoice-level discount proportionally across lines
  const allocatedDiscounts = new Array(baseLines.length).fill(0);
  if (invoiceLevelDiscountCents > 0 && preInvoiceDiscountSum > 0) {
    let assigned = 0;
    let maxIdx = 0;
    for (let i = 0; i < baseLines.length; i++) {
      if (baseLines[i].afterItemDiscountCents > baseLines[maxIdx].afterItemDiscountCents) {
        maxIdx = i;
      }
      const share = Math.floor(
        (invoiceLevelDiscountCents * baseLines[i].afterItemDiscountCents) /
          preInvoiceDiscountSum
      );
      allocatedDiscounts[i] = share;
      assigned += share;
    }
    allocatedDiscounts[maxIdx] += invoiceLevelDiscountCents - assigned;
  }

  let subtotalCents = 0;
  let totalDiscountCents = 0;
  let taxCents = 0;
  let rawTotalCents = 0;

  const computedItems = baseLines.map((line, i) => {
    const combinedDiscount = line.itemDiscountCents + allocatedDiscounts[i];
    const calc = calculateLineItem({
      qty: line.qty,
      unitPriceCents: line.unitPriceCents,
      taxRateBps: line.taxRateBps ?? 0,
      discountCents: combinedDiscount,
      taxInclusive,
    });

    subtotalCents += calc.taxableCents;
    totalDiscountCents += calc.lineDiscountCents;
    taxCents += calc.taxCents;
    rawTotalCents += calc.totalCents;

    return {
      ...line,
      discountCents: calc.lineDiscountCents,
      lineSubtotalCents: calc.taxableCents,
      lineTaxCents: calc.taxCents,
      lineTotalCents: calc.totalCents,
    };
  });

  let cgstCents = 0;
  let sgstCents = 0;
  if (taxMode === 'GST') {
    cgstCents = Math.floor(taxCents / 2);
    sgstCents = taxCents - cgstCents;
  }

  let roundOffCents = 0;
  let totalCents = rawTotalCents;
  if (autoRoundOff) {
    const rounded = Math.round(rawTotalCents / 100) * 100;
    roundOffCents = rounded - rawTotalCents;
    totalCents = rounded;
  }

  return {
    items: computedItems,
    subtotalCents,
    discountCents: totalDiscountCents,
    taxCents,
    cgstCents,
    sgstCents,
    roundOffCents,
    totalCents,
  };
}
