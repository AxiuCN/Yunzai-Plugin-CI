import fs from "node:fs"
import { parsePlatforms } from "./lib/platforms.mjs"

try {
  const result = parsePlatforms(process.env.PLATFORMS)
  const lines = [
    `platforms=${JSON.stringify(result.platforms)}`,
    `reduced=${result.reduced}`,
    `extended=${result.extended}`,
    `label=${result.label}`,
  ]
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, lines.join("\n") + "\n")
  console.log(lines.join("\n"))
} catch (error) {
  console.error(error?.message || error)
  process.exit(1)
}
