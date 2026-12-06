import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  renderTemplate,
  templateVariables,
  type NotificationChannel,
  type NotificationTemplateInput,
  type NotificationTemplateView,
  type UserType,
} from '@bijliwala/contracts';
import { AuditService, type AuditActor, type AuditContext } from '../../core/audit/audit.service';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { NOTIFICATION_TEMPLATE_MODEL, type NotificationTemplateDoc } from './schemas';

export interface RenderedMessage {
  title?: string;
  body?: string;
  link?: string;
  subject?: string;
  html?: string;
  whatsapp?: { templateName: string; language: string; params: string[] };
  dltTemplateId?: string;
}

/**
 * Default templates seeded on first start (inserted only when missing, never overwritten).
 * Business modules add their own defaults as they are delivered.
 */
const DEFAULT_TEMPLATES: NotificationTemplateInput[] = (['PROFESSIONAL', 'VENDOR', 'COMPANY'] as const)
  .flatMap((audience): NotificationTemplateInput[] => [
    {
      eventType: 'account.created',
      channel: 'IN_APP',
      locale: 'en',
      audience,
      isActive: true,
      inApp: {
        title: 'Welcome to BijliWala360, {{name}}',
        body:
          audience === 'COMPANY'
            ? 'Add your company details and sites to start raising service enquiries.'
            : 'Complete your profile and documents to get verified and start receiving job invitations.',
        link: audience === 'COMPANY' ? '/company' : '/provider',
      },
    },
    {
      eventType: 'account.created',
      channel: 'SMS',
      locale: 'en',
      audience,
      isActive: true,
      sms: { body: 'Welcome to BijliWala360, {{name}}. Sign in to complete your profile.' },
    },
  ])
  .concat(registrationTemplates(), demandTemplates(), allocationTemplates(), advertisingTemplates());

/** Registration lifecycle messages for providers (SRS §4.6), in-app and SMS. */
function registrationTemplates(): NotificationTemplateInput[] {
  const events: Array<[string, string, string, string]> = [
    [
      'registration.payment_received',
      'Registration fee received',
      'We received ₹{{amount}}. Your profile goes to verification once submitted.',
      'BijliWala360: we received your registration fee of Rs {{amount}}. Thank you.',
    ],
    [
      'registration.approved',
      'You are verified',
      'Congratulations {{name}}, your registration is approved. You will now receive matching job invitations.',
      'BijliWala360: {{name}}, your registration is approved. You can now receive job invitations.',
    ],
    [
      'registration.changes_requested',
      'Changes needed on your registration',
      'Our verification team asked for changes: {{reason}}',
      'BijliWala360: please update your registration. Reason: {{reason}}',
    ],
    [
      'registration.rejected',
      'Registration not approved',
      'Your registration was not approved: {{reason}}. Any refund due is processed automatically.',
      'BijliWala360: your registration was not approved. Reason: {{reason}}',
    ],
    [
      'registration.submitted',
      'Application received',
      'Thank you {{name}}. Your Employee ID is {{employeeNo}}. We will let you know once verification is complete.',
      'BijliWala360: application received. Your Employee ID is {{employeeNo}}.',
    ],
  ];
  return (['PROFESSIONAL', 'VENDOR'] as const).flatMap((audience) =>
    events.flatMap(([eventType, title, body, sms]): NotificationTemplateInput[] => [
      {
        eventType,
        channel: 'IN_APP',
        locale: 'en',
        audience,
        isActive: true,
        inApp: { title, body, link: '/provider/onboarding' },
      },
      { eventType, channel: 'SMS', locale: 'en', audience, isActive: true, sms: { body: sms } },
    ]),
  );
}

