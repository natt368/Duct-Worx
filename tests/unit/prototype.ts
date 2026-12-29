import { readFileSync } from 'node:fs';

/** Runs the pure parts of prototype.html so the port can be compared with it. */
export function prototype(): any {
  const s = readFileSync(new URL('../../prototype.html', import.meta.url), 'utf8').split('<script>')[1].split('</script>')[0];
  const cut = (a: string, b: string) => s.slice(s.indexOf(a), s.indexOf(b));
  const code =
    "const num=(v,d,a=-1e4,b=1e6)=>v!==''&&v!=null&&isFinite(v)?Math.min(b,Math.max(a,+v)):d;const D=(x1,y1,x2,y2)=>({x1,y1,x2,y2});" +
    cut('/* ---- fitting shop', 'const LIM=') + cut('/* sizing */', '/* state */') +
    cut('/* DXF R12', 'function zip') + ';return{make,std,size,dxf,calc,eq,fric,d3,TY}';
  return new Function(code)();
}
