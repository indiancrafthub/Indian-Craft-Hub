import { redirect } from 'next/navigation'

/** Team & access now lives in the dashboard: Security → Users. */
export default function StaffPage() {
  redirect('/admin/collections/users')
}
