// A reader for the ActionScript 3 bytecode (ABC) inside a SWF's DoABC tags: the constant pool, the classes and the
// method bodies, and a walker over a body's instructions. Enough to read what compiled Flex code sets up, such as a
// style module's declarations (art/skinswf.ts), from the player's own files at run time.

export interface Multiname { kind: number; name: string | null; ns: string | null }
export interface MethodBody { method: number; code: Uint8Array }
export interface Instr { op: number; pos: number; args: number[] }

class Reader {
  pos = 0;
  constructor(readonly d: Uint8Array){}
  u8(){ return this.d[this.pos++]; }
  u16(){ const v = this.d[this.pos] | this.d[this.pos + 1] << 8; this.pos += 2; return v; }
  s24(){ let v = this.d[this.pos] | this.d[this.pos + 1] << 8 | this.d[this.pos + 2] << 16; this.pos += 3; if (v & 0x800000) v -= 0x1000000; return v; }
  u30(){ let v = 0, shift = 0; for (let i = 0; i < 5; i++){ const b = this.d[this.pos++]; v += (b & 0x7f) * 2 ** shift; shift += 7; if (!(b & 0x80)) break; } return v; }
  s32(){ const v = this.u30(); return v | 0; }
  d64(){ const v = new DataView(this.d.buffer, this.d.byteOffset + this.pos, 8).getFloat64(0, true); this.pos += 8; return v; }
  str(){ const n = this.u30(); const s = new TextDecoder().decode(this.d.subarray(this.pos, this.pos + n)); this.pos += n; return s; }
}

export class Abc {
  ints: number[] = [0]; uints: number[] = [0]; doubles: number[] = [NaN]; strings: (string | null)[] = [null];
  namespaces: (string | null)[] = [null];
  multinames: Multiname[] = [{ kind: 0, name: null, ns: null }];
  methodBodies = new Map<number, MethodBody>();
  // class name (with package) -> its static initialiser and instance constructor method indices
  classes: Array<{ name: string; superName: string; cinit: number; iinit: number }> = [];
  scripts: number[] = [];

  constructor(data: Uint8Array){
    const r = new Reader(data);
    r.u16(); r.u16();
    let n = r.u30(); for (let i = 1; i < n; i++) this.ints.push(r.s32());
    n = r.u30(); for (let i = 1; i < n; i++) this.uints.push(r.u30() >>> 0);
    n = r.u30(); for (let i = 1; i < n; i++) this.doubles.push(r.d64());
    n = r.u30(); for (let i = 1; i < n; i++) this.strings.push(r.str());
    n = r.u30(); for (let i = 1; i < n; i++){ r.u8(); this.namespaces.push(this.strings[r.u30()]); }
    n = r.u30(); for (let i = 1; i < n; i++){ const c = r.u30(); for (let j = 0; j < c; j++) r.u30(); }
    n = r.u30();
    for (let i = 1; i < n; i++){
      const kind = r.u8();
      let name: string | null = null, ns: string | null = null;
      switch (kind){
        case 0x07: case 0x0d: ns = this.namespaces[r.u30()]; name = this.strings[r.u30()]; break;
        case 0x0f: case 0x10: name = this.strings[r.u30()]; break;
        case 0x11: case 0x12: break;
        case 0x09: case 0x0e: name = this.strings[r.u30()]; r.u30(); break;
        case 0x1b: case 0x1c: r.u30(); break;
        case 0x1d: { const q = r.u30(); const c = r.u30(); for (let j = 0; j < c; j++) r.u30(); name = this.multinames[q]?.name ?? null; ns = this.multinames[q]?.ns ?? null; break; }
        default: throw new Error('ABC: unknown multiname kind ' + kind);
      }
      this.multinames.push({ kind, name, ns });
    }
    // methods
    n = r.u30();
    for (let i = 0; i < n; i++){
      const pc = r.u30(); r.u30(); for (let j = 0; j < pc; j++) r.u30(); r.u30();
      const flags = r.u8();
      if (flags & 0x08){ const oc = r.u30(); for (let j = 0; j < oc; j++){ r.u30(); r.u8(); } }
      if (flags & 0x80) for (let j = 0; j < pc; j++) r.u30();
    }
    // metadata
    n = r.u30(); for (let i = 0; i < n; i++){ r.u30(); const c = r.u30(); for (let j = 0; j < 2 * c; j++) r.u30(); }
    // instances, then classes
    const cc = r.u30();
    const inst: Array<{ name: string; superName: string; iinit: number }> = [];
    for (let i = 0; i < cc; i++){
      const mn = this.multinames[r.u30()], sup = this.multinames[r.u30()];
      const flags = r.u8(); if (flags & 0x08) r.u30();
      const ic = r.u30(); for (let j = 0; j < ic; j++) r.u30();
      const iinit = r.u30(); this.traits(r);
      inst.push({ name: (mn.ns ? mn.ns + '.' : '') + (mn.name ?? ''), superName: sup ? (sup.ns ? sup.ns + '.' : '') + (sup.name ?? '') : '', iinit });
    }
    for (let i = 0; i < cc; i++){ const cinit = r.u30(); this.traits(r); this.classes.push({ name: inst[i].name, superName: inst[i].superName, cinit, iinit: inst[i].iinit }); }
    n = r.u30(); for (let i = 0; i < n; i++){ this.scripts.push(r.u30()); this.traits(r); }
    n = r.u30();
    for (let i = 0; i < n; i++){
      const method = r.u30(); r.u30(); r.u30(); r.u30(); r.u30();
      const len = r.u30(); const code = data.subarray(r.pos, r.pos + len); r.pos += len;
      const ec = r.u30(); for (let j = 0; j < ec; j++){ r.u30(); r.u30(); r.u30(); r.u30(); r.u30(); }
      this.traits(r);
      this.methodBodies.set(method, { method, code });
    }
  }
  private traits(r: Reader){
    const n = r.u30();
    for (let i = 0; i < n; i++){
      r.u30(); const kind = r.u8(), t = kind & 0x0f;
      if (t === 0 || t === 6){ r.u30(); r.u30(); const v = r.u30(); if (v) r.u8(); }
      else { r.u30(); r.u30(); }
      if (kind & 0x40){ const m = r.u30(); for (let j = 0; j < m; j++) r.u30(); }
    }
  }
  name(i: number){ return this.multinames[i]?.name ?? null; }
  qname(i: number){ const m = this.multinames[i]; return m ? (m.ns ? m.ns + '.' : '') + (m.name ?? '') : ''; }

