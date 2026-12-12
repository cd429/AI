// Safe, in-memory ZIP reader for repository snapshots.
//
// Security properties
//   * Nothing is written to disk and nothing from the archive is executed.
//   * Entry names are validated: no absolute paths, no "..", no NUL/control
//     characters, no drive letters, bounded length and depth.
//   * Symbolic links, encrypted entries and unsupported compression are skipped.
//   * Decompression is streamed and aborted as soon as a per-file or total
//     output limit is exceeded, so declared sizes cannot be used for ZIP bombs.
//   * Real environment files, private keys and credential files are never
//     decompressed; only their paths are reported so the user can be warned.
//   * Dependency, build and VCS directories are ignored.

import { createHash } from "node:crypto";
import { Inflate } from "fflate";
import type { BlueprintWarning, ManifestEntry } from "./types";

export interface ArchiveLimits {
  maxArchiveBytes: number;
  maxEntries: number;
  maxFileBytes: number; // largest single file we decompress
  maxTotalBytes: number; // total decompressed output across all files
  maxPathLength: number;
  maxDepth: number;
  timeBudgetMs: number;
}

export const DEFAULT_LIMITS: ArchiveLimits = {
  maxArchiveBytes: 25 * 1024 * 1024,
  maxEntries: 10_000,
  maxFileBytes: 1024 * 1024,
  maxTotalBytes: 80 * 1024 * 1024,
  maxPathLength: 300,
  maxDepth: 24,
  timeBudgetMs: 15_000,
};

export const IGNORED_DIRECTORIES = new Set([
  "node_modules", ".git", "dist", "build", ".next", "coverage", "out", ".turbo", ".vercel",
  ".cache", "vendor", "__pycache__", ".venv", "venv", "target", ".svelte-kit", ".nuxt",
  ".output", ".parcel-cache", ".idea", ".vscode", "bower_components", ".yarn", ".pnpm-store",
]);

const BINARY_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "tiff", "psd", "svgz", "avif", "heic",
  "mp3", "mp4", "mov", "avi", "webm", "wav", "ogg", "flac", "pdf", "zip", "gz", "tgz", "rar",
  "7z", "tar", "jar", "war", "exe", "dll", "so", "dylib", "bin", "wasm", "woff", "woff2", "ttf",
  "otf", "eot", "sqlite", "db", "class", "o", "a", "pyc", "node", "iso", "dmg",
]);

const SAFE_ENV_TEMPLATES = /^\.env\.(example|sample|template|dist|defaults|schema)$|^\.env\.[a-z]+\.example$/i;

export function isSensitivePath(path: string): boolean {
  const base = path.split("/").pop() ?? path;
  const lower = base.toLowerCase();
  if (/^\.env(\..+)?$/i.test(base) && !SAFE_ENV_TEMPLATES.test(base)) return true;
  if (/\.(pem|key|p12|pfx|keystore|jks|asc|gpg|ppk)$/i.test(base)) return true;
  if (/^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i.test(base)) return true;
  if (["credentials.json", ".npmrc", ".pypirc", ".netrc", ".htpasswd", ".git-credentials", "secrets.json", "secrets.yml", "secrets.yaml"].includes(lower)) return true;
  if (/service[-_]?account.*\.json$/i.test(base)) return true;
  if (/(^|\/)\.aws\/credentials$/i.test(path)) return true;
  if (/\.tfstate(\.backup)?$/i.test(base)) return true;
  return false;
}

export class ArchiveError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "ArchiveError";
  }
}

export interface ExtractedArchive {
  sha256: string;
  rootName: string | null;
  totalBytes: number;
  fileCount: number;
  /** Decoded text of files small enough to analyse. Keys are normalised relative paths. */
  files: Map<string, string>;
  manifest: ManifestEntry[];
  excludedSensitive: string[];
  warnings: BlueprintWarning[];
}

interface CentralEntry {
  name: string;
  method: number;
  flags: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  isSymlink: boolean;
  isDirectory: boolean;
}

