import { build } from 'vite'
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined }
await build({ mode: arg('--mode') ?? 'production', build: { outDir: arg('--outDir') ?? 'dist', chunkSizeWarningLimit: 900 } })
// Avec certaines versions de Node, une extension garde le programme ouvert une fois
// la compilation terminée : on quitte explicitement, tout est déjà écrit.
process.exit(0)
