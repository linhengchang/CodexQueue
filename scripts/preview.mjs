import { build } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';

const {output} = await build({
  define: { 'import.meta.env.VITE_PREVIEW': 'true', 'import.meta.env.VITE_BOOTSTRAP': JSON.stringify(process.argv.includes('--bootstrap')) },
  build: { write: false, cssCodeSplit: false, rollupOptions: { output: { inlineDynamicImports: true } } }
});
const js = output.find(x => x.type === 'chunk' && x.isEntry).code;
const css = output.find(x => x.fileName.endsWith('.css')).source;
const html = output.find(x => x.fileName === 'index.html').source
  .replace(/<link [^>]*stylesheet[^>]*>/, () => '<style>' + css + '</style>')
  .replace(/<script [^>]*src=[^>]*><\/script>/, () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>');
if (!html.includes('<style>') || !html.includes('<script type="module">') || html.includes('/api/events')) throw Error('Unexpected preview bundle');
await mkdir('release/preview', { recursive: true });
await writeFile('release/preview/index.html', html);
