// The "something sold" email sent to the shop owner.
const { Resend } = require('resend');
const { ADMIN_EMAIL, EMAIL_FROM } = require('./config');

const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const money = (cents) => `$${(cents / 100).toFixed(2)}`;

function addressLines(a) {
  if (!a) return [];
  const ad = a.address || {};
  return [
    a.name,
    ad.line1,
    ad.line2,
    [ad.city, ad.state].filter(Boolean).join(', ') + (ad.postal_code ? ` ${ad.postal_code}` : ''),
    ad.country && ad.country !== 'US' ? ad.country : null,
  ].filter(Boolean);
}

function buildSaleEmail(order) {
  const test = !order.livemode;
  const names = order.items.map((i) => i.name).join(', ');
  const subject = `${test ? '[TEST] ' : ''}Sold: ${names} (${money(order.totalCents)})`;
  const stripeUrl = order.paymentIntentId
    ? `https://dashboard.stripe.com/${test ? 'test/' : ''}payments/${order.paymentIntentId}`
    : null;
  const c = order.customer || {};
  const ship = order.delivery === 'ship' ? addressLines(order.shippingAddress) : [];

  const warning = order.conflicts && order.conflicts.length
    ? `WARNING: these pieces were already sold or reserved when this payment completed, so they were NOT marked sold for this order: ${order.conflicts.join(', ')}. Refund the buyer for them in Stripe.`
    : null;

  const text = [
    test ? 'TEST MODE: no real money was charged.' : null,
    warning,
    'Sold:',
    ...order.items.map((i) => `  - ${i.name}: ${money(i.amountCents)}`),
    `Subtotal: ${money(order.subtotalCents)}`,
    `${order.deliveryLabel}: ${money(order.shippingCents)}`,
    `Total paid: ${money(order.totalCents)}`,
    '',
    `Buyer: ${c.name || '(no name)'} <${c.email || 'no email'}>${c.phone ? `, ${c.phone}` : ''}`,
    order.delivery === 'ship' ? `Ship to:\n  ${ship.join('\n  ')}` : 'Local pickup: email the buyer to arrange a time.',
    '',
    stripeUrl ? `Stripe: ${stripeUrl}` : null,
    `Order: ${order.sessionId}`,
  ].filter((l) => l !== null).join('\n');

  const html = `
<div style="font-family:sans-serif;max-width:560px">
  ${test ? '<p style="background:#fef3c7;padding:8px">TEST MODE: no real money was charged.</p>' : ''}
  ${warning ? `<p style="background:#fee2e2;padding:8px"><strong>${escapeHtml(warning)}</strong></p>` : ''}
  <h2>Sold</h2>
  <ul>${order.items.map((i) => `<li>${escapeHtml(i.name)}: ${money(i.amountCents)}</li>`).join('')}</ul>
  <p>Subtotal: ${money(order.subtotalCents)}<br>
     ${escapeHtml(order.deliveryLabel)}: ${money(order.shippingCents)}<br>
     <strong>Total paid: ${money(order.totalCents)}</strong></p>
  <h3>Buyer</h3>
  <p>${escapeHtml(c.name || '(no name)')}<br>${escapeHtml(c.email || '')}${c.phone ? `<br>${escapeHtml(c.phone)}` : ''}</p>
  ${order.delivery === 'ship'
    ? `<h3>Ship to</h3><p>${ship.map(escapeHtml).join('<br>')}</p>`
    : '<h3>Local pickup</h3><p>Email the buyer to arrange a time.</p>'}
  ${stripeUrl ? `<p><a href="${escapeHtml(stripeUrl)}">View payment in Stripe</a></p>` : ''}
  <p style="color:#78716c;font-size:12px">Order ${escapeHtml(order.sessionId)}</p>
</div>`;

  return { subject, text, html };
}

// In the Functions emulator only, RESEND_API_KEY=log prints the email instead of sending it.
const LOG_ONLY_KEY = 'log';

async function sendSaleEmail(order, apiKey, { emulator = process.env.FUNCTIONS_EMULATOR === 'true' } = {}) {
  const { subject, text, html } = buildSaleEmail(order);
  if (apiKey === LOG_ONLY_KEY) {
    if (!emulator) throw new Error('RESEND_API_KEY=log is only allowed in the Functions emulator');
    console.log(`[email not sent: RESEND_API_KEY=log] To: ${ADMIN_EMAIL}\nSubject: ${subject}\n\n${text}`);
    return;
  }
  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from: EMAIL_FROM,
    to: [ADMIN_EMAIL],
    ...(order.customer && order.customer.email ? { replyTo: order.customer.email } : {}),
    subject,
    text,
    html,
  });
  if (error) throw new Error(`Resend error: ${error.name || ''} ${error.message || JSON.stringify(error)}`);
}

module.exports = { buildSaleEmail, sendSaleEmail, escapeHtml };