/** Companies, enquiries, quotations and jobs (SRS §5, §6.2). Admin messages are in-app only. */
function demandTemplates(): NotificationTemplateInput[] {
  const list: Array<{
    eventType: string;
    audience: 'COMPANY' | 'ADMIN';
    title: string;
    body: string;
    link: string;
    sms?: string;
  }> = [
    {
      eventType: 'company.activated',
      audience: 'COMPANY',
      title: 'Your company is verified',
      body: '{{company}} is now active. You can accept quotations and start jobs.',
      link: '/company',
      sms: 'BijliWala360: {{company}} is verified. You can now accept quotations and start jobs.',
    },
    {
      eventType: 'company.suspended',
      audience: 'COMPANY',
      title: 'Company account suspended',
      body: 'Your company account was suspended. Reason: {{reason}}',
      link: '/company',
      sms: 'BijliWala360: your company account was suspended. Reason: {{reason}}',
    },
    {
      eventType: 'company.user_invited',
      audience: 'COMPANY',
      title: 'Welcome to the {{company}} team',
      body: 'You were added to {{company}} on BijliWala360.',
      link: '/company',
      sms: 'BijliWala360: you were added to the {{company}} team. Sign in with this mobile number to get started.',
    },
    {
      eventType: 'quotation.sent',
      audience: 'COMPANY',
      title: 'Quotation {{quotationNo}} received',
      body: 'Total ₹{{amount}} including GST, valid until {{validUntil}}. Review and accept it in the portal.',
      link: '/company/quotations/{{id}}',
      sms: 'BijliWala360: quotation {{quotationNo}} for Rs {{amount}} is ready, valid until {{validUntil}}. Review it in your portal.',
    },
    {
      eventType: 'job.created',
      audience: 'COMPANY',
      title: 'Job {{jobNo}} is open',
      body: '{{title}}: we are now finding verified people for it.',
      link: '/company/jobs/{{id}}',
    },
    {
      eventType: 'job.on_hold',
      audience: 'COMPANY',
      title: 'Job {{jobNo}} is on hold',
      body: 'Reason: {{reason}}',
      link: '/company/jobs/{{id}}',
    },
    {
      eventType: 'job.cancelled',
      audience: 'COMPANY',
      title: 'Job {{jobNo}} cancelled',
      body: 'Reason: {{reason}}',
      link: '/company/jobs/{{id}}',
      sms: 'BijliWala360: job {{jobNo}} was cancelled. Reason: {{reason}}',
    },
    {
      eventType: 'enquiry.received',
      audience: 'ADMIN',
      title: 'New enquiry {{enquiryNo}}',
      body: 'A new enquiry arrived (source: {{source}}).',
      link: '/admin/enquiries/{{id}}',
    },
    {
      eventType: 'enquiry.submitted',
      audience: 'COMPANY',
      title: 'Requirement {{enquiryNo}} received',
      body: 'Our sales team will review your requirement and send a quotation.',
      link: '/company/enquiries/{{id}}',
      sms: 'BijliWala360: requirement {{enquiryNo}} received. We will send you a quotation soon.',
    },
    {
      eventType: 'enquiry.assigned',
      audience: 'ADMIN',
      title: 'Enquiry {{enquiryNo}} assigned to you',
      body: 'Review it and prepare a quotation.',
      link: '/admin/enquiries/{{id}}',
    },
    {
      eventType: 'quotation.accepted',
      audience: 'ADMIN',
      title: 'Quotation {{quotationNo}} accepted',
      body: '{{company}} accepted the quotation. Job {{jobNo}} is open for matching.',
      link: '/admin/jobs/{{jobId}}',
    },
    {
      eventType: 'quotation.rejected',
      audience: 'ADMIN',
      title: 'Quotation {{quotationNo}} rejected',
      body: 'Reason: {{reason}}',
      link: '/admin/enquiries',
    },
    {
      eventType: 'quotation.revision_requested',
      audience: 'ADMIN',
      title: 'Revision requested on {{quotationNo}}',
      body: '{{company}} asked for a revised quotation: {{reason}}',
      link: '/admin/quotations/{{id}}',
    },
    {
      eventType: 'quotation.comment',
      audience: 'ADMIN',
      title: 'New question on {{quotationNo}}',
      body: '{{author}}: {{text}}',
      link: '/admin/quotations/{{id}}',
    },
    {
      eventType: 'quotation.comment',
      audience: 'COMPANY',
      title: 'Reply on quotation {{quotationNo}}',
      body: '{{author}}: {{text}}',
      link: '/company/quotations/{{id}}',
    },
    {
      eventType: 'registration.awaiting_verification',
      audience: 'ADMIN',
      title: 'Registration waiting for verification',
      body: '{{name}} submitted a registration for verification.',
      link: '/admin/verification/{{id}}',
    },
  ];
  return list.flatMap((t): NotificationTemplateInput[] => [
    {
      eventType: t.eventType,
      channel: 'IN_APP',
      locale: 'en',
      audience: t.audience,
      isActive: true,
      inApp: { title: t.title, body: t.body, link: t.link },
    },
    ...(t.sms
      ? [
          {
            eventType: t.eventType,
            channel: 'SMS' as const,
            locale: 'en' as const,
            audience: t.audience,
            isActive: true,
            sms: { body: t.sms },
          },
        ]
      : []),
  ]);
}

