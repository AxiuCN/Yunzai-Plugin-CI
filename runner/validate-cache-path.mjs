import { dataCachePathString, resolveDataCachePath } from "./lib/cache-path.mjs"

try {
  const workspace = process.env.WORKSPACE || process.cwd()
  const pluginDir = process.env.PLUGIN_DIR || "."
  const dataPath = process.env.DATA_CACHE_PATH || ""
  const canonical = dataCachePathString({ pluginDir, dataPath })
  // 同时做一次真实路径校验：绝对路径与 .. 会被拒
  resolveDataCachePath({ workspace, pluginDir, dataPath })
  console.log(canonical)
} catch (error) {
  console.error(error?.message || error)
  process.exit(1)
}
