import type { Metadata } from 'next'

import { OwnerSetup } from './OwnerSetup'

export const metadata: Metadata = { title: 'Set up the owner account' }
export const dynamic = 'force-dynamic'

export default function SetupPage() {
  return <OwnerSetup />
}
