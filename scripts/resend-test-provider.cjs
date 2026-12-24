const assert = require('node:assert/strict');
const originalFetch = global.fetch.bind(global);
const attempts = new Map();
let accepted = 0;

global.fetch = async (input, options) => {
  if (String(input) !== 'https://api.resend.com/emails') return originalFetch(input, options);

  const email = JSON.parse(options.body);
  const recipient = email.to?.[0];
  assert.equal(email.from, 'DcorHome <sales@dcorhome.com>');
  if (email.subject === 'Welcome to DcorHome - Set Up Your Account') {
    assert.equal(recipient, process.env.DCORHOME_TEST_RESEND_FAILURE_RECIPIENT);
    assert.match(email.html, /Invitation Member/);
    assert.match(email.html, /invitation-member/);
    assert.match(email.html, /invitation@example\.invalid/);
    assert.match(email.html, /href="https:\/\/www\.dcorhome\.com\/reset-password\?token=/);
    assert.match(email.html, /href="https:\/\/www\.dcorhome\.com\/admin\/login"/);
  }

  const count = attempts.get(recipient) || 0;
  attempts.set(recipient, count + 1);
  if (recipient === process.env.DCORHOME_TEST_RESEND_FAILURE_RECIPIENT && count === 0) {
    return new Response(JSON.stringify({ message: 'Fixture delivery failure' }), { status: 500 });
  }
  accepted += 1;
  return new Response(JSON.stringify({ id: `fixture-email-${accepted}` }), { status: 200 });
};