/** Work orders, invitations, proposals and assignments (SRS §6, §15.2). */
function allocationTemplates(): NotificationTemplateInput[] {
  type Aud = 'COMPANY' | 'ADMIN' | 'PROFESSIONAL' | 'VENDOR';
  const list: Array<{
    eventType: string;
    audiences: Aud[];
    title: string;
    body: string;
    link: string;
    sms?: string;
  }> = [
    {
      eventType: 'work_order.issued',
      audiences: ['COMPANY'],
      title: 'Work order {{workOrderNo}} is ready to sign',
      body: 'Review the work order and sign it so that we can deploy staff.',
      link: '/company/work-orders/{{id}}',
      sms: 'BijliWala360: work order {{workOrderNo}} is ready. Sign it in your portal so that we can deploy staff.',
    },
    {
      eventType: 'work_order.signed',
      audiences: ['ADMIN'],
      title: 'Work order {{workOrderNo}} signed',
      body: '{{company}} signed the work order. Staff can now be deployed.',
      link: '/admin/jobs/{{jobId}}',
    },
    {
      eventType: 'invitation.sent',
      audiences: ['PROFESSIONAL', 'VENDOR'],
      title: 'New work offer: {{position}}',
      body: 'Work in {{area}} from {{startDate}}. Reply before {{deadline}} UTC.',
      link: '/provider/invitations/{{id}}',
      sms: 'BijliWala360: new work offer for {{position}} in {{area}} from {{startDate}}. Reply before {{deadline}} UTC: {{link}}',
    },
    {
      eventType: 'invitation.withdrawn',
      audiences: ['PROFESSIONAL', 'VENDOR'],
      title: 'Work offer withdrawn',
      body: 'The offer for work in {{area}} was withdrawn. Reason: {{reason}}',
      link: '/provider/invitations/{{id}}',
    },
    {
      eventType: 'invitation.responded',
      audiences: ['ADMIN'],
      title: '{{name}} {{decision}}',
      body: 'Response to the offer for {{position}} on job {{jobNo}}.',
      link: '/admin/jobs/{{jobId}}',
    },
    {
      eventType: 'allocation.submitted',
      audiences: ['ADMIN'],
      title: 'Proposal {{proposalNo}} needs approval',
      body: '{{lines}} person(s) proposed for job {{jobNo}}.',
      link: '/admin/allocation-proposals/{{id}}',
    },
    {
      eventType: 'allocation.rejected',
      audiences: ['ADMIN'],
      title: 'Proposal {{proposalNo}} rejected',
      body: 'Reason: {{reason}}. You can clone it into a new draft.',
      link: '/admin/allocation-proposals/{{id}}',
    },
    {
      eventType: 'assignment.confirmed',
      audiences: ['PROFESSIONAL', 'VENDOR'],
      title: 'Assignment {{assignmentNo}} confirmed',
      body: '{{name}} is confirmed for job {{jobNo}} in {{city}} from {{startDate}}. Open it for the site address and reporting details.',
      link: '/provider/assignments/{{id}}',
      sms: 'BijliWala360: {{name}} is confirmed for job {{jobNo}} in {{city}} from {{startDate}}. See the site address in your app.',
    },
    {
      eventType: 'assignment.staffed',
      audiences: ['COMPANY'],
      title: 'Staff confirmed for job {{jobNo}}',
      body: '{{count}} verified person(s) were assigned. See who is coming in the job details.',
      link: '/company/jobs/{{id}}',
    },
    {
      eventType: 'assignment.cancelled',
      audiences: ['PROFESSIONAL', 'VENDOR', 'COMPANY'],
      title: 'Assignment {{assignmentNo}} cancelled',
      body: '{{name}} on job {{jobNo}}: {{reason}}',
      link: '/provider/assignments/{{id}}',
      sms: 'BijliWala360: assignment {{assignmentNo}} on job {{jobNo}} was cancelled. {{reason}}',
    },
    {
      eventType: 'assignment.change_requested',
      audiences: ['ADMIN'],
      title: 'Cancellation requested for {{assignmentNo}}',
      body: '{{name}}: {{reason}}',
      link: '/admin/assignments',
    },
    {
      eventType: 'assignment.change_rejected',
      audiences: ['PROFESSIONAL', 'VENDOR'],
      title: 'Cancellation request declined',
      body: 'Your assignment continues as planned. {{note}}',
      link: '/provider/assignments/{{id}}',
    },
    {
      eventType: 'assignment.duty_reminder',
      audiences: ['PROFESSIONAL', 'VENDOR'],
      title: 'Duty tomorrow: {{assignmentNo}}',
      body: '{{name}} is on duty on {{date}}, {{shift}}. Check in on arrival.',
      link: '/provider/assignments/{{id}}',
      sms: 'BijliWala360: reminder, {{name}} is on duty on {{date}} ({{shift}}) for {{assignmentNo}}. Check in on arrival.',
    },
    {
      eventType: 'attendance.no_show',
      audiences: ['ADMIN', 'PROFESSIONAL', 'VENDOR'],
      title: 'No check-in: {{name}}',
      body: '{{name}} has not checked in for {{assignmentNo}} on {{date}}.',
      link: '/provider/assignments/{{id}}',
      sms: 'BijliWala360: {{name}} has not checked in for {{assignmentNo}} today. Check in now or tell us if you cannot come.',
    },
    {
      eventType: 'leave.requested',
      audiences: ['ADMIN'],
      title: 'Leave request from {{name}}',
      body: '{{from}} to {{to}}.',
      link: '/admin/leave',
    },
    {
      eventType: 'leave.approved',
      audiences: ['PROFESSIONAL', 'VENDOR'],
      title: 'Leave approved',
      body: '{{name}}: {{from}} to {{to}}. {{note}}',
      link: '/provider/leave',
    },
    {
      eventType: 'leave.rejected',
      audiences: ['PROFESSIONAL', 'VENDOR'],
      title: 'Leave not approved',
      body: '{{name}}: {{from}} to {{to}}. {{note}}',
      link: '/provider/leave',
    },
    {
      eventType: 'complaint.raised',
      audiences: ['ADMIN'],
      title: 'Complaint {{complaintNo}} ({{severity}})',
      body: '{{subject}}',
      link: '/admin/complaints/{{id}}',
    },
    {
      eventType: 'complaint.commented',
      audiences: ['ADMIN'],
      title: 'New message on {{complaintNo}}',
      body: '{{text}}',
      link: '/admin/complaints/{{id}}',
    },
    {
      eventType: 'complaint.sla_breached',
      audiences: ['ADMIN'],
      title: 'SLA breached: {{complaintNo}}',
      body: 'Escalation level {{level}} ({{severity}}).',
      link: '/admin/complaints/{{id}}',
    },
    {
      eventType: 'complaint.replied',
      audiences: ['COMPANY', 'PROFESSIONAL', 'VENDOR'],
      title: 'Reply on complaint {{complaintNo}}',
      body: '{{text}}',
      link: '/provider/complaints/{{id}}',
    },
    {
      eventType: 'complaint.updated',
      audiences: ['COMPANY', 'PROFESSIONAL', 'VENDOR'],
      title: 'Complaint {{complaintNo}} is {{status}}',
      body: '{{note}}',
      link: '/provider/complaints/{{id}}',
    },
    {
      eventType: 'invoice.issued',
      audiences: ['COMPANY'],
      title: 'Invoice {{invoiceNo}}: ₹{{amount}}',
      body: 'Due on {{dueDate}}. Pay online or record a bank transfer.',
      link: '/company/invoices/{{id}}',
      sms: 'BijliWala360: invoice {{invoiceNo}} for Rs {{amount}} is due on {{dueDate}}. Pay it in your portal.',
    },
    {
      eventType: 'invoice.due_soon',
      audiences: ['COMPANY'],
      title: 'Invoice {{invoiceNo}} is due on {{dueDate}}',
      body: '₹{{amount}} is outstanding.',
      link: '/company/invoices/{{id}}',
    },
    {
      eventType: 'invoice.overdue',
      audiences: ['COMPANY'],
      title: 'Invoice {{invoiceNo}} is overdue',
      body: '₹{{amount}} was due on {{dueDate}}.',
      link: '/company/invoices/{{id}}',
      sms: 'BijliWala360: invoice {{invoiceNo}} (Rs {{amount}}) was due on {{dueDate}} and is overdue.',
    },
    {
      eventType: 'payment.received',
      audiences: ['COMPANY'],
      title: 'Payment {{paymentNo}} received',
      body: 'Thank you: ₹{{amount}} has been received.',
      link: '/company/payments',
    },
    {
      eventType: 'payment.awaiting_verification',
      audiences: ['ADMIN'],
      title: 'Verify payment {{paymentNo}}',
      body: '{{company}} recorded ₹{{amount}}.',
      link: '/admin/payments?status=PENDING_VERIFICATION',
    },
    {
      eventType: 'payroll.paid',
      audiences: ['PROFESSIONAL', 'VENDOR'],
      title: 'Wages paid: ₹{{amount}}',
      body: '{{name}}, {{period}} (ref {{reference}}).',
      link: '/provider/earnings',
      sms: 'BijliWala360: wages of Rs {{amount}} for {{period}} have been paid (ref {{reference}}).',
    },
  ];
  return list.flatMap((t) =>
    t.audiences.flatMap((audience): NotificationTemplateInput[] => [
      {
        eventType: t.eventType,
        channel: 'IN_APP',
        locale: 'en',
        audience,
        isActive: true,
        inApp: {
          title: t.title,
          body: t.body,
          link:
            audience === 'COMPANY' && t.link.startsWith('/provider/complaints')
              ? t.link.replace('/provider/', '/company/')
              : audience === 'COMPANY' && t.link.startsWith('/provider/')
                ? '/company/assignments'
                : t.link,
        },
      },
      ...(t.sms && audience !== 'ADMIN'
        ? [
            {
              eventType: t.eventType,
              channel: 'SMS' as const,
              locale: 'en' as const,
              audience,
              isActive: true,
              sms: { body: t.sms },
            },
          ]
        : []),
    ]),
  );
}

