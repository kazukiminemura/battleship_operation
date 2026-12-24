import type { ReactNode } from 'react'

export function ProjectFork({ family, node }: { family: string; node: (index: number) => ReactNode }) {
  return <div className="sd-projects" data-family={family}>
    {node(0)}
    <div className="sd-project-fork">
      <div>{node(1)}{node(3)}</div>
      <div>{node(2)}{node(4)}</div>
    </div>
  </div>
}
