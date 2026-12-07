import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Collection } from 'mongodb';
import type { CustomerAcceptanceEmail, DeliveryState, EmailState } from '@/lib/enquiries';
import { HttpError } from './http';
import { buildAcceptanceEmail, buildConfirmationEmail } from './enquiry-email-template';
import { enquiryEmailConfiguration, resendFailure, sendEnquiryEmail } from './enquiry-email-configuration';
import type { EnquiryRecord } from './enquiry-store';

export type CustomerNotification = {
  state: EmailState | 'no-email';
  attempts: number;
  lastAttemptAt?: Date;
  failure?: string;
  key?: string;
  body?: string;
  startedAt?: Date;
  leaseToken?: string;
  leaseUntil?: Date;
  providerId?: string;
  deliveryStatus?: DeliveryState;
  deliveryAt?: Date;
  deliveryEvent?: string;
};

// Leave a margin before Resend's 24-hour idempotency guarantee expires.
const safeWindow = 23 * 60 * 60 * 1000;
const acceptance = { field: 'customerAcceptance', slug: 'customer-acceptance', tag: 'customer_acceptance_key', template: buildAcceptanceEmail } as const;
export const confirmation = { field: 'customerConfirmation', slug: 'customer-confirmation', tag: 'customer_confirmation_key', template: buildConfirmationEmail } as const;
const failureReasons: Record<string, string> = {
  invalid_api_key: 'Resend rejected the API key.',
  key_permission: 'The Resend key cannot send from this domain.',
  key_suspended: 'The Resend API key is suspended.',
  sender_domain_unverified: 'The sender domain is unverified in Resend.',
  testing_recipient_restriction: 'The Resend test sender cannot email this customer.',
  provider_rate_limit: 'Resend rate-limited the request.',
  provider_quota: 'The Resend sending quota was exceeded.',
  provider_rejected: 'Resend rejected the email request.',
  provider_unavailable: 'Resend did not confirm the request.',
  transport_failure: 'The connection ended before Resend confirmed the request.',
  missing_provider_confirmation: 'Resend returned no email identifier.',
  idempotency_conflict: 'Resend could not confirm the result of this send attempt.',
};
const deliveryFailures: Partial<Record<DeliveryState, string>> = {
  failed: 'Resend confirmed that it could not send the email.',
  bounced: 'The recipient’s mail server bounced the email.',
  complained: 'The recipient reported the email as spam.',
  suppressed: 'Resend suppressed the recipient address.',
};

export function initialCustomerEmail(value: string): CustomerNotification {
  return { state: /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value?.trim()) ? 'pending' : 'no-email', attempts: 0 };
}

export function canQueueUntrackedCustomerEmail(record: EnquiryRecord) {
  return record.status === 'accepted' && !record.customerAcceptance && initialCustomerEmail(record.data.email).state === 'pending' &&
    !record.history.some(entry => entry.action.startsWith('customer-acceptance-email-'));
}

function uncertain(n: CustomerNotification) {
  return n.state === 'unknown' || n.state === 'sending';
}

function needsReconciliation(n: CustomerNotification, now: Date) {
  return uncertain(n) && (!n.key || !n.body || !n.startedAt || now.getTime() - n.startedAt.getTime() >= safeWindow);
}

