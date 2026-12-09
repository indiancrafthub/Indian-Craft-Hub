/** Starter content for new forms. Applied once, when a form is created with no fields. */

type Row = Record<string, unknown>

const f = (type: string, label: string, key: string, extra: Row = {}): Row => ({
  type,
  label,
  key,
  required: false,
  width: 'full',
  ...extra,
})

export const TEMPLATES = [
  { label: 'Contact form', value: 'contact' },
  { label: 'Product / general enquiry', value: 'enquiry' },
  { label: 'Newsletter subscription', value: 'newsletter' },
  { label: 'Blank form', value: 'blank' },
] as const
export type TemplateKey = (typeof TEMPLATES)[number]['value']

const ACK_SIGNATURE = 'Warm regards,\nThe {{site_name}} team'

export function templateData(template: TemplateKey): Row {
  switch (template) {
    case 'contact':
      return {
        formType: 'contact',
        fields: [
          f('text', 'Your name', 'name', { required: true, width: 'half', maxLength: 120 }),
          f('email', 'Email address', 'email', { required: true, width: 'half' }),
          f('tel', 'Phone (optional)', 'phone', { width: 'half' }),
          f('text', 'Subject', 'subject', { required: true, width: 'half', maxLength: 150 }),
          f('textarea', 'Message', 'message', { required: true, maxLength: 5000 }),
          f('submit', 'Send message', 'submit'),
        ],
        notification: {
          enabled: true,
          subject: 'New message from {{name}}: {{subject}}',
          body: 'You have a new message from the {{form_name}} form.\n\n{{all_fields}}\n\nPage: {{page_url}}\nReference: {{submission_ref}}',
        },
        acknowledgement: {
          enabled: true,
          emailField: 'email',
          subject: 'We received your message ({{submission_ref}})',
          body: 'Hi {{name}},\n\nThank you for writing to us. We have received your message about "{{subject}}" and will reply soon.\n\nYour reference is {{submission_ref}} (sent on {{submission_date}}).',
          signature: ACK_SIGNATURE,
        },
      }
    case 'enquiry':
      return {
        formType: 'enquiry',
        fields: [
          f('text', 'Your name', 'name', { required: true, width: 'half', maxLength: 120 }),
          f('email', 'Email address', 'email', { required: true, width: 'half' }),
          f('tel', 'Phone / WhatsApp', 'phone', { width: 'half' }),
          f('select', 'Enquiry type', 'enquiry_type', {
            required: true,
            width: 'half',
            choices: [
              { label: 'Retail purchase', value: 'retail' },
              { label: 'Wholesale', value: 'wholesale' },
              { label: 'Custom order', value: 'custom' },
              { label: 'Other', value: 'other' },
            ],
          }),
          f('text', 'Company name', 'company_name', {
            required: true,
            width: 'half',
            showLogic: 'all',
            rules: [{ field: 'enquiry_type', operator: 'equals', value: 'wholesale' }],
          }),
          f('text', 'Product or reference', 'product', { width: 'half', maxLength: 200 }),
          f('number', 'Quantity', 'quantity', { width: 'half', min: '1', max: '100000' }),
          f('textarea', 'Message', 'message', { required: true, maxLength: 5000 }),
          f('hidden', 'Page title', 'page_title', { hiddenSource: 'page_title' }),
          f('submit', 'Send enquiry', 'submit'),
        ],
        notification: {
          enabled: true,
          subject: 'New {{enquiry_type}} enquiry from {{name}}',
          body: 'New enquiry via {{form_name}}.\n\n{{all_fields}}\n\nPage: {{page_url}}\nReference: {{submission_ref}}',
        },
        acknowledgement: {
          enabled: true,
          emailField: 'email',
          subject: 'Thank you for your enquiry ({{submission_ref}})',
          body: 'Hi {{name}},\n\nThank you for your enquiry. Our team will get back to you shortly.\n\nYour reference is {{submission_ref}}.',
          signature: ACK_SIGNATURE,
        },
      }
    case 'newsletter':
      return {
        formType: 'newsletter',
        fields: [
          f('email', 'Email address', 'email', { required: true, width: 'half' }),
          f('text', 'First name (optional)', 'first_name', { width: 'half', maxLength: 80 }),
          f('consent', 'Consent', 'consent', {
            required: true,
            consentText: 'Yes, I would like to receive the newsletter. I can unsubscribe at any time.',
          }),
          f('submit', 'Subscribe', 'submit'),
        ],
        notification: { enabled: false, subject: 'New newsletter sign-up', body: '{{all_fields}}' },
        acknowledgement: { enabled: false, emailField: 'email', subject: '', body: '', signature: '' },
        messages: {
          success: 'Thank you! Please check your inbox and click the link to confirm your subscription.',
        },
        newsletter: {
          list: 'main',
          consentVersion: 'v1',
          confirmSubject: 'Please confirm your subscription to {{site_name}}',
          confirmBody: 'Hi {{first_name}},\n\nPlease confirm that you want to receive the {{site_name}} newsletter by opening this link:\n\n{{confirm_url}}\n\nThe link expires in 48 hours. If you did not sign up, ignore this email.',
          welcomeEnabled: true,
          welcomeSubject: 'Welcome to the {{site_name}} newsletter',
          welcomeBody: 'Hi {{first_name}},\n\nYour subscription is confirmed. Thank you for joining us!',
        },
      }
    default:
      return {
        formType: 'custom',
        fields: [f('submit', 'Submit', 'submit')],
        notification: { enabled: true, subject: 'New submission: {{form_name}}', body: '{{all_fields}}\n\nReference: {{submission_ref}}' },
        acknowledgement: { enabled: false },
      }
  }
}
