import {readFile} from 'node:fs/promises'
import {join} from 'node:path'

// Review builds only. The shared bundle is compiled from the Bankeiz checkout.
export const dynamic = 'force-dynamic'
export async function GET() {
  if (process.env.RECEIZ_APP_RECOVERY !== '1') return new Response(null,{status:404})
  const reader = await readFile(join(process.cwd(),'.test-build','receiz-recovery.mjs'))
  return new Response(new Uint8Array(reader), {headers:{
    'Content-Type':'text/javascript', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'
  }})
}