export function customerEmailDetails(record: EnquiryRecord, now = new Date(), email: typeof acceptance | typeof confirmation = acceptance): CustomerAcceptanceEmail {
  const n = record[email.field];
  const eligible = email === confirmation || record.status === 'accepted';
  if (!n) return { state: 'not-sent', retryAllowed: email === acceptance && canQueueUntrackedCustomerEmail(record) };
  const result: CustomerAcceptanceEmail = { state: 'pending', lastAttemptAt: n.lastAttemptAt?.toISOString(), retryAllowed: false };
  const deliveryIssue = n.deliveryStatus && deliveryFailures[n.deliveryStatus];
  if (n.deliveryStatus === 'delivered') return { ...result, state: 'delivered' };
  if (deliveryIssue) return { ...result, state: 'failed', reason: deliveryIssue, retryAllowed: eligible && n.deliveryStatus === 'failed' };
  if (n.state === 'no-email' || n.state === 'accepted') return { ...result, state: n.state };
  if (n.state === 'sending' && n.leaseUntil && n.leaseUntil > now) return result;
  if (needsReconciliation(n, now)) return { ...result, state: 'failed', reason: 'The previous outcome is unconfirmed. Check the matching email in Resend and replay its signed status event before retrying.' };
  const configuration = n.failure?.startsWith('configuration:') ? n.failure.slice('configuration:'.length) : undefined;
  const reason = configuration ? `Configure ${configuration} and retry.` : n.failure ? failureReasons[n.failure] : undefined;
  return { ...result, state: n.state === 'not-configured' ? 'not-configured' : n.state === 'pending' ? 'pending' : 'failed',
    reason: reason || (uncertain(n) ? 'The previous attempt did not confirm a result.' : undefined), retryAllowed: eligible };
}

export function sendCustomerAcceptance(collection: Collection<EnquiryRecord>, record: EnquiryRecord, actor: string) {
  return sendCustomerEmail(collection, record, actor, acceptance);
}

export async function sendCustomerEmail(collection: Collection<EnquiryRecord>, record: EnquiryRecord, actor: string, email: typeof acceptance | typeof confirmation) {
  const n = record[email.field], now = new Date();
  if (!n || (email === acceptance && record.status !== 'accepted')) return record;
  if (needsReconciliation(n, now)) throw new HttpError(409, 'The previous outcome is unconfirmed. Check Resend and replay its signed status event before retrying.');
  if (!customerEmailDetails(record, now, email).retryAllowed) return record;

  const settings = enquiryEmailConfiguration(), reuse = uncertain(n), leaseToken = randomUUID();
  const field = (name: keyof CustomerNotification) => `${email.field}.${name}` as const;
  const action = `${email.slug}-email`;
  // A lost response can be replayed only with the exact request Resend may already have accepted.
  const key = reuse ? n.key! : `dcorhome-${email.slug}-${randomUUID()}`;
  const body = reuse ? n.body! : JSON.stringify({
    from: `DCOR HOME <${email === acceptance ? settings.recipient : settings.address}>`, to: [record.data.email.trim()],
    reply_to: settings.recipient, ...email.template(record.reference, record.data), tags: [{ name: email.tag, value: key }],
  });
  const filter = { _id: record._id, kind: record.kind, ...(email === acceptance ? { status: 'accepted' as const } : {}),
    [field('attempts')]: n.attempts, [field('state')]: n.state,
    [field('deliveryStatus')]: n.deliveryStatus ?? { $exists: false } };
  const current = async () => await collection.findOne({ _id: record._id, kind: record.kind }) || record;
  const clearLease = { [field('leaseToken')]: '', [field('leaseUntil')]: '' } as const;
  const clearDelivery = { [field('providerId')]: '', [field('deliveryStatus')]: '', [field('deliveryAt')]: '', [field('deliveryEvent')]: '' } as const;

  if (settings.issues.length) {
    const state = reuse ? 'unknown' : 'not-configured';
    return await collection.findOneAndUpdate(filter, {
      $set: { [field('state')]: state, [field('lastAttemptAt')]: now, [field('failure')]: `configuration:${settings.issues.join(', ')}` },
      $unset: { ...clearLease, ...(!reuse ? { [field('key')]: '', [field('startedAt')]: '', ...clearDelivery } : {}) },
      $inc: { [field('attempts')]: 1 },
      $push: { history: { action: `${action}-${state}`, actor, at: now } },
    }, { returnDocument: 'after', writeConcern: { w: 'majority' } }) || await current();
  }

  const claimed = await collection.updateOne(filter, {
    $set: { [field('state')]: 'sending', [field('key')]: key, [field('body')]: body,
      [field('startedAt')]: reuse ? n.startedAt! : now, [field('lastAttemptAt')]: now,
      [field('leaseToken')]: leaseToken, [field('leaseUntil')]: new Date(now.getTime() + 90000) },
    $unset: { [field('failure')]: '', ...(!reuse ? clearDelivery : {}) },
    $inc: { [field('attempts')]: 1 },
    $push: { history: { action: `${action}-attempt`, actor, at: now } },
  }, { writeConcern: { w: 'majority' } });
  if (!claimed.modifiedCount) return current();

  let state: EmailState = 'unknown', providerId: string | undefined, failure: string | undefined;
  try {
    const response = await sendEnquiryEmail(settings.apiKey, key, body);
    if (response.providerId) { state = 'accepted'; providerId = response.providerId; }
    else if (response.ok) failure = 'missing_provider_confirmation';
    else {
      const safe = resendFailure(response.status, response.result);
      failure = safe.category;
      if (!reuse && response.status >= 400 && response.status < 500 && ![408, 409].includes(response.status)) state = 'failed';
      console.error(JSON.stringify({ event: `${email.tag.replace('_key', '')}_email_failure`, ...safe }));
    }
  } catch { failure = 'transport_failure'; }

  return await collection.findOneAndUpdate({ _id: record._id, [field('leaseToken')]: leaseToken }, {
    $set: { [field('state')]: state, ...(providerId ? { [field('providerId')]: providerId } : {}),
      ...(failure ? { [field('failure')]: failure } : {}) },
    $unset: { ...clearLease, ...(state !== 'unknown' ? { [field('body')]: '' } : {}) },
    $push: { history: { action: `${action}-${state}`, actor, at: new Date() } },
  }, { returnDocument: 'after', writeConcern: { w: 'majority' } }) || await current();
}

