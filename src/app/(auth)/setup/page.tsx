import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

/** Old setup links (/setup#t=…) still work: browsers keep the #fragment across this redirect. */
export default function SetupPage() {
  redirect('/auth/register')
}
