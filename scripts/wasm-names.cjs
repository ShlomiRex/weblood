const fs = require('fs');
const b = fs.readFileSync(process.argv[2] || 'host/web/wl.wasm');
function leb(buf, i) { let r = 0, s = 0, x = 0; do { x = buf[i++]; r |= (x % 128) << s; s += 7; } while (x >= 128); return [r, i]; }
let p = 8; const names = {};
while (p < b.length) {
  const id = b[p++]; const [len, q] = leb(b, p);
  if (id === 0) {
    let [nlen, r] = leb(b, q); const nm = b.slice(r, r + nlen).toString(); r += nlen;
    if (nm === 'name') {
      const [sub, i2] = leb(b, r);
      if (sub === 1) {
        const [n, j0] = leb(b, i2); let j = j0;
        for (let k = 0; k < n; k++) {
          const [idx, j2] = leb(b, j); const [nl, j3] = leb(b, j2);
          names[idx] = b.slice(j3, j3 + nl).toString(); j = j3 + nl;
        }
      }
    }
  }
  p = q + len;
}
console.log('named fns:', Object.keys(names).length);
for (const i of [4, 10, 38, 50]) console.log(i, '->', names[i] || '(no name)');
console.log(Object.keys(names).map(k => k + ':' + names[k]).slice(0, 40).join(' | '));
