const fs = require('fs');
const dir = 'src/modules/fa-sr/components/';
const inv = ['diamond-inventory-workbench.tsx','platinum-inventory-workbench.tsx','gold-inventory-workbench.tsx'];
const adj = ['diamond-adjustment-workbench.tsx','platinum-adjustment-workbench.tsx','gold-adjustment-workbench.tsx'];

let fails = [];
const rep = (s, file, from, to, min) => {
  const n = s.split(from).length - 1;
  if (n < min) { fails.push(`${file}: expected >=${min}x "${from.slice(0,50)}", got ${n}`); return s; }
  return s.split(from).join(to);
};

for (const f of inv) {
  let s = fs.readFileSync(dir + f, 'utf8');
  s = rep(s, f, 'group-hover:bg-muted/60', 'group-hover:bg-muted', 3);
  s = rep(s, f,
    'const rowBg = transferred || deleted ? "bg-slate-50 dark:bg-slate-800/40" : selected ? "bg-blue-50/70 dark:bg-blue-500/10" : "";',
    'const rowBg = transferred || deleted ? "bg-slate-50 dark:bg-slate-800/40" : selected ? "bg-blue-50/70 dark:bg-blue-500/10" : "";\n              const stickyBg = transferred || deleted ? "bg-slate-100 dark:bg-slate-800" : selected ? "bg-blue-50 dark:bg-blue-950" : "";',
    1);
  s = rep(s, f, 'cn(CHECK_CELL, rowBg || "bg-background")', 'cn(CHECK_CELL, stickyBg)', 1);
  s = rep(s, f, 'cn(ITEM_CODE_CELL, rowBg || "bg-background")', 'cn(ITEM_CODE_CELL, stickyBg)', 1);
  s = rep(s, f, 'cn(ACTIONS_STICKY_CELL, transferred && "!bg-slate-50 dark:!bg-slate-800/40")', 'cn(ACTIONS_STICKY_CELL, stickyBg)', 1);
  fs.writeFileSync(dir + f, s);
  console.log('patched', f);
}

for (const f of adj) {
  let s = fs.readFileSync(dir + f, 'utf8');
  s = rep(s, f, 'group-hover:bg-muted/60', 'group-hover:bg-muted', 1);
  fs.writeFileSync(dir + f, s);
  console.log('patched', f);
}

if (fails.length) { console.log('FAILURES:'); fails.forEach(x => console.log(' ', x)); process.exit(1); }
console.log('all ok');
