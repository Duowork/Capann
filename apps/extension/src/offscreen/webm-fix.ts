/**
 * webm-fix.ts — turns MediaRecorder's WebM into a complete file.
 *
 * Chrome's MediaRecorder writes WebM as a live stream: the header goes out
 * first, before anyone knows how long the recording will be, and nothing goes
 * back to fill it in. The file has no Duration, no seek index (Cues), no
 * SeekHead, and "unknown" sizes for the Segment and every Cluster. Players
 * then show no length, VLC can't seek, and Chrome reports Infinity.
 *
 * `fixWebm` rewrites the container around the recorded data:
 *   - the Segment and every Cluster get their real sizes
 *   - Info gets the Duration
 *   - a SeekHead (where Info, Tracks, and Cues are) goes first
 *   - Cues (a seek point at every video keyframe) go last
 * The frames themselves are untouched, and the result is assembled from
 * slices of the original Blob, so a long recording isn't copied in memory.
 * The recording is read in windows, never all at once.
 *
 * Anything unexpected returns the original Blob: a recording is never lost to
 * a fix-up.
 */

const ID = {
  EBML: 0x1a45dfa3,
  Segment: 0x18538067,
  SeekHead: 0x114d9b74,
  Seek: 0x4dbb,
  SeekID: 0x53ab,
  SeekPosition: 0x53ac,
  Info: 0x1549a966,
  TimecodeScale: 0x2ad7b1,
  Duration: 0x4489,
  Tracks: 0x1654ae6b,
  TrackEntry: 0xae,
  TrackNumber: 0xd7,
  TrackType: 0x83,
  Cluster: 0x1f43b675,
  Timecode: 0xe7,
  SimpleBlock: 0xa3,
  BlockGroup: 0xa0,
  Block: 0xa1,
  ReferenceBlock: 0xfb,
  Cues: 0x1c53bb6b,
  CuePoint: 0xbb,
  CueTime: 0xb3,
  CueTrackPositions: 0xb7,
  CueTrack: 0xf7,
  CueClusterPosition: 0xf1,
  CueRelativePosition: 0xf0,
  Void: 0xec,
  Tags: 0x1254c367,
  Chapters: 0x1043a770,
  Attachments: 0x1941a469,
} as const;

/** Elements that can follow a Cluster in a Segment: where an unknown-size Cluster ends. */
const SEGMENT_CHILDREN = new Set<number>([
  ID.SeekHead,
  ID.Info,
  ID.Tracks,
  ID.Cluster,
  ID.Cues,
  ID.Tags,
  ID.Chapters,
  ID.Attachments,
]);

const VIDEO_TRACK_TYPE = 1;
const WINDOW_BYTES = 4 << 20;

export interface FixResult {
  blob: Blob;
  /** False when the input was returned unchanged. */
  fixed: boolean;
  durationMs?: number;
}

// ── Reading ─────────────────────────────────────────────────────────────────

class BlobReader {
  private buffer = new Uint8Array(0);
  private bufferStart = 0;

  constructor(private readonly blob: Blob) {}

  get size(): number {
    return this.blob.size;
  }

  /** Bytes [pos, pos + length), or null when they run past the end. */
  async bytes(pos: number, length: number): Promise<Uint8Array | null> {
    if (pos < 0 || pos + length > this.blob.size) return null;
    const bufferEnd = this.bufferStart + this.buffer.length;
    if (pos < this.bufferStart || pos + length > bufferEnd) {
      const end = Math.min(this.blob.size, pos + Math.max(length, WINDOW_BYTES));
      this.buffer = new Uint8Array(await this.blob.slice(pos, end).arrayBuffer());
      this.bufferStart = pos;
    }
    const at = pos - this.bufferStart;
    return this.buffer.subarray(at, at + length);
  }
}

interface Header {
  id: number;
  /** Null for "unknown size" (all value bits set). */
  size: number | null;
  start: number;
  dataStart: number;
}

/** Length of an EBML variable-size integer from its first byte (1–8), or 0. */
function vintLength(first: number): number {
  for (let length = 1; length <= 8; length++) if (first & (0x100 >> length)) return length;
  return 0;
}

