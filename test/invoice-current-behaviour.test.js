'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');

var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');

function makeOrder() {
  var items = [{
    id: 1,
    name: 'Rice',
    sku: 'RICE-001',
    hsn: '1006',
    price: 3000,
    qty: 1
  }];
  var billed = pricing.computeTotals(items, 'SAVE10');

  return {
    id: 1001,
    date: '01/01/2022',
    customer: 'Test Customer',
    paymentMode: 'cash',
    status: 'completed',
    coupon: 'SAVE10',
    items: items,
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    total: billed.total
  };
}

test('CURRENT BEHAVIOUR: POS totals apply the capped coupon before the HSN GST rate', function () {
  var order = makeOrder();
  var billed = pricing.computeTotals(order.items, order.coupon);

  assert.equal(billed.subtotal, 3000);
  assert.equal(billed.discount, 150);
  assert.equal(billed.taxable, 2850);
  assert.equal(billed.tax, 142.5);
  assert.equal(billed.cgst, 71.25);
  assert.equal(billed.sgst, 71.25);
  assert.equal(billed.total, 2992.5);
  assert.equal(billed.lines[0].gstPercent, 5);
  assert.equal(billed.lines[0].tax, 142.5);
});

test('invoice figures match the billed total and line GST breakdown', function () {
  var order = makeOrder();
  var billed = pricing.computeTotals(order.items, order.coupon);
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.subtotal, billed.subtotal);
  assert.equal(figures.discount, billed.discount);
  assert.equal(figures.tax, billed.tax);
  assert.equal(figures.cgst, billed.cgst);
  assert.equal(figures.sgst, billed.sgst);
  assert.equal(figures.total, order.total);
  assert.equal(figures.rows[0].gstPercent, billed.lines[0].gstPercent);
  assert.equal(figures.rows[0].lineDiscount, billed.lines[0].discount);
  assert.equal(figures.rows[0].taxable, billed.lines[0].taxable);
  assert.equal(figures.rows[0].lineTax, billed.lines[0].tax);
  assert.equal(figures.rows[0].net, billed.lines[0].net);
});

test('invoice preserves the recorded discount for a historical order with an inactive coupon', function () {
  var order = {
    coupon: 'DIWALI20',
    items: [{
      id: 2,
      name: 'Rice',
      hsn: '1006',
      price: 2000,
      qty: 1
    }],
    subtotal: 2000,
    discount: 250,
    tax: 87.5,
    total: 1837.5
  };
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.discount, order.discount);
  assert.equal(figures.tax, order.tax);
  assert.equal(figures.total, order.total);
  assert.equal(figures.rows[0].lineDiscount, 250);
});

test('invoice render displays the billed breakdown without a mismatch warning', function () {
  var order = makeOrder();
  var html = invoice.render(order);

  assert.match(html, /5%/);
  assert.match(html, /Line Discount/);
  assert.match(html, /Taxable/);
  assert.match(html, /₹142\.50/);
  assert.match(html, /₹150\.00/);
  assert.match(html, /₹2992\.50/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('GST reconciliation matches invoice figures to the amount and tax billed', function () {
  var order = makeOrder();
  var result = reports.getGstReconciliation({
    orders: [order],
    products: [],
    customers: []
  });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.equal(result.rows[0].ledgerTax, 142.5);
  assert.equal(result.rows[0].invoiceTax, 142.5);
  assert.equal(result.rows[0].ledgerTotal, 2992.5);
  assert.equal(result.rows[0].invoiceTotal, 2992.5);
  assert.equal(result.rows[0].matched, true);
});