/** Advertiser marketplace (SRS §17, Phase 8b): advertisers in-app (and SMS for payment), staff in-app. */
function advertisingTemplates(): NotificationTemplateInput[] {
  const list: Array<{
    eventType: string;
    audience: 'ADVERTISER' | 'ADMIN';
    title: string;
    body: string;
    link: string;
    sms?: string;
  }> = [
    {
      eventType: 'account.created',
      audience: 'ADVERTISER',
      title: 'Welcome to BijliWala360, {{name}}',
      body: 'Register your business to start advertising.',
      link: '/advertiser/profile',
    },
    {
      eventType: 'advertiser.registered',
      audience: 'ADMIN',
      title: 'New advertiser {{advertiserNo}}',
      body: '{{name}} registered and is waiting for approval.',
      link: '/admin/ads/advertisers/{{id}}',
    },
    {
      eventType: 'advertiser.approved',
      audience: 'ADVERTISER',
      title: 'Your advertiser account is approved',
      body: '{{name}} can now book placements and submit campaigns.',
      link: '/advertiser',
    },
    {
      eventType: 'advertiser.reactivated',
      audience: 'ADVERTISER',
      title: 'Your advertiser account is active again',
      body: '{{name}} can book placements and submit campaigns again.',
      link: '/advertiser',
    },
    {
      eventType: 'advertiser.rejected',
      audience: 'ADVERTISER',
      title: 'Advertiser registration not approved',
      body: 'Reason: {{reason}}. Update your profile to apply again.',
      link: '/advertiser/profile',
    },
    {
      eventType: 'advertiser.suspended',
      audience: 'ADVERTISER',
      title: 'Advertiser account suspended',
      body: 'Reason: {{reason}}. Contact support for help.',
      link: '/advertiser',
    },
    {
      eventType: 'ad_campaign.submitted',
      audience: 'ADMIN',
      title: 'Review campaign {{campaignNo}}',
      body: '{{advertiser}} submitted "{{name}}".',
      link: '/admin/ads/advertiser-campaigns/{{id}}',
    },
    {
      eventType: 'ad_campaign.approved',
      audience: 'ADVERTISER',
      title: 'Campaign {{campaignNo}} approved: pay ₹{{amount}}',
      body: 'Your placements are held until {{due}} UTC. Pay to schedule "{{name}}".',
      link: '/advertiser/campaigns/{{id}}',
      sms: 'BijliWala360: campaign {{campaignNo}} is approved. Pay Rs {{amount}} before {{due}} UTC to keep your placements.',
    },
    {
      eventType: 'ad_campaign.changes_required',
      audience: 'ADVERTISER',
      title: 'Changes needed on {{campaignNo}}',
      body: '{{reason}}',
      link: '/advertiser/campaigns/{{id}}',
    },
    {
      eventType: 'ad_campaign.rejected',
      audience: 'ADVERTISER',
      title: 'Campaign {{campaignNo}} not approved',
      body: 'Reason: {{reason}}',
      link: '/advertiser/campaigns/{{id}}',
    },
    {
      eventType: 'ad_campaign.lapsed',
      audience: 'ADVERTISER',
      title: 'Campaign {{campaignNo}} expired unpaid',
      body: 'Payment was not received in time, so the placements were released.',
      link: '/advertiser/campaigns/{{id}}',
    },
    {
      eventType: 'ad_campaign.scheduled',
      audience: 'ADVERTISER',
      title: 'Campaign {{campaignNo}} is scheduled',
      body: '"{{name}}" goes live on {{startDate}}.',
      link: '/advertiser/campaigns/{{id}}',
    },
    {
      eventType: 'ad_campaign.live',
      audience: 'ADVERTISER',
      title: 'Campaign {{campaignNo}} is live',
      body: '"{{name}}" is now showing on the website.',
      link: '/advertiser/campaigns/{{id}}',
    },
    {
      eventType: 'ad_campaign.paused',
      audience: 'ADVERTISER',
      title: 'Campaign {{campaignNo}} paused',
      body: 'Our team paused "{{name}}". {{reason}}',
      link: '/advertiser/campaigns/{{id}}',
    },
    {
      eventType: 'ad_campaign.resumed',
      audience: 'ADVERTISER',
      title: 'Campaign {{campaignNo}} resumed',
      body: '"{{name}}" is running again.',
      link: '/advertiser/campaigns/{{id}}',
    },
    {
      eventType: 'ad_campaign.stopped',
      audience: 'ADVERTISER',
      title: 'Campaign {{campaignNo}} stopped',
      body: 'Our team stopped "{{name}}". Reason: {{reason}}',
      link: '/advertiser/campaigns/{{id}}',
    },
    {
      eventType: 'ad_campaign.expired',
      audience: 'ADVERTISER',
      title: 'Campaign {{campaignNo}} has ended',
      body: '"{{name}}" finished on {{endDate}}. See how it performed.',
      link: '/advertiser/campaigns/{{id}}',
    },
    {
      eventType: 'ad_campaign.budget_exhausted',
      audience: 'ADVERTISER',
      title: 'Campaign {{campaignNo}} has spent its budget',
      body: '"{{name}}" stopped because the budget is used up.',
      link: '/advertiser/campaigns/{{id}}',
    },
    {
      eventType: 'ad_payment.received',
      audience: 'ADVERTISER',
      title: 'Payment {{paymentNo}} received',
      body: 'Thank you: ₹{{amount}} received. Your invoice is ready.',
      link: '/advertiser/campaigns/{{id}}',
      sms: 'BijliWala360: payment {{paymentNo}} of Rs {{amount}} received. Your campaign is scheduled.',
    },
    {
      eventType: 'ad_payment.needs_refund',
      audience: 'ADMIN',
      title: 'Refund advertiser payment {{paymentNo}}',
      body: '₹{{amount}} arrived for a campaign that can no longer run.',
      link: '/admin/ads/payments',
    },
    {
      eventType: 'ad_refund.processed',
      audience: 'ADVERTISER',
      title: 'Refund of ₹{{amount}} processed',
      body: 'For payment {{paymentNo}}. It reaches your account in a few working days.',
      link: '/advertiser/payments',
    },
  ];
  return list.flatMap((t): NotificationTemplateInput[] => [
    {
      eventType: t.eventType,
      channel: 'IN_APP',
      locale: 'en',
      audience: t.audience,
      isActive: true,
      inApp: { title: t.title, body: t.body, link: t.link },
    },
    ...(t.sms
      ? [
          {
            eventType: t.eventType,
            channel: 'SMS' as const,
            locale: 'en' as const,
            audience: t.audience,
            isActive: true,
            sms: { body: t.sms },
          },
        ]
      : []),
  ]);
}

