var assert = require('node:assert/strict');
var test = require('node:test');
var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var orders = require('../lib/orders');
var reports = require('../lib/reports');

function recordOrder(items, coupon, status) {
  var totals = pricing.computeTotals(items, coupon);
  var db = { nextOrderId: 1001, orders: [] };
  return orders.add(db, {
    date: '15/11/2026',
    status: status,
    items: items,
    coupon: coupon,
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  });
}

function mixedCart() {
  return [
    { id: 1, name: 'Rice', hsn: '1006', price: 500, qty: 2 },
    { id: 2, name: 'Ghee', hsn: '0405', price: 1000, qty: 1 }
  ];
}

test('billing caps SAVE10, apportions it, and applies each HSN rate after discount', function () {
  var bill = pricing.computeTotals(mixedCart(), 'SAVE10');

  assert.deepEqual(bill, {
    subtotal: 2000,
    discount: 150,
    taxable: 1850,
    tax: 157.25,
    cgst: 78.63,
    sgst: 78.62,
    total: 2007.25,
    lines: [
      {
        id: 1, name: 'Rice', hsn: '1006', gstPercent: 5,
        gross: 1000, discount: 75, taxable: 925, tax: 46.25, net: 971.25
      },
      {
        id: 2, name: 'Ghee', hsn: '0405', gstPercent: 12,
        gross: 1000, discount: 75, taxable: 925, tax: 111, net: 1036
      }
    ]
  });
});

test('invoice uses the billed HSN rates and capped SAVE10 discount', function () {
  var order = recordOrder(mixedCart(), 'SAVE10');
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.total, 2007.25);
  assert.equal(order.tax, 157.25);
  assert.deepEqual(figures, {
    subtotal: 2000,
    discount: 150,
    tax: 157.25,
    cgst: 78.63,
    sgst: 78.62,
    total: 2007.25,
    rows: [
      { name: 'Rice', sku: '-', hsn: '1006', qty: 2, price: 500, gstPercent: 5, line: 1000, lineTax: 46.25 },
           { name: 'Ghee', sku: '-', hsn: '0405', qty: 1, price: 1000, gstPercent: 12, line: 1000, lineTax: 111 }
    ]
  });
});

test('invoice uses the billing interpretation of percentage, fractional, and zero GST rates', function () {
  var items = [
    { price: 100, qty: 1, gstRate: 5 },
    { price: 100, qty: 1, gstRate: 0.05 },
    { price: 100, qty: 1, gstRate: 0 }
  ];
  var bill = pricing.computeTotals(items, '');
  var figures = invoice.computeInvoiceFigures({ items: items });

  assert.deepEqual(bill.lines.map(function (line) { return line.tax; }), [5, 5, 0]);
  assert.deepEqual(figures.rows.map(function (row) { return row.lineTax; }), [5, 5, 0]);
  assert.equal(bill.total, 310);
  assert.equal(figures.total, 310);
});

test('invoice sums the same rounded line GST amounts as billing', function () {
  var items = [
    { price: 0.03, qty: 1 },
    { price: 0.03, qty: 1 }
  ];
  var order = recordOrder(items, '');
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.tax, 0.02);
  assert.equal(order.total, 0.08);
  assert.deepEqual(figures.rows.map(function (row) { return row.lineTax; }), [0.01, 0.01]);
  assert.equal(figures.tax, 0.02);
  assert.equal(figures.cgst, 0.01);
  assert.equal(figures.sgst, 0.01);
  assert.equal(figures.total, 0.08);
});

test('printable invoice warns when a previously stored total differs from the shared calculation', function () {
  var order = recordOrder(mixedCart(), 'SAVE10');
  order.total = 2000;
  var html = invoice.render(order);

  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹157\.25/);
  assert.match(html, /Invoice Total<\/td><td class="r">₹2007\.25/);
  assert.match(html, /Invoice computed total \(₹2007\.25\) differs from Order Ledger recorded total \(₹2000\.00\) by \+₹7\.25/);
});

test('reconciliation matches mixed-rate and default-rate bills and skips cancellations', function () {
  var mixed = recordOrder(mixedCart(), 'SAVE10');
  var matched = recordOrder([{ price: 100, qty: 1 }], '');
  var cancelled = recordOrder(mixedCart(), 'SAVE10', 'cancelled');
  matched.id = 1002;
  cancelled.id = 1003;

  var result = reports.getGstReconciliation({ orders: [mixed, matched, cancelled] });

  assert.equal(result.totalChecked, 2);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual(result.rows[0], {
    orderId: 1001,
    date: '15/11/2026',
    customer: 'Walk-in',
    coupon: 'SAVE10',
    ledgerSubtotal: 2000,
    ledgerDiscount: 150,
    ledgerTax: 157.25,
    ledgerTotal: 2007.25,
    invoiceDiscount: 150,
    invoiceTax: 157.25,
    invoiceTotal: 2007.25,
    delta: 0,
    matched: true
  });
  assert.equal(result.rows[1].orderId, 1002);
  assert.equal(result.rows[1].matched, true);
});

test('CURRENT BEHAVIOUR: tax-only mismatch is reported with zero total delta and no invoice warning', function () {
  var order = recordOrder([{ price: 100, qty: 1 }], '');
  order.tax = 5; // Simulate an existing ledger row with the same total and different GST.
  var result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.mismatchCount, 1);
  assert.equal(result.totalDelta, 0);
  assert.equal(result.rows[0].ledgerTax, 5);
  assert.equal(result.rows[0].invoiceTax, 18);
  assert.equal(result.rows[0].matched, false);
  assert.doesNotMatch(invoice.render(order), /Accountant Reconciliation Notice/);
});

test('printed invoice agrees with the billed total and GST for an HSN-rated order', function () {
  var order = recordOrder([
    { name: 'Indrayani Basmati Rice 5kg', hsn: '1006', price: 640, qty: 1 }
  ], '');
  var figures = invoice.computeInvoiceFigures(order);
  var html = invoice.render(order);

  assert.equal(order.total, 672);
  assert.equal(order.tax, 32);
  assert.equal(figures.total, order.total);
  assert.equal(figures.tax, order.tax);
  assert.equal(figures.cgst, 16);
  assert.equal(figures.sgst, 16);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.rows[0].lineTax, 32);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹32\.00/);
  assert.match(html, /Invoice Total<\/td><td class="r">₹672\.00/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});
