// The report bodies (ReportBean.content) are XML. PublicReportDetail.refresh reads them with Flex's
// SimpleXMLDecoder (XMLUtil.createXMLDocument, ignoreWhite): an element becomes an object of its attributes and
// child elements, a child element repeated becomes an ArrayCollection (here an Array), an element holding only
// text becomes that text, and an empty element with no attributes becomes null. Values go through
// SimpleXMLDecoder.simpleType: "true"/"false" become Booleans, numbers become Numbers, except that numbers starting
// with "0" (and "-0") and ones ending in "E" stay strings, as Flex left them.

export type XObj = Record<string, any>;

export function simpleType(v: string): any {
  if (v === '') return v;
  const n = Number(v);
  if (isNaN(n) || v.charAt(0) === '0' || (v.charAt(0) === '-' && v.charAt(1) === '0') || v.charAt(v.length - 1) === 'E'){
    const lc = v.toLowerCase();
    if (lc === 'true') return true;
    if (lc === 'false') return false;
    return v;
  }
  return n;
}

function decode(el: Element): any {
  // ignoreWhite: whitespace-only text nodes are gone
  const kids = Array.from(el.childNodes).filter(n => !(n.nodeType === 3 && !/\S/.test(n.nodeValue ?? '')) && n.nodeType !== 8 && n.nodeType !== 7);
  let result: any = null, simple = false;
  if (kids.length === 1 && (kids[0].nodeType === 3 || kids[0].nodeType === 4)){
    simple = true; result = simpleType(kids[0].nodeValue ?? '');
  } else if (kids.length > 0){
    result = {};
    for (const k of kids){
      if (k.nodeType !== 1) continue;
      const name = (k as Element).localName, obj = decode(k as Element);
      const had = result[name];
      if (had != null){ if (Array.isArray(had)) had.push(obj); else result[name] = [had, obj]; }
      else result[name] = obj;
    }
  }
  for (const a of Array.from(el.attributes)){
    if (a.name === 'xmlns' || a.name.startsWith('xmlns:')) continue;
    if (result === null || result === undefined) result = {};
    // (a text element with attributes: ComplexString, its text as "value")
    if (simple){ result = { value: String(result) }; simple = false; }
    result[a.name] = simpleType(a.value);
  }
  return result;
}

// decodeXML(createXMLDocument(text)): the document's root as an object keyed by its own name
// ({ reportData: {...} }), or null when the text isn't XML.
export function decodeXml(text: string | null | undefined): XObj | null {
  if (!text) return null;
  const doc = new DOMParser().parseFromString(String(text), 'text/xml');
  const root = doc.documentElement;
  if (!root || root.nodeName === 'parsererror' || doc.getElementsByTagName('parsererror').length) return null;
  return { [root.localName]: decode(root) };
}

// "x is ArrayCollection": a repeated element.
export const isAC = (x: any): x is any[] => Array.isArray(x);
// The AS's "if (o.part is ArrayCollection) for each ... else if (o.part != null) one": the part as a list.
export function each(x: any): any[] { return x == null ? [] : isAC(x) ? Array.from(x) : [x]; }
// "o != null && o is Object ? o as ObjectProxy : o": both branches keep the value.
export const part = (x: any) => (x === undefined ? null : x);
