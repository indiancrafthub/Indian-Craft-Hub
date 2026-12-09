import type { Access } from 'payload'

export { isManager, isOwner, isPublisher, isStaff, nobody } from '../auth/roles'

export const anyone: Access = () => true