async function readHeader(reader: BlobReader, pos: number): Promise<Header | null> {
  const head = await reader.bytes(pos, Math.min(12, reader.size - pos));
  if (!head || head.length < 2) return null;
  const idLength = vintLength(head[0]!);
  if (idLength < 1 || idLength > 4 || head.length < idLength + 1) return null;
  let id = 0;
  for (let i = 0; i < idLength; i++) id = id * 256 + head[i]!;
  const sizeLength = vintLength(head[idLength]!);
  if (sizeLength < 1 || head.length < idLength + sizeLength) return null;
  let size = head[idLength]! & (0xff >> sizeLength);
  let allOnes = size === 0xff >> sizeLength;
  for (let i = 1; i < sizeLength; i++) {
    const byte = head[idLength + i]!;
    size = size * 256 + byte;
    if (byte !== 0xff) allOnes = false;
  }
  return { id, size: allOnes ? null : size, start: pos, dataStart: pos + idLength + sizeLength };
}

function readUint(bytes: Uint8Array): number {
  let value = 0;
  for (const byte of bytes) value = value * 256 + byte;
  return value;
}

/** Children of an element whose data is already in memory. */
function* children(data: Uint8Array): Generator<{ id: number; start: number; data: Uint8Array }> {
  let pos = 0;
  while (pos < data.length) {
    const idLength = vintLength(data[pos]!);
    if (idLength < 1 || idLength > 4) return;
    let id = 0;
    for (let i = 0; i < idLength; i++) id = id * 256 + (data[pos + i] ?? 0);
    const sizeLength = vintLength(data[pos + idLength] ?? 0);
    if (sizeLength < 1) return;
    let size = (data[pos + idLength] ?? 0) & (0xff >> sizeLength);
    for (let i = 1; i < sizeLength; i++) size = size * 256 + (data[pos + idLength + i] ?? 0);
    const dataStart = pos + idLength + sizeLength;
    if (dataStart + size > data.length) return;
    yield { id, start: pos, data: data.subarray(dataStart, dataStart + size) };
    pos = dataStart + size;
  }
}

// ── Writing ─────────────────────────────────────────────────────────────────

/** Bytes this module creates (always backed by a plain ArrayBuffer). */
type Bytes = Uint8Array<ArrayBuffer>;

function idBytes(id: number): Bytes {
  const out: number[] = [];
  for (let value = id; value > 0; value = Math.floor(value / 256)) out.unshift(value % 256);
  return Uint8Array.from(out);
}

/** An EBML size of exactly `length` bytes. */
function sizeBytes(size: number, length: number): Bytes {
  const out = new Uint8Array(length);
  let value = size;
  for (let i = length - 1; i >= 0; i--) {
    out[i] = value % 256;
    value = Math.floor(value / 256);
  }
  out[0]! |= 0x100 >> length;
  return out;
}

function minimalSizeLength(size: number): number {
  let length = 1;
  // 2^(7·length) − 1 is reserved for "unknown".
  while (length < 8 && size >= 2 ** (7 * length) - 1) length++;
  return length;
}

function uintBytes(value: number, length?: number): Bytes {
  const bytes: number[] = [];
  for (let rest = value; rest > 0; rest = Math.floor(rest / 256)) bytes.unshift(rest % 256);
  while (bytes.length < (length ?? 1)) bytes.unshift(0);
  return Uint8Array.from(bytes);
}

function float64Bytes(value: number): Bytes {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setFloat64(0, value);
  return out;
}

