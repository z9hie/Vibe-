import { copyFile, mkdir } from 'node:fs/promises';

const output = new URL('./dist/', import.meta.url);
await mkdir(output, { recursive: true });
// Only public files belong in the assets upload, never server code or secrets.
const files = [
  'index.html', 'styles.css', 'app.js', 'reviews.js',
  'favicon.svg', 'vibeplayer.png', 'robots.txt', '_headers',
];
await Promise.all(files.map((file) =>
  copyFile(new URL(file, import.meta.url), new URL(file, output)),
));
console.log(`Prepared ${files.length} public files in website/dist.`);