export function toTemplateView(t: NotificationTemplateDoc): NotificationTemplateView {
  return {
    id: t._id.toHexString(),
    eventType: t.eventType,
    channel: t.channel,
    locale: t.locale,
    audience: t.audience,
    ...(t.whatsapp ? { whatsapp: t.whatsapp } : {}),
    ...(t.sms ? { sms: t.sms } : {}),
    ...(t.email ? { email: t.email } : {}),
    ...(t.inApp ? { inApp: t.inApp } : {}),
    isActive: t.isActive,
    variables: t.variables,
    version: t.version,
    ...(t.updatedAt ? { updatedAt: t.updatedAt.toISOString() } : {}),
  };
}

function variablesOf(t: NotificationTemplateInput): string[] {
  return templateVariables(
    t.sms?.body,
    t.email?.subject,
    t.email?.html,
    t.inApp?.title,
    t.inApp?.body,
    t.inApp?.link,
    ...(t.whatsapp?.paramOrder.map((p) => `{{${p}}}`) ?? []),
  );
}

/** Rendering never interprets HTML from data: values are escaped for the email channel. */
function escapeHtml(value: unknown): string {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );
}

export function renderMessage(
  t: Pick<NotificationTemplateDoc, 'channel' | 'sms' | 'email' | 'inApp' | 'whatsapp'>,
  data: Record<string, unknown>,
): RenderedMessage {
  switch (t.channel) {
    case 'IN_APP':
      return {
        title: renderTemplate(t.inApp?.title ?? '', data),
        body: renderTemplate(t.inApp?.body ?? '', data),
        ...(t.inApp?.link ? { link: renderTemplate(t.inApp.link, data) } : {}),
      };
    case 'SMS':
      return {
        body: renderTemplate(t.sms?.body ?? '', data),
        ...(t.sms?.dltTemplateId ? { dltTemplateId: t.sms.dltTemplateId } : {}),
      };
    case 'EMAIL': {
      const escaped = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, escapeHtml(v)]));
      return {
        subject: renderTemplate(t.email?.subject ?? '', data),
        html: renderTemplate(t.email?.html ?? '', escaped),
      };
    }
    case 'WHATSAPP':
      return {
        whatsapp: {
          templateName: t.whatsapp?.templateName ?? '',
          language: t.whatsapp?.language ?? 'en',
          params: (t.whatsapp?.paramOrder ?? []).map((p) => renderTemplate(`{{${p}}}`, data)),
        },
      };
  }
}

