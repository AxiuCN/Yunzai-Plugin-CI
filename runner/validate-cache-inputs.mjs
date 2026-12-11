import { validateCacheInputs } from "./lib/cache-inputs.mjs"

try {
  const result = validateCacheInputs({
    key: process.env.DATA_CACHE_KEY || "",
    path: process.env.DATA_CACHE_PATH || "",
  })
  console.log(result.enabled ? "数据缓存已启用" : "未配置数据缓存")
} catch (error) {
  console.error(error?.message || error)
  process.exit(1)
}
