import { prisma } from '@/lib/db'

const APPROVER_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SALES_MANAGER']

export async function resolveApprovalManager(input: {
  managerEmail: string
  organizationId: string
  blockedEmails?: string[]
}): Promise<{ id: string; email: string; name: string | null }> {
  const email = input.managerEmail.trim()
  const blocked = new Set((input.blockedEmails ?? []).filter(Boolean).map((value) => value.toLowerCase()))
  if (blocked.has(email.toLowerCase())) {
    throw new Error('Manager email cannot be the sender or quotation creator.')
  }

  const user = await prisma.user.findFirst({
    where: {
      email: { equals: email, mode: 'insensitive' },
    },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      organizationId: true,
      roles: { include: { role: { select: { name: true } } } },
    },
  })

  const allowed =
    user != null &&
    user.status === 'ACTIVE' &&
    user.organizationId === input.organizationId &&
    user.roles.some(({ role }) => APPROVER_ROLES.includes(role.name))

  if (!allowed) {
    throw new Error('Manager must be an active user of your organization with a manager role.')
  }

  return { id: user.id, email: user.email, name: user.name }
}