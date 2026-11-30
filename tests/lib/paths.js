// Where the tests look and write.
//   ROOT       the repo (the folder above tests/)
//   repo(arg)  the page folder to test: the argument if one is given, else ROOT
//   outDir(n)  tests/out/<n>/, made if missing (git-ignored)
//   fileUrl(f)   file:// address of a file (spaces, '#' and '?' in the path are escaped)
//   pageUrl(dir) file:// address of dir/index.html
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const repo = arg => path.resolve(arg || ROOT);
const outDir = name => {
  const d = path.join(ROOT, 'tests', 'out', name);
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const fileUrl = f => pathToFileURL(path.resolve(f)).href;
// AIP_ENGINE=flip (tests/run.js --engine flip): the page with the morph engine forced on, as
// a copy next to index.html (index.engine-flip.html, git-ignored) that sets
// window.__AIP_ENGINE before the page's scripts run (35-flip.js reads it first)
const ENGINE = process.env.AIP_ENGINE || '';
const pagePath = dir => {
  const src = path.join(dir, 'index.html');
  if (!ENGINE) return src;
  const dst = path.join(dir, `index.engine-${ENGINE}.html`);
  const html = fs.readFileSync(src, 'utf8').replace('<head>', `<head><script>window.__AIP_ENGINE=${JSON.stringify(ENGINE)}</script>`);
  if (!fs.existsSync(dst) || fs.readFileSync(dst, 'utf8') !== html) fs.writeFileSync(dst, html);
  return dst;
};
const pageUrl = dir => fileUrl(pagePath(dir));
module.exports = { ROOT, repo, outDir, fileUrl, pageUrl, pagePath, ENGINE };
