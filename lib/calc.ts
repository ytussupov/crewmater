/** Arithmetic for the agent. A model adds numbers by feel, this adds them exactly. No eval: only + - * / ^ % and brackets. */
export function calculate(src: string): number {
  const s = src.replace(/[\s\u00a0\u202f_]/g, '').replace(/,/g, '.').replace(/[×х]/g, '*').replace(/[÷:]/g, '/').replace(/[−–]/g, '-'); let i = 0, depth = 0;
  const bad = () => new Error('Не понял выражение. Пример: (8500*3 + 1500) * 0.9'), eat = (c: string) => s[i] === c && !!++i;
  const atom = (): number => {
    if (++depth > 60) throw bad(); let v: number;
    if (eat('-')) v = -power(); else if (eat('(')) { v = sum(); if (!eat(')')) throw bad(); } else { const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(s.slice(i)); if (!m) throw bad(); i += m[0].length; v = Number(m[0]); }
    while (s[i] === '%') { i++; v /= 100; } depth--; return v;
  };
  const power = (): number => { const a = atom(); return eat('^') ? a ** power() : a; };
  const mul = (): number => { let a = power(); for (;;) { if (eat('*')) a *= power(); else if (eat('/')) { const b = power(); if (!b) throw new Error('На ноль делить нельзя'); a /= b; } else return a; } };
  const sum = (): number => { let a = mul(); for (;;) { if (eat('+')) a += mul(); else if (eat('-')) a -= mul(); else return a; } };
  if (!s || s.length > 500) throw bad(); const v = sum(); if (i !== s.length || !Number.isFinite(v)) throw bad(); return Math.round(v * 1e6) / 1e6;
}
