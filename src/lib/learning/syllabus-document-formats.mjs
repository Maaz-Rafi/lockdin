import { inflateRawSync } from 'node:zlib';

const officeTypes = {
  docx: ['word/document.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'],
  pptx: ['ppt/presentation.xml', 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'],
  xlsx: ['xl/workbook.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'],
};

function zipEntries(bytes) {
  const endLimit = Math.max(0, bytes.length - 65557);
  for (let end = bytes.length - 22; end >= endLimit; end--) {
    if (bytes.readUInt32LE(end) !== 0x06054b50 || end + 22 + bytes.readUInt16LE(end + 20) !== bytes.length) continue;
    const count = bytes.readUInt16LE(end + 10);
    let offset = bytes.readUInt32LE(end + 16);
    if (!count || count > 5000 || bytes.readUInt32LE(end + 4) !== 0 ||
        bytes.readUInt16LE(end + 8) !== count || offset + bytes.readUInt32LE(end + 12) !== end) return null;
    const entries = new Map();
    for (let index = 0; index < count; index++) {
      if (offset + 46 > end || bytes.readUInt32LE(offset) !== 0x02014b50) return null;
      const flags = bytes.readUInt16LE(offset + 8);
      const method = bytes.readUInt16LE(offset + 10);
      const size = bytes.readUInt32LE(offset + 20);
      const unpacked = bytes.readUInt32LE(offset + 24);
      const length = bytes.readUInt16LE(offset + 28);
      const next = offset + 46 + length + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
      const name = bytes.toString('utf8', offset + 46, offset + 46 + length);
      const local = bytes.readUInt32LE(offset + 42);
      if (!length || next > end || flags & 1 || ![0, 8].includes(method) ||
          local + 30 > end || bytes.readUInt32LE(local) !== 0x04034b50 ||
          bytes.readUInt16LE(local + 8) !== method || bytes.readUInt16LE(local + 26) !== length ||
          !bytes.subarray(local + 30, local + 30 + length).equals(bytes.subarray(offset + 46, offset + 46 + length)) ||
          entries.has(name) || /(?:^|\/)vbaProject\.bin$/i.test(name)) return null;
      const start = local + 30 + length + bytes.readUInt16LE(local + 28);
      if (start + size > end) return null;
      entries.set(name, { start, size, unpacked, method });
      offset = next;
    }
    return offset === end ? entries : null;
  }
  return null;
}

function zipText(bytes, entries, name, limit = 1024 * 1024) {
  const entry = entries.get(name);
  if (!entry || entry.unpacked > limit) return '';
  const data = bytes.subarray(entry.start, entry.start + entry.size);
  const result = entry.method === 0 ? data : inflateRawSync(data, { maxOutputLength: limit });
  return result.length === entry.unpacked ? result.toString('utf8') : '';
}

export function matchesSyllabusFormat(bytes, kind) {
  try {
    if (kind === 'pdf') {
      return /^%PDF-[12]\.\d/.test(bytes.toString('latin1', 0, 8)) &&
        /startxref\s+\d+\s+%%EOF\s*$/.test(bytes.subarray(-2048).toString('latin1'));
    }
    if (kind === 'txt') {
      const value = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return Boolean(value.trim()) && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
    }
    if (!officeTypes[kind] && kind !== 'odt') return false;
    const entries = zipEntries(bytes);
    if (!entries) return false;
    if (kind === 'odt') {
      return Boolean(entries.get('content.xml')?.unpacked && entries.has('META-INF/manifest.xml')) &&
        zipText(bytes, entries, 'mimetype') === 'application/vnd.oasis.opendocument.text';
    }
    const [part, type] = officeTypes[kind];
    const contentTypes = zipText(bytes, entries, '[Content_Types].xml');
    return Boolean(entries.get(part)?.unpacked && entries.has('_rels/.rels') &&
      !/macroEnabled|vbaProject/i.test(contentTypes) &&
      [...contentTypes.matchAll(/<(?:[\w.-]+:)?Override\b[^>]*>/g)].some(([tag]) =>
        (tag.includes(`PartName="/${part}"`) || tag.includes(`PartName='/${part}'`)) &&
        (tag.includes(`ContentType="${type}"`) || tag.includes(`ContentType='${type}'`))));
  } catch {
    return false;
  }
}

const parts = { docx: /^word\/document\.xml$/, pptx: /^ppt\/slides\/slide\d+\.xml$/, xlsx: /^xl\/sharedStrings\.xml$/, odt: /^content\.xml$/ };
const letters = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** The words of a Word, PowerPoint, Excel, ODT or text file, one paragraph per line. Empty when it cannot be read. */
export function syllabusText(bytes, kind) {
  try {
    if (kind === 'txt') return new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
    const entries = parts[kind] ? zipEntries(bytes) : null;
    if (!entries) return '';
    return [...entries.keys()]
      .filter((name) => parts[kind].test(name))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .map((name) => zipText(bytes, entries, name, 8 * 1024 * 1024))
      .join('\n')
      .replace(/<\/(?:w:p|a:p|si|text:p|text:h)>|<w:br\b[^>]*>/g, '\n')
      .replace(/<\/(?:w:tc|a:tc|table:table-cell)>|<w:tab\b[^>]*>/g, ' | ')
      .replace(/<[^>]*>/g, '')
      .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (_, dec, hex, name) =>
        name ? (letters[name] ?? ' ') : String.fromCodePoint(Math.min(0x10ffff, dec ? Number(dec) : parseInt(hex, 16))))
      .replace(/[ \t]+/g, ' ')
      .replace(/(?:\s*\n\s*)+/g, '\n')
      .trim();
  } catch {
    return '';
  }
}
