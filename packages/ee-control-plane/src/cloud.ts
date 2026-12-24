import type { ControlPlaneExtension, ControlPlaneExtensionContext } from '@agentconnect.md/control-plane/extension-api'
import { z } from 'zod'

const entitlement = z.object({
  sourceId: z.uuid(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  features: z.array(z.string())
})

// Only an explicit, current grant can enable an area for this organization.
export function cloud({ prisma, clock }: ControlPlaneExtensionContext): ControlPlaneExtension {
  return {
    async capabilities(orgId) {
      const policy = await prisma.orgSessionPolicy.findUnique({
        where: { orgId },
        select: { entitlement: true, features: true }
      })
      const grant = entitlement.safeParse(policy?.entitlement)
      const now = clock.now()
      if (!grant.success || now < Date.parse(grant.data.startsAt) || now >= Date.parse(grant.data.endsAt)) return {}
      const included = new Set(Array.isArray(policy?.features) ? policy.features : [])
      return Object.fromEntries(grant.data.features.filter((f) => included.has(f)).map((f) => [f, 'active']))
    },
    async sourceUsage(sourceId, from, until) {
      const rows = await prisma.sessionSourceDay.findMany({
        where: { sourceId, day: { gte: new Date(from), lt: new Date(until) } },
        orderBy: { day: 'asc' }
      })
      return rows.map((row) => ({ day: row.day.toISOString().slice(0, 10), used: row.used }))
    }
  }
}
