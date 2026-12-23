import type { APIRoute } from "astro"
import logo from "../assets/logo.png?inline"

export const GET: APIRoute = () => {
  const png = Buffer.from(logo.split(",", 2)[1], "base64")
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  const header = Buffer.alloc(22)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(1, 4)
  header.writeUInt8(width >= 256 ? 0 : width, 6)
  header.writeUInt8(height >= 256 ? 0 : height, 7)
  header.writeUInt8(0, 8)
  header.writeUInt8(0, 9)
  header.writeUInt16LE(1, 10)
  header.writeUInt16LE(32, 12)
  header.writeUInt32LE(png.length, 14)
  header.writeUInt32LE(22, 18)
  return new Response(Buffer.concat([header, png]), {
    headers: { "Content-Type": "image/x-icon" }
  })
}
