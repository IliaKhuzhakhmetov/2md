import { build, context } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const watch = process.argv.includes('--watch');
await mkdir('dist', { recursive: true });
// Embed font files at build time: the plugin keeps networkAccess = none.
async function bundledFonts() {
  const styles = [];
  for (const family of ['geist', 'geist-mono']) {
    const root = `node_modules/@fontsource-variable/${family}`;
    let css = await readFile(`${root}/index.css`, 'utf8');
    for (const match of [...css.matchAll(/url\(\.\/([^\)]+)\)/g)]) {
      const data = await readFile(`${root}/${match[1]}`);
      css = css.replace(match[0], `url(data:font/woff2;base64,${data.toString('base64')})`);
    }
    styles.push(css);
  }
  return styles.join('\n');
}
const fontStyles = await bundledFonts();
const notices = (
  await Promise.all(
    [
      'docs/third-party-notices.txt',
      'node_modules/@fontsource-variable/geist/LICENSE',
      'node_modules/@fontsource-variable/geist-mono/LICENSE',
      'node_modules/fflate/LICENSE',
    ].map((file) => readFile(file, 'utf8')),
  )
).join('\n\n');
const ui = {
  entryPoints: ['src/ui.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  write: false,
  plugins: [
    {
      name: 'html',
      setup(build) {
        build.onEnd(async (result) => {
          if (result.errors.length) return;
          const html = await readFile('src/ui.html', 'utf8');
          await writeFile(
            'dist/ui.html',
            html
              .replace(
                '<!-- THIRD_PARTY_NOTICES -->',
                () => `<!--\n${notices.replace(/--/g, '—')}\n-->`,
              )
              .replace('/* FONT_STYLES */', () => fontStyles)
              .replace('/* UI_SCRIPT */', () =>
                result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'),
              ),
          );
        });
      },
    },
  ],
};
const main = {
  entryPoints: ['src/main.ts'],
  bundle: true,
  outfile: 'dist/code.js',
  format: 'iife',
  target: 'es2017',
};
if (watch) {
  const { watch: watchFiles } = await import('node:fs');
  const contexts = await Promise.all([context(main), context(ui)]);
  await Promise.all(contexts.map((c) => c.watch()));
  watchFiles('src/ui.html', () => contexts[1].rebuild());
  console.log('Watching src/…');
} else {
  await Promise.all([build(main), build(ui)]);
  console.log('Built dist/code.js and dist/ui.html');
}
