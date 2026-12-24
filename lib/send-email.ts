
import 'server-only';
import { randomUUID } from 'node:crypto';
import {
  enquiryEmailConfiguration,
  resendFailure,
  sendEnquiryEmail,
} from './server/enquiry-email-configuration';

export class EmailDeliveryError extends Error {
  constructor(
    public readonly category: string,
    public readonly httpStatus: number | null,
    public readonly providerError: string,
    message: string
  ) {
    super(message);
    this.name = 'EmailDeliveryError';
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}

async function sendEmail(
  to: string,
  subject: string,
  html: string,
  idempotencyKey = `dcorhome-email-${randomUUID()}`,
  sensitiveValues: string[] = []
) {
  // Validate the recipient email address.
  to = to.trim();

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ||
    to.toLowerCase().endsWith('@members.invalid')
  ) {
    throw new EmailDeliveryError(
      'invalid_recipient',
      null,
      'invalid_email',
      'The user does not have a valid email address.'
    );
  }

  const settings = enquiryEmailConfiguration();

  if (settings.issues.length) {
    throw new EmailDeliveryError(
      'configuration',
      null,
      'invalid_email_configuration',
      `Email configuration is incomplete: ${settings.issues.join(', ')}.`
    );
  }

  if (settings.address.toLowerCase() !== 'sales@dcorhome.com') {
    throw new EmailDeliveryError(
      'sender_mismatch',
      null,
      'invalid_sender',
      'The configured sender must be sales@dcorhome.com.'
    );
  }

  let response;

  try {
    response = await sendEnquiryEmail(
      settings.apiKey,
      idempotencyKey,
      JSON.stringify({
        from: `DcorHome <${settings.address}>`,
        to: [to],
        subject,
        html,
      })
    );
  } catch {
    throw new EmailDeliveryError(
      'transport_failure',
      null,
      'network_error',
      'Could not reach Resend; it did not confirm accepting the email.'
    );
  }

