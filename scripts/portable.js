import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'
await build({
  define: { 'import.meta.env.VITE_STORAGE': '"local"' },
  build: {
    assetsInlineLimit: 100000,
    outDir: 'dist/portable',
    modulePreload: false,
  },
})
const read = (path) => readFileSync('dist/portable/' + path, 'utf8')
let html = read('index.html')
  .replace(
    /<script [^>]*src="\/([^"]+)"[^>]*><\/script>/,
    (_, path) =>
      '<script type="module">' +
      read(path).replaceAll('</script', '<\\/script') +
      '</script>',
  )
  .replace(
    /<link [^>]*href="\/([^"]+.css)"[^>]*>/,
    (_, path) => '<style>' + read(path) + '</style>',
  )
  .replace(
    '<head>',
    `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">`,
  )
const licenses = [
  'react',
  'react-dom',
  'scheduler',
  '@fontsource-variable/inter',
  'lucide-react',
  'papaparse',
]
  .map(
    (name) =>
      name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'),
  )
  .join('\n')
writeFileSync(
  'dist/LeadForce.html',
  html + '\n<!--\n' + licenses.replaceAll('--', '- -') + '\n-->',
)
