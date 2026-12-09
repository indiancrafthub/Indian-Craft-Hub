/** Fixed product credit: always "© <current year> Indian Craft Hub", linking to indiancrafthub.com. */
export const CREDIT_NAME = 'Indian Craft Hub'
export const CREDIT_URL = 'https://indiancrafthub.com/'

export function Credit({ className, linkClassName }: { className?: string; linkClassName?: string }) {
  return (
    <p className={className}>
      © {new Date().getFullYear()}{' '}
      <a href={CREDIT_URL} target="_blank" rel="noopener" className={linkClassName}>
        {CREDIT_NAME}
      </a>
    </p>
  )
}