@Injectable()
export class TemplatesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TemplatesService.name);

  constructor(
    @InjectModel(NOTIFICATION_TEMPLATE_MODEL) private readonly templates: Model<NotificationTemplateDoc>,
    private readonly audit: AuditService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    for (const t of DEFAULT_TEMPLATES) {
      try {
        await this.templates.updateOne(
          { eventType: t.eventType, channel: t.channel, locale: t.locale, audience: t.audience },
          { $setOnInsert: { ...t, variables: variablesOf(t), version: 0 } },
          { upsert: true },
        );
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
      }
    }
    this.logger.log('Default notification templates ensured');
  }

  async find(
    eventType: string,
    channel: NotificationChannel,
    audience: UserType,
    locale = 'en',
  ): Promise<NotificationTemplateDoc | null> {
    return this.templates
      .findOne({ eventType, channel, audience, locale, isActive: true })
      .lean<NotificationTemplateDoc>()
      .exec();
  }

  async list(): Promise<NotificationTemplateView[]> {
    const docs = await this.templates
      .find()
      .sort({ eventType: 1, audience: 1, channel: 1 })
      .lean<NotificationTemplateDoc[]>()
      .exec();
    return docs.map(toTemplateView);
  }

  async get(id: string): Promise<NotificationTemplateDoc> {
    const doc = /^[a-f0-9]{24}$/i.test(id)
      ? await this.templates.findById(id).lean<NotificationTemplateDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Notification template', id);
    return doc;
  }

  async create(
    input: NotificationTemplateInput,
    actor: AuditActor,
    ctx?: AuditContext,
  ): Promise<NotificationTemplateView> {
    try {
      const [doc] = await this.templates.create([{ ...input, variables: variablesOf(input), version: 0 }]);
      const created = (doc as unknown as { toObject(): NotificationTemplateDoc }).toObject();
      await this.audit.record({
        actor,
        action: 'template.create',
        entityType: 'NotificationTemplate',
        entityId: created._id.toHexString(),
        after: input,
        context: ctx,
      });
      return toTemplateView(created);
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new DomainError(
          'TEMPLATE_DUPLICATE',
          'A template for this event, channel, audience and language already exists.',
        );
      }
      throw err;
    }
  }

  async update(
    id: string,
    input: NotificationTemplateInput,
    expectedVersion: number | undefined,
    actor: AuditActor,
    ctx?: AuditContext,
  ): Promise<NotificationTemplateView> {
    const before = await this.get(id);
    if (expectedVersion !== undefined && expectedVersion !== before.version) {
      throw new DomainError(
        'VERSION_MISMATCH',
        'This template was changed by someone else. Reload and retry.',
      );
    }
    const unset = Object.fromEntries(
      (['whatsapp', 'sms', 'email', 'inApp'] as const).filter((k) => !input[k]).map((k) => [k, 1]),
    );
    try {
      const doc = await this.templates
        .findOneAndUpdate(
          { _id: before._id, version: before.version },
          { $set: { ...input, variables: variablesOf(input) }, $unset: unset, $inc: { version: 1 } },
          { new: true },
        )
        .lean<NotificationTemplateDoc>()
        .exec();
      if (!doc)
        throw new DomainError(
          'VERSION_MISMATCH',
          'This template was changed by someone else. Reload and retry.',
        );
      await this.audit.record({
        actor,
        action: 'template.update',
        entityType: 'NotificationTemplate',
        entityId: id,
        before: toTemplateView(before),
        after: input,
        context: ctx,
      });
      return toTemplateView(doc);
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new DomainError(
          'TEMPLATE_DUPLICATE',
          'A template for this event, channel, audience and language already exists.',
        );
      }
      throw err;
    }
  }

  async preview(id: string, data: Record<string, unknown>): Promise<RenderedMessage> {
    return renderMessage(await this.get(id), data);
  }
}