  // Verify that Resend accepted the email.
  if (!response.ok || !response.providerId) {
    const failure = response.ok
      ? {
          category: 'missing_provider_confirmation',
          providerError: 'missing_email_id',
        }
      : resendFailure(response.status, response.result);

    const value =
      response.result && typeof response.result === 'object'
        ? response.result as Record<string, unknown>
        : {};

    let message =
      typeof value.message === 'string'
        ? value.message
        : 'Resend did not accept the email.';

    for (const secret of [
      settings.apiKey,
      ...sensitiveValues,
    ]) {
      if (secret) {
        message = message.replaceAll(secret, '[redacted]');
      }
    }

    message = message
      .replace(
        /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
        '[email]'
      )
      .replace(/\bre_[A-Za-z0-9_-]+\b/g, '[redacted]')
      .replace(
        /token[=:]\s*[^&\s"'<>]+/gi,
        'token=[redacted]'
      )
      .replace(/[\r\n\t]+/g, ' ')
      .slice(0, 240);

    console.error(
      JSON.stringify({
        event: 'dcorhome_email_failed',
        category: failure.category,
        status: response.status,
        providerError: failure.providerError,
      })
    );

    throw new EmailDeliveryError(
      failure.category,
      response.status,
      failure.providerError,
      message
    );
  }

  // Log provider acceptance without exposing credentials.
  console.info(
    JSON.stringify({
      event: 'dcorhome_email_accepted',
      provider: 'resend',
      status: response.status,
      messageId: response.providerId,
    })
  );

  return {
    id: response.providerId,
    status: response.status,
  };
}

function emailTemplate(content: string) {
  return `
    <div style="
      background:#f5f5ef;
      padding:32px 16px;
      font-family:Arial,sans-serif;
      color:#244536;
    ">
      <div style="
        max-width:560px;
        margin:auto;
        background:white;
        border-radius:12px;
        padding:32px;
      ">
        <h1 style="
          text-align:center;
          letter-spacing:3px;
        ">
          DCORHOME
        </h1>

        <hr style="
          border:0;
          border-top:1px solid #dce1d7;
        ">

        ${content}

        <hr style="
          border:0;
          border-top:1px solid #dce1d7;
        ">

        <p style="
          font-size:12px;
          color:#777;
          text-align:center;
        ">
          DcorHome | sales@dcorhome.com
        </p>
      </div>
    </div>
  `;
}

// Send password reset approval email.
export async function sendPasswordResetEmail(
  email: string,
  name: string,
  resetUrl: string,
  idempotencyKey: string
) {
  return sendEmail(
    email,
    'DcorHome - Password Reset Approved',
    emailTemplate(`
      <h2>Password Reset Approved</h2>

      <p>Hello ${escapeHtml(name)},</p>

      <p>
        Your administrator has approved your password
        reset. Click the button below to create a new
        password for your DcorHome account.
      </p>

      <div style="text-align:center;margin:30px 0;">
        <a
          href="${escapeHtml(resetUrl)}"
          style="
            display:inline-block;
            background:#244536;
            color:#ffffff;
            padding:14px 28px;
            border-radius:8px;
            text-decoration:none;
          "
        >
          Reset Password
        </a>
      </div>

      <p>
        This link is valid for 30 minutes and can
        only be used once.
      </p>

      <p>
        If you did not expect this email, please
        contact your administrator.
      </p>

      <p>Regards,<br>DcorHome Team</p>
    `),
    idempotencyKey,
    [
      resetUrl,
      new URL(resetUrl).searchParams.get('token') || '',
    ]
  );
}

export async function sendMemberInvitationEmail(
  email: string,
  name: string,
  userId: string,
  setupUrl: string,
  loginUrl: string,
  idempotencyKey: string
) {
  return sendEmail(
    email,
    'Welcome to DcorHome - Set Up Your Account',
    emailTemplate(`
      <h2>Welcome to DcorHome</h2>

      <p>Hello ${escapeHtml(name)},</p>

      <p>
        Your DcorHome account is ready. We are pleased to welcome you
        to the team.
      </p>

      <p><strong>Login ID:</strong> ${escapeHtml(userId)}</p>
      <p><strong>Registered email:</strong> ${escapeHtml(email)}</p>

      <p>
        Use the secure link below to choose your password and activate
        your sign-in credentials.
      </p>

      <div style="text-align:center;margin:30px 0;">
        <a
          href="${escapeHtml(setupUrl)}"
          style="
            display:inline-block;
            background:#244536;
            color:#ffffff;
            padding:14px 28px;
            border-radius:8px;
            text-decoration:none;
          "
        >
          Set Up Your Password
        </a>
      </div>

      <p>
        This single-use link expires in 30 minutes. If it expires before
        you use it, contact your administrator to request another invitation.
      </p>

      <p>
        Once your password is set, sign in with your Login ID at
        <a href="${escapeHtml(loginUrl)}" style="color:#244536;">DcorHome</a>.
      </p>

      <p>If you were not expecting this invitation, please contact your administrator.</p>

      <p>Regards,<br>DcorHome Team</p>
    `),
    idempotencyKey,
    [
      setupUrl,
      new URL(setupUrl).searchParams.get('token') || '',
    ]
  );
}

// Send confirmation after successful password reset.
export async function sendPasswordResetConfirmation(
  email: string,
  name: string,
  loginUrl: string,
  idempotencyKey =
    `dcorhome-password-reset-confirmation-${randomUUID()}`
) {
  return sendEmail(
    email,
    'DcorHome - Password Reset Successful',
    emailTemplate(`
      <h2>Password Reset Successful</h2>

      <p>Hello ${escapeHtml(name)},</p>

      <p>
        Your DcorHome account password has been
        successfully updated.
      </p>

      <p>
        You can now sign in using your new password.
      </p>

      <div style="text-align:center;margin:30px 0;">
        <a
          href="${escapeHtml(loginUrl)}"
          style="
            display:inline-block;
            background:#244536;
            color:#ffffff;
            padding:14px 28px;
            border-radius:8px;
            text-decoration:none;
          "
        >
          Login to DcorHome
        </a>
      </div>

      <p>
        If you did not make this change, please
        contact your administrator immediately.
      </p>

      <p>Regards,<br>DcorHome Team</p>
    `),
    idempotencyKey
  );
}

// Test existing email configuration.
export async function sendTestEmail() {
  return sendEmail(
    'sales@dcorhome.com',
    'Resend Email Test',
    '<h2>Email configuration is working!</h2>'
  );
}