function concat(parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function element(id: number, ...payload: Uint8Array[]): Bytes {
  const data = concat(payload);
  return concat([idBytes(id), sizeBytes(data.length, minimalSizeLength(data.length)), data]);
}

// ── The fix ─────────────────────────────────────────────────────────────────

type Child =
  | { kind: "info"; bytes: Bytes; pos?: number }
  | { kind: "raw"; id: number; start: number; end: number; pos?: number }
  | { kind: "cluster"; dataStart: number; end: number; pos?: number };

interface CuePoint {
  time: number;
  track: number;
  cluster: number;
  /** From the cluster's data start (unchanged by the fix). */
  relative: number;
}

/** Track number, relative timecode, and keyframe flag of a (Simple)Block. */
function parseBlock(data: Uint8Array): { track: number; relative: number; flags: number } | null {
  const trackLength = vintLength(data[0] ?? 0);
  if (trackLength < 1 || data.length < trackLength + 3) return null;
  let track = data[0]! & (0xff >> trackLength);
  for (let i = 1; i < trackLength; i++) track = track * 256 + data[i]!;
  const relative = new DataView(data.buffer, data.byteOffset + trackLength, 2).getInt16(0);
  return { track, relative, flags: data[trackLength + 2]! };
}

export async function fixWebm(
  input: Blob,
  options: { durationMs?: number } = {},
): Promise<FixResult> {
  const unchanged: FixResult = { blob: input, fixed: false };
  const reader = new BlobReader(input);

  const ebml = await readHeader(reader, 0);
  if (!ebml || ebml.id !== ID.EBML || ebml.size === null) return unchanged;
  const segment = await readHeader(reader, ebml.dataStart + ebml.size);
  if (!segment || segment.id !== ID.Segment) return unchanged;
  const segmentEnd =
    segment.size === null ? reader.size : Math.min(reader.size, segment.dataStart + segment.size);

  const items: Child[] = [];
  const cues: CuePoint[] = [];
  const clusterStarts: { time: number; cluster: number; track: number }[] = [];
  let infoChildren: Bytes | null = null;
  let tracksSeen = false;
  let timecodeScale = 1_000_000;
  let videoTrack: number | null = null;
  let lastTime = 0;

  let pos = segment.dataStart;
  outer: while (pos < segmentEnd) {
    const header = await readHeader(reader, pos);
    if (!header) break;

    if (header.id === ID.Cluster) {
      const declaredEnd =
        header.size === null ? null : Math.min(segmentEnd, header.dataStart + header.size);
      const limit = declaredEnd ?? segmentEnd;
      const cluster = items.length;
      let clusterTime = 0;
      let firstBlock = true;
      let at = header.dataStart;
      let truncated = false;
      while (at < limit) {
        const child = await readHeader(reader, at);
        if (!child) {
          truncated = true;
          break;
        }
        // An unknown-size cluster ends where the next Segment child starts.
        if (declaredEnd === null && SEGMENT_CHILDREN.has(child.id)) break;
        if (child.size === null || child.dataStart + child.size > limit) {
          truncated = true;
          break;
        }
        if (child.id === ID.Timecode) {
          clusterTime = readUint((await reader.bytes(child.dataStart, child.size)) ?? new Uint8Array());
        } else if (child.id === ID.SimpleBlock || child.id === ID.BlockGroup) {
          let block: { track: number; relative: number; flags: number } | null = null;
          let keyframe = false;
          if (child.id === ID.SimpleBlock) {
            block = parseBlock((await reader.bytes(child.dataStart, Math.min(child.size, 8))) ?? new Uint8Array());
            keyframe = Boolean(block && block.flags & 0x80);
          } else {
            const group = await reader.bytes(child.dataStart, child.size);
            let hasReference = false;
            for (const part of children(group ?? new Uint8Array())) {
              if (part.id === ID.Block) block = parseBlock(part.data.subarray(0, 8));
              if (part.id === ID.ReferenceBlock) hasReference = true;
            }
            keyframe = !hasReference;
          }
          if (block) {
            const time = clusterTime + block.relative;
            if (time > lastTime) lastTime = time;
            const relative = child.start - header.dataStart;
            if (firstBlock) {
              clusterStarts.push({ time: clusterTime, cluster, track: block.track });
              firstBlock = false;
            }
            if (keyframe && block.track === videoTrack)
              cues.push({ time: Math.max(0, time), track: block.track, cluster, relative });
          }
        }
        at = child.dataStart + child.size;
      }
      if (at > header.dataStart) items.push({ kind: "cluster", dataStart: header.dataStart, end: at });
      if (truncated) break outer; // drop a cut-off tail rather than declare it
      pos = declaredEnd ?? at;
      continue;
    }

    if (header.size === null) return unchanged; // only Segment and Cluster may be unknown-size
    const end = header.dataStart + header.size;
    if (end > segmentEnd) break;

    if (header.id === ID.Info) {
      const data = await reader.bytes(header.dataStart, header.size);
      if (!data) return unchanged;
      const kept: Uint8Array[] = [];
      for (const child of children(data)) {
        if (child.id === ID.TimecodeScale) timecodeScale = readUint(child.data) || timecodeScale;
        if (child.id === ID.Duration) continue; // replaced below
        kept.push(element(child.id, child.data));
      }
      infoChildren = concat(kept);
      items.push({ kind: "info", bytes: new Uint8Array() });
    } else if (header.id === ID.Tracks) {
      const data = await reader.bytes(header.dataStart, header.size);
      if (!data) return unchanged;
      for (const entry of children(data)) {
        if (entry.id !== ID.TrackEntry) continue;
        let number: number | null = null;
        let type: number | null = null;
        for (const field of children(entry.data)) {
          if (field.id === ID.TrackNumber) number = readUint(field.data);
          if (field.id === ID.TrackType) type = readUint(field.data);
        }
        if (type === VIDEO_TRACK_TYPE && number !== null && videoTrack === null) videoTrack = number;
      }
      tracksSeen = true;
      items.push({ kind: "raw", id: header.id, start: header.start, end });
    } else if (header.id !== ID.SeekHead && header.id !== ID.Cues && header.id !== ID.Void) {
      // SeekHead and Cues are rebuilt; Void is padding.
      items.push({ kind: "raw", id: header.id, start: header.start, end });
    }
    pos = end;
  }

  const clusterCount = items.filter((item) => item.kind === "cluster").length;
  if (infoChildren === null || !tracksSeen || clusterCount === 0) return unchanged;

  // Duration in TimecodeScale units: the last block, or the recorder's own
  // measure when it is a little longer (it counts the last frame's length).
  const unitsPerMs = 1_000_000 / timecodeScale;
  const hint = options.durationMs === undefined ? undefined : options.durationMs * unitsPerMs;
  const duration =
    hint === undefined ? lastTime : Math.min(Math.max(hint, lastTime), lastTime + 2000 * unitsPerMs);

  // Seek points: every video keyframe, or every cluster start without video.
  const points =
    cues.length > 0
      ? cues
      : clusterStarts.map(({ time, cluster, track }) => ({ time, track, cluster, relative: 0 }));

  // Lay out the new Segment. Positions are from the Segment's data start.
  const info = element(ID.Info, infoChildren, element(ID.Duration, float64Bytes(duration)));
  const seekHeadFor = (infoPos: number, tracksPos: number, cuesPos: number) =>
    element(
      ID.SeekHead,
      element(ID.Seek, element(ID.SeekID, idBytes(ID.Info)), element(ID.SeekPosition, uintBytes(infoPos, 8))),
      element(ID.Seek, element(ID.SeekID, idBytes(ID.Tracks)), element(ID.SeekPosition, uintBytes(tracksPos, 8))),
      element(ID.Seek, element(ID.SeekID, idBytes(ID.Cues)), element(ID.SeekPosition, uintBytes(cuesPos, 8))),
    );
  const seekHeadLength = seekHeadFor(0, 0, 0).length; // fixed-width positions
  const CLUSTER_HEADER = 4 + 8;

  let offset = seekHeadLength;
  let infoPos = 0;
  let tracksPos = 0;
  const clusterPositions: number[] = [];
  for (const item of items) {
    item.pos = offset;
    if (item.kind === "info") {
      item.bytes = info;
      infoPos = offset;
      offset += info.length;
    } else if (item.kind === "raw") {
      if (item.id === ID.Tracks) tracksPos = offset;
      offset += item.end - item.start;
    } else {
      clusterPositions.push(offset);
      offset += CLUSTER_HEADER + (item.end - item.dataStart);
    }
  }
  // `cluster` in a cue point is an index into `items`; map it to the n-th cluster.
  const clusterIndexOfItem = new Map<number, number>();
  items.forEach((item, index) => {
    if (item.kind === "cluster") clusterIndexOfItem.set(index, clusterIndexOfItem.size);
  });
  const cuesElement = element(
    ID.Cues,
    ...points.map((point) =>
      element(
        ID.CuePoint,
        element(ID.CueTime, uintBytes(Math.round(point.time))),
        element(
          ID.CueTrackPositions,
          element(ID.CueTrack, uintBytes(point.track)),
          element(
            ID.CueClusterPosition,
            uintBytes(clusterPositions[clusterIndexOfItem.get(point.cluster)!]!),
          ),
          element(ID.CueRelativePosition, uintBytes(point.relative)),
        ),
      ),
    ),
  );
  const cuesPos = offset;
  const segmentSize = offset + cuesElement.length;
  if (segmentSize >= 2 ** 56 - 1) return unchanged;

  const parts: BlobPart[] = [
    input.slice(0, segment.start), // the EBML header, as written
    concat([idBytes(ID.Segment), sizeBytes(segmentSize, 8)]),
    seekHeadFor(infoPos, tracksPos, cuesPos),
  ];
  for (const item of items) {
    if (item.kind === "info") parts.push(item.bytes);
    else if (item.kind === "raw") parts.push(input.slice(item.start, item.end));
    else {
      parts.push(concat([idBytes(ID.Cluster), sizeBytes(item.end - item.dataStart, 8)]));
      parts.push(input.slice(item.dataStart, item.end));
    }
  }
  parts.push(cuesElement);

  return {
    blob: new Blob(parts, { type: input.type }),
    fixed: true,
    durationMs: duration / unitsPerMs,
  };
}
