const standard = { reach: .2, diameter: .74, damage: 120 }
const giant = { reach: .3, diameter: .98, damage: 200 }

// Reach is measured from the bow in hull lengths, diameter in beams.
export function bowDrill({ templateId }: { templateId: string }) {
  if (templateId.endsWith('.bb.megadrill')) return giant
  if (templateId.endsWith('.bb.drill')) return standard
}
