// The app takes no payment (decided 2026-12-29): paid entries happen on the
// web, through the organiser. This fails if a checkout, a payment call or the
// WebView that hosted Razorpay ever comes back into the app.
import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';

const ROOT = join(__dirname, '..');
const NEEDLES = ['checkout.razorpay.com', '/payments/create-order', '/payments/verify', 'react-native-webview'];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    if (d.isDirectory()) return sources(p);
    return /\.tsx?$/.test(d.name) ? [p] : [];
  });
}

describe('no payment inside the app', () => {
  it('no source file starts or confirms a payment', () => {
    const hits = sources(join(ROOT, 'src')).flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return NEEDLES.filter((n) => text.includes(n)).map((n) => `${relative(ROOT, file)}: ${n}`);
    });
    expect(hits).toEqual([]);
  });

  it('ships no WebView or Razorpay package', () => {
    const deps = Object.keys(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).dependencies ?? {});
    expect(deps.filter((d) => d === 'react-native-webview' || /razorpay/i.test(d))).toEqual([]);
  });
});
