import type { Block } from 'payload'

/**
 * "Form" block for the content editor. Stores only a reference, so editing the form updates every
 * page that uses it. Only published (or paused) forms can be picked.
 */
export const FormBlock: Block = {
  slug: 'formEmbed',
  interfaceName: 'FormEmbedBlock',
  labels: { singular: 'Form', plural: 'Forms' },
  fields: [
    {
      name: 'form',
      type: 'relationship',
      relationTo: 'forms',
      required: true,
      filterOptions: { status: { in: ['published', 'paused'] } },
      admin: { description: 'Published forms only. Manage forms in Forms → All forms.' },
    },
    { name: 'heading', label: 'Heading above the form (optional)', type: 'text', maxLength: 120 },
  ],
}
