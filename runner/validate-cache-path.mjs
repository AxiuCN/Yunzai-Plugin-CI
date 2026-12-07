import { resolveDataCachePath } from "./lib/cache-path.mjs"

try {
  const target = resolveDataCachePath({
    workspace: process.env.WORKSPACE || process.cwd(),
    pluginDir: process.env.PLUGIN_DIR || ".",
    dataPath: process.env.DATA_CACHE_PATH || "",
  })
  console.log(target)
} catch (error) {
  console.error(error?.message || error)
  process.exit(1)
}
