// The parts of opentype.js the client uses (building a font from glyph outlines).
declare module 'opentype.js' {
  export class Path { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; quadraticCurveTo(x1: number, y1: number, x: number, y: number): void; close(): void }
  export class Glyph { constructor(o: { name: string; unicode?: number; unicodes?: number[]; advanceWidth: number; path: Path }) }
  export class Font {
    constructor(o: { familyName: string; styleName: string; unitsPerEm: number; ascender: number; descender: number; glyphs: Glyph[] });
    toArrayBuffer(): ArrayBuffer;
  }
}
