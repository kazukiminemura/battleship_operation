const strides = { positions: 3, normals: 3, uv: 2, indices: 1 }
type Surface = Partial<Record<keyof typeof strides, number[]>>

// Fleet kits use five decimal places, Hayate uses integer millimetres.
// Store each axis separately so repeated edges and normals compress well.
export function transformMesh(model: object, direction: 'pack' | 'unpack'): void {
  const parts = 'parts' in model ? model.parts : model
  const precision = 'parts' in model ? 100_000 : 1
  for (const surfaces of Object.values(parts as Record<string, Surface[]>)) {
    for (const surface of surfaces) {
      for (const key of Object.keys(strides) as (keyof typeof strides)[]) {
        const input = surface[key]
        if (!input) continue
        surface[key] = convert(input, strides[key], key === 'indices' ? 1 : precision, direction)
      }
    }
  }
}

function convert(input: number[], stride: number, scale: number, direction: 'pack' | 'unpack') {
  const output: number[] = []
  let cursor = 0
  for (let axis = 0; axis < stride; axis++) {
    let previous = 0
    for (let i = axis; i < input.length; i += stride) {
      if (direction === 'pack') {
        const value = Math.round(input[i]! * scale)
        if (value / scale !== input[i]) throw new Error('Unsupported mesh precision')
        output[cursor++] = value - previous
        previous = value
      } else {
        previous += input[cursor++]!
        output[i] = previous / scale
      }
    }
  }
  return output
}

export async function loadMesh<T>(asset: unknown, name: string): Promise<T> {
  if (!asset) throw new Error(`Unknown model: ${name}`)
  if (typeof asset !== 'string') return asset as T
  const response = await fetch(asset)
  if (!response.ok || !response.body) throw new Error(`${name}: HTTP ${response.status}`)
  const data = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json()
  transformMesh(data, 'unpack')
  return data
}