  // The instructions of a method body, in order.
  *instructions(body: MethodBody): Generator<Instr> {
    const r = new Reader(body.code);
    while (r.pos < body.code.length){
      const pos = r.pos, op = r.u8(), f = OPERANDS[op];
      if (f === undefined) return;          // an opcode this reader doesn't know: stop
      const args: number[] = [];
      for (const k of f){
        if (k === 'u') args.push(r.u30()); else if (k === 'b') args.push(r.u8()); else if (k === 's') args.push(r.s24());
        else if (k === 'L'){ args.push(r.s24()); const c = r.u30(); for (let j = 0; j <= c; j++) args.push(r.s24()); }
      }
      yield { op, pos, args };
    }
  }
}

// operand kinds per opcode: u = u30, b = u8, s = s24 offset, L = lookupswitch table
const OPERANDS: Record<number, string> = {};
const def = (ops: number[], f: string) => { for (const o of ops) OPERANDS[o] = f; };
def([0x01, 0x02, 0x03, 0x07, 0x09, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x21, 0x23, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x2b, 0x30, 0x47, 0x48, 0x57, 0x64, 0x70, 0x71, 0x72, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x81, 0x82, 0x83, 0x84, 0x85, 0x87, 0x88, 0x89, 0x90, 0x91, 0x93, 0x95, 0x96, 0x97, 0xa0, 0xa1, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xab, 0xac, 0xad, 0xae, 0xaf, 0xb0, 0xb1, 0xb3, 0xb4, 0xc0, 0xc1, 0xc4, 0xc5, 0xc6, 0xc7, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x50, 0x51, 0x52], '');
def([0x04, 0x05, 0x06, 0x08, 0x25, 0x2c, 0x2d, 0x2e, 0x2f, 0x31, 0x40, 0x41, 0x42, 0x49, 0x53, 0x55, 0x56, 0x58, 0x59, 0x5a, 0x5d, 0x5e, 0x5f, 0x60, 0x61, 0x62, 0x63, 0x66, 0x68, 0x6a, 0x6c, 0x6d, 0x6e, 0x6f, 0x80, 0x86, 0x92, 0x94, 0xb2, 0xc2, 0xc3, 0xf0, 0xf1, 0xf2], 'u');
def([0x43, 0x44, 0x45, 0x46, 0x4a, 0x4c, 0x4e, 0x4f, 0x32], 'uu');
def([0x24, 0x65], 'b');
def([0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1a], 's');
def([0x1b], 'L');
def([0xef], 'bubu');

export const OP = {
  pushbyte: 0x24, pushshort: 0x25, pushstring: 0x2c, pushint: 0x2d, pushuint: 0x2e, pushdouble: 0x2f, pushtrue: 0x26, pushfalse: 0x27,
  pushnull: 0x20, pushundefined: 0x21, pushnan: 0x28, getlex: 0x60, findpropstrict: 0x5d, findproperty: 0x5e, getproperty: 0x66,
  setproperty: 0x61, initproperty: 0x68, callproperty: 0x46, callpropvoid: 0x4f, constructprop: 0x4a, newfunction: 0x40, newarray: 0x56,
  getlocal0: 0xd0, negate: 0x90, convert_d: 0x75, coerce_s: 0x85, returnvoid: 0x47,
};

// Every DoABC block in a SWF's tags (DoABC2 = 82 has flags and a name first; DoABC = 72 doesn't).
export function abcBlocks(tags: Array<{ code: number; data: Uint8Array }>): Abc[] {
  const out: Abc[] = [];
  for (const t of tags){
    if (t.code !== 82 && t.code !== 72) continue;
    let p = 0;
    if (t.code === 82){ p = 4; while (p < t.data.length && t.data[p] !== 0) p++; p++; }
    try { out.push(new Abc(t.data.subarray(p))); } catch (e){ console.warn('ABC block not read:', e); }
  }
  return out;
}
