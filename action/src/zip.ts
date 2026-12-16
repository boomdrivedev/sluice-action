// The zip archive an artifact of the workflow run is kept as, written and
// read with node:zlib alone: a writer of deflated entries with their
// CRC-32, and a reader of stored and deflated entries. The reader refuses
// an entry whose path is absolute or climbs out of its folder with .., so
// an artifact never writes outside the folder it is unzipped into.

import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";
import { join } from "node:path";
import { accept, type Checked, refuse } from "./checked.ts";
import type { System } from "./system.ts";

/** One file of an archive: its path under the archive's root, and its bytes. */
export interface Entry {
  readonly name: string;
  readonly bytes: Uint8Array;
}

const localSignature = 0x04034b50;
const centralSignature = 0x02014b50;
const endSignature = 0x06054b50;
// Each name is UTF-8 (general purpose flag bit 11).
const utf8 = 0x0800;
// 1980-01-01 00:00, the first time a zip can hold: every entry has it, so
// one folder makes one archive.
const dosTime = 0;
const dosDate = (0 << 9) | (1 << 5) | 1;

/** An archive of deflated entries, in the order given. */
export function writeZip(entries: readonly Entry[]): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = deflateRawSync(entry.bytes);
    const crc = crc32(entry.bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(localSignature, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(utf8, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(entry.bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(centralSignature, 0);
    // Made by Unix (3), zip 2.0.
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(utf8, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(entry.bytes.length, 24);
    central.writeUInt16LE(name.length, 28);
    // A regular file, mode 0644.
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(endSignature, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, end]));
}

/** Whether an entry's path stays within the folder it is unzipped into. */
function staysWithin(name: string): boolean {
  if (name === "" || name.startsWith("/") || name.startsWith("\\")) return false;
  if (/^[A-Za-z]:/.test(name)) return false;
  return !name.split(/[/\\]/).some((part) => part === "..");
}

/** The files of an archive, refusing what this reader does not read and any path that leaves its folder. */
export function readZip(bytes: Uint8Array): Checked<Entry[]> {
  const zip = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let at = zip.length - 22; at >= 0 && at >= zip.length - 22 - 0xffff; at -= 1) {
    if (zip.readUInt32LE(at) === endSignature) {
      end = at;
      break;
    }
  }
  if (end < 0) return refuse("the archive is not a zip: it holds no end of central directory");
  const count = zip.readUInt16LE(end + 10);
  const size = zip.readUInt32LE(end + 12);
  let at = zip.readUInt32LE(end + 16);
  if (count === 0xffff || size === 0xffffffff || at === 0xffffffff || at + size > end) {
    return refuse(
      "the archive's central directory is not one this reader reads, or lies past its end",
    );
  }
  const entries: Entry[] = [];
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > end || zip.readUInt32LE(at) !== centralSignature) {
      return refuse(`the archive's central directory is cut short at its entry ${index + 1}`);
    }
    const flags = zip.readUInt16LE(at + 8);
    const method = zip.readUInt16LE(at + 10);
    const crc = zip.readUInt32LE(at + 16);
    const packed = zip.readUInt32LE(at + 20);
    const length = zip.readUInt32LE(at + 24);
    const nameLength = zip.readUInt16LE(at + 28);
    const extraLength = zip.readUInt16LE(at + 30);
    const commentLength = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    at += 46 + nameLength + extraLength + commentLength;
    if (!staysWithin(name)) {
      return refuse(
        `the archive's entry ${JSON.stringify(name)} is absolute or climbs out of its folder, so nothing is unzipped`,
      );
    }
    if (name.endsWith("/")) continue;
    if ((flags & 1) !== 0) return refuse(`the archive's entry ${name} is encrypted`);
    if (method !== 0 && method !== 8) {
      return refuse(
        `the archive's entry ${name} is compressed by the method ${method}, and this reader reads stored and deflated entries alone`,
      );
    }
    if (packed === 0xffffffff || length === 0xffffffff || local === 0xffffffff) {
      return refuse(
        `the archive's entry ${name} is a zip64 entry, which this reader does not read`,
      );
    }
    if (local + 30 > zip.length || zip.readUInt32LE(local) !== localSignature) {
      return refuse(`the archive's entry ${name} has no local header where its directory names it`);
    }
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    if (start + packed > zip.length) return refuse(`the archive's entry ${name} is cut short`);
    const data = zip.subarray(start, start + packed);
    let file: Buffer;
    try {
      file = method === 0 ? Buffer.from(data) : inflateRawSync(data);
    } catch (error) {
      return refuse(`the archive's entry ${name} does not inflate: ${(error as Error).message}`);
    }
    if (file.length !== length || crc32(file) !== crc) {
      return refuse(`the archive's entry ${name} does not match its CRC-32 and size`);
    }
    entries.push({ name: name.replace(/\\/g, "/"), bytes: new Uint8Array(file) });
  }
  return accept(entries);
}

/** An archive of every file under a folder, by its path under it; undefined where the folder holds no file. */
export async function zipFolder(system: System, folder: string): Promise<Uint8Array | undefined> {
  const names = await system.listFiles(folder);
  if (names.length === 0) return undefined;
  const entries: Entry[] = [];
  for (const name of names) {
    entries.push({ name, bytes: (await system.readBytes(join(folder, name))) ?? new Uint8Array() });
  }
  return writeZip(entries);
}

/** Unzips an archive into a folder, made with mode 0700, refusing the whole archive before any file where it is wrong. */
export async function unzipInto(
  system: System,
  bytes: Uint8Array,
  folder: string,
): Promise<Checked<string[]>> {
  const read = readZip(bytes);
  if (!read.ok) return read;
  await system.makeFolder(folder, 0o700);
  for (const entry of read.value) {
    const path = join(folder, entry.name);
    const parts = entry.name.split("/");
    if (parts.length > 1) await system.makeFolder(join(folder, ...parts.slice(0, -1)), 0o700);
    await system.writeFile(path, entry.bytes, 0o600);
  }
  return accept(read.value.map((entry) => entry.name));
}
