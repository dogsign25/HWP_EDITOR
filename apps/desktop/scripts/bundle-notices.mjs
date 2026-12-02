// Keep notice paths intact so upstream cross-references work in the offline bundle.
import { cp, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const packages = ['@rhwp/core', 'fflate', 'react', 'react-dom', 'scheduler', 'xmlchars'];
for (const name of packages) {
  const base = join('node_modules', name);
  const dest = join('dist/licenses', name);
  await mkdir(dest, { recursive: true });
  const notices = (await readdir(base)).filter(f => /^(licen[cs]e|notice)([. -]|$)/i.test(f));
  if (!notices.length) throw new Error(`라이선스 파일을 찾을 수 없습니다: ${name}`);
  for (const file of notices) await cp(join(base, file), join(dest, file));
}
await cp('node_modules/@rhwp/core/notices', 'dist/licenses/@rhwp/core/notices', { recursive: true });

// saxes@6.0.0 npm omits the license present at the upstream v6.0.0 tag.
await cp('licenses/saxes', 'dist/licenses/saxes', { recursive: true });
