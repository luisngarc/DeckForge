/** The package format uses only integer and length-delimited fields for media and note kinds. */
export function protoFields(bytes: Uint8Array) {
  const fields: Array<{ id: number; value: number | Uint8Array }> = []
  let offset = 0
  function uint() {
    let n = 0
    for (let shift = 0; shift < 70 && offset < bytes.length; shift += 7) {
      const byte = bytes[offset++]
      n += (byte & 127) * 2 ** shift
      if (!(byte & 128)) return n
    }
    throw new Error('Invalid protobuf integer.')
  }
  while (offset < bytes.length) {
    const tag = uint(),
      id = Math.floor(tag / 8),
      wire = tag % 8
    if (!id) throw new Error('Invalid protobuf field.')
    if (wire === 0) fields.push({ id, value: uint() })
    else if (wire === 2) {
      const length = uint()
      if (length > bytes.length - offset) throw new Error('Invalid protobuf length.')
      fields.push({ id, value: bytes.subarray(offset, offset + length) })
      offset += length
    } else if (wire === 1 || wire === 5) offset += wire === 1 ? 8 : 4
    else throw new Error('Unsupported protobuf field.')
    if (offset > bytes.length) throw new Error('Incomplete protobuf message.')
  }
  return fields
}
export function mediaManifest(bytes: Uint8Array) {
  const entries = protoFields(bytes).filter((field) => field.id === 1)
  return entries.map((entry, i) => {
    if (!(entry.value instanceof Uint8Array)) throw new Error('Invalid media entry.')
    const parts = protoFields(entry.value)
    const name = parts.find((f) => f.id === 1)?.value,
      size = parts.find((f) => f.id === 2)?.value ?? 0
    const index = parts.find((f) => f.id === 255)?.value ?? i
    if (!(name instanceof Uint8Array) || typeof size !== 'number' || typeof index !== 'number')
      throw new Error('Invalid media metadata.')
    return { index: String(index), name: new TextDecoder('utf-8', { fatal: true }).decode(name), size }
  })
}