export async function recordCustomerDelivery(collection: Collection<EnquiryRecord>, data: { email_id: string; tags?: Record<string, string> }, status: DeliveryState, at: Date, eventId: string, email: typeof acceptance | typeof confirmation = acceptance) {
  const key = data.tags?.[email.tag];
  const field = (name: keyof CustomerNotification) => `${email.field}.${name}` as const;
  // A reported send or successful delivery must never reopen a send attempt.
  const earlier: Record<DeliveryState, DeliveryState[]> = {
    sent: [], delayed: ['sent'], failed: [], delivered: ['sent', 'delayed', 'failed'],
    bounced: ['sent', 'delayed', 'failed'], suppressed: ['sent', 'delayed', 'failed'],
    complained: ['sent', 'delayed', 'delivered'],
  };
  await collection.updateOne({ kind: 'customer-enquiry', [field('deliveryEvent')]: { $ne: eventId },
    $and: [
      { $or: [{ [field('providerId')]: data.email_id },
        ...(key && new RegExp(`^dcorhome-${email.slug}-[a-f0-9-]{36}$`, 'i').test(key) ? [{ [field('key')]: key }] : [])] },
      { $or: [{ [field('providerId')]: data.email_id }, { [field('providerId')]: { $exists: false } }] },
      { $or: [{ [field('deliveryStatus')]: { $exists: false } }, { [field('deliveryStatus')]: { $in: earlier[status] }, [field('deliveryAt')]: { $lte: at } }] },
    ],
  }, {
    $set: { [field('state')]: 'accepted', [field('providerId')]: data.email_id,
      [field('deliveryStatus')]: status, [field('deliveryAt')]: at, [field('deliveryEvent')]: eventId },
    $unset: { [field('failure')]: '', [field('body')]: '', [field('leaseToken')]: '', [field('leaseUntil')]: '' },
    $push: { history: { action: `${email.slug}-email-${status}`, actor: 'resend', at } },
  }, { writeConcern: { w: 'majority' } });
}