function readCentralDirectory(buf: Uint8Array, limits: ArchiveLimits): CentralEntry[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const minEocd = 22;
  if (buf.length < minEocd) throw new ArchiveError("not_zip", "The file is too small to be a ZIP archive.");
  let eocd = -1;
  const searchStart = Math.max(0, buf.length - minEocd - 0xffff);
  for (let i = buf.length - minEocd; i >= searchStart; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ArchiveError("not_zip", "This file is not a valid ZIP archive.");
  const totalEntries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw new ArchiveError("zip64_unsupported", "ZIP64 archives are not supported. Please upload a smaller archive.");
  }
  if (totalEntries > limits.maxEntries) {
    throw new ArchiveError("too_many_entries", `The archive has ${totalEntries} entries; the limit is ${limits.maxEntries}.`);
  }
  if (cdOffset + cdSize > buf.length) throw new ArchiveError("corrupt", "The ZIP central directory is corrupt.");

  const entries: CentralEntry[] = [];
  let p = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (p + 46 > buf.length || view.getUint32(p, true) !== 0x02014b50) {
      throw new ArchiveError("corrupt", "The ZIP central directory is corrupt.");
    }
    const madeBy = view.getUint16(p + 4, true);
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const uncompressedSize = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const external = view.getUint32(p + 38, true);
    const localHeaderOffset = view.getUint32(p + 42, true);
    const nameBytes = buf.subarray(p + 46, p + 46 + nameLen);
    const utf8 = (flags & 0x0800) !== 0;
    const name = new TextDecoder(utf8 ? "utf-8" : "latin1").decode(nameBytes);
    const hostOs = madeBy >> 8;
    const unixMode = (external >>> 16) & 0xffff;
    entries.push({
      name,
      method,
      flags,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      isSymlink: hostOs === 3 && (unixMode & 0xf000) === 0xa000,
      isDirectory: name.endsWith("/"),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Returns a normalised relative path, or null with a reason when unsafe. */
export function normaliseEntryName(raw: string, limits: ArchiveLimits = DEFAULT_LIMITS): { path: string } | { reason: string } {
  if (raw.length === 0) return { reason: "empty name" };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) return { reason: "control characters in name" };
  const name = raw.replace(/\\/g, "/");
  if (name.startsWith("/") || /^[a-zA-Z]:/.test(name)) return { reason: "absolute path" };
  const parts = name.split("/").filter((s) => s.length > 0 && s !== ".");
  if (parts.some((s) => s === "..")) return { reason: "path traversal" };
  if (parts.length === 0) return { reason: "empty name" };
  const path = parts.join("/");
  if (path.length > limits.maxPathLength) return { reason: "path too long" };
  if (parts.length > limits.maxDepth) return { reason: "path too deep" };
  return { path };
}

function inflateBounded(data: Uint8Array, maxBytes: number, onBytes: (n: number) => void): Uint8Array {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const inflater = new Inflate((chunk) => {
    size += chunk.length;
    onBytes(chunk.length);
    if (size > maxBytes) throw new ArchiveError("file_too_large", "decompressed size exceeds limit");
    chunks.push(chunk);
  });
  inflater.push(data, true);
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

function looksBinary(bytes: Uint8Array): boolean {
  const n = Math.min(bytes.length, 8000);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return true;
  return false;
}

export function extractArchive(input: Uint8Array, limits: ArchiveLimits = DEFAULT_LIMITS): ExtractedArchive {
  const started = Date.now();
  if (input.length > limits.maxArchiveBytes) {
    throw new ArchiveError("archive_too_large", `The archive is larger than ${Math.round(limits.maxArchiveBytes / 1024 / 1024)} MB.`);
  }
  const sha256 = createHash("sha256").update(input).digest("hex");
  const entries = readCentralDirectory(input, limits);
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const warnings: BlueprintWarning[] = [];
  const files = new Map<string, string>();
  const manifest: ManifestEntry[] = [];
  const excludedSensitive: string[] = [];
  let totalOut = 0;
  const countOut = (n: number) => {
    totalOut += n;
    if (totalOut > limits.maxTotalBytes) {
      throw new ArchiveError("archive_bomb", "The archive expands beyond the allowed size and was rejected.");
    }
  };

  // Normalise names first so we can strip a single shared root folder (GitHub ZIPs).
  const normalised: { entry: CentralEntry; path: string }[] = [];
  for (const entry of entries) {
    if (entry.isDirectory) continue;
    const n = normaliseEntryName(entry.name, limits);
    if ("reason" in n) {
      warnings.push({ code: "unsafe_entry", message: `Skipped an entry: ${n.reason}.`, path: entry.name.slice(0, 120) });
      continue;
    }
    normalised.push({ entry, path: n.path });
  }
  let rootName: string | null = null;
  const firstSegments = new Set(normalised.map((e) => e.path.split("/")[0]));
  if (firstSegments.size === 1 && normalised.every((e) => e.path.includes("/"))) {
    rootName = [...firstSegments][0];
  }

  let totalBytes = 0;
  let fileCount = 0;
  for (const { entry, path: fullPath } of normalised) {
    if (Date.now() - started > limits.timeBudgetMs) {
      throw new ArchiveError("timeout", "The archive took too long to process.");
    }
    const path = rootName ? fullPath.slice(rootName.length + 1) : fullPath;
    const segments = path.split("/");
    if (segments.slice(0, -1).some((s) => IGNORED_DIRECTORIES.has(s))) continue;
    fileCount++;
    totalBytes += entry.uncompressedSize;

    if (entry.isSymlink) {
      warnings.push({ code: "symlink_skipped", message: "Symbolic link skipped.", path });
      continue;
    }
    if (isSensitivePath(path)) {
      excludedSensitive.push(path);
      continue;
    }
    if (entry.flags & 0x1) {
      warnings.push({ code: "encrypted_skipped", message: "Encrypted entry skipped.", path });
      continue;
    }
    const ext = path.includes(".") ? path.split(".").pop()!.toLowerCase() : "";
    if (BINARY_EXTENSIONS.has(ext)) {
      manifest.push({ path, size: entry.uncompressedSize, sha256: "" });
      continue;
    }
    if (entry.uncompressedSize > limits.maxFileBytes) {
      manifest.push({ path, size: entry.uncompressedSize, sha256: "" });
      warnings.push({ code: "large_file_skipped", message: "File larger than the analysis limit was not analysed.", path });
      continue;
    }

    const lh = entry.localHeaderOffset;
    if (lh + 30 > input.length || view.getUint32(lh, true) !== 0x04034b50) {
      warnings.push({ code: "corrupt_entry", message: "Corrupt local header; entry skipped.", path });
      continue;
    }
    const dataStart = lh + 30 + view.getUint16(lh + 26, true) + view.getUint16(lh + 28, true);
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > input.length) {
      warnings.push({ code: "corrupt_entry", message: "Entry data is truncated; entry skipped.", path });
      continue;
    }
    const raw = input.subarray(dataStart, dataEnd);
    let bytes: Uint8Array;
    try {
      if (entry.method === 0) {
        if (raw.length > limits.maxFileBytes) continue;
        countOut(raw.length);
        bytes = raw;
      } else if (entry.method === 8) {
        bytes = inflateBounded(raw, limits.maxFileBytes, countOut);
      } else {
        warnings.push({ code: "unsupported_compression", message: `Compression method ${entry.method} is not supported.`, path });
        continue;
      }
    } catch (err) {
      if (err instanceof ArchiveError && err.code === "archive_bomb") throw err;
      if (err instanceof ArchiveError && err.code === "file_too_large") {
        warnings.push({ code: "declared_size_mismatch", message: "File expanded beyond its declared size and was skipped.", path });
        continue;
      }
      warnings.push({ code: "corrupt_entry", message: "Entry could not be decompressed.", path });
      continue;
    }
    const hash = createHash("sha256").update(bytes).digest("hex");
    manifest.push({ path, size: bytes.length, sha256: hash });
    if (!looksBinary(bytes)) {
      files.set(path, new TextDecoder("utf-8", { fatal: false }).decode(bytes));
    }
  }

  if (excludedSensitive.length > 0) {
    warnings.push({
      code: "sensitive_files_excluded",
      message: `${excludedSensitive.length} potentially sensitive file(s) were found and excluded without being read.`,
    });
  }
  manifest.sort((a, b) => a.path.localeCompare(b.path));
  return { sha256, rootName, totalBytes, fileCount, files, manifest, excludedSensitive, warnings };
}

/** Build an analysis input directly from in-memory files (used by the demo and tests). */
export function fromFileMap(map: Record<string, string>): ExtractedArchive {
  const files = new Map<string, string>();
  const manifest: ManifestEntry[] = [];
  const excludedSensitive: string[] = [];
  const all = createHash("sha256");
  let totalBytes = 0;
  for (const path of Object.keys(map).sort()) {
    const content = map[path];
    const bytes = new TextEncoder().encode(content);
    all.update(path).update(bytes);
    totalBytes += bytes.length;
    if (isSensitivePath(path)) {
      excludedSensitive.push(path);
      continue;
    }
    files.set(path, content);
    manifest.push({ path, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
  }
  return {
    sha256: all.digest("hex"),
    rootName: null,
    totalBytes,
    fileCount: Object.keys(map).length,
    files,
    manifest,
    excludedSensitive,
    warnings: excludedSensitive.length
      ? [{ code: "sensitive_files_excluded", message: `${excludedSensitive.length} potentially sensitive file(s) were found and excluded without being read.` }]
      : [],
  };
}
