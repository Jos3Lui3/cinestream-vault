export interface SubtitleCue {
  id: number;
  startTime: string;
  endTime: string;
  startSeconds: number;
  endSeconds: number;
  text: string;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  language: string;
  langCode: string;
  source: string;
  cues: SubtitleCue[];
  isTranslated?: boolean;
}

function parseTimecodeToSeconds(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const hours = parseFloat(parts[0]) || 0;
    const minutes = parseFloat(parts[1]) || 0;
    const seconds = parseFloat(parts[2]) || 0;
    return hours * 3600 + minutes * 60 + seconds;
  }
  if (parts.length === 2) {
    const minutes = parseFloat(parts[0]) || 0;
    const seconds = parseFloat(parts[1]) || 0;
    return minutes * 60 + seconds;
  }
  return 0;
}

export function formatSecondsToSrtTime(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function parseSrtOrVtt(content: string): SubtitleCue[] {
  const normalized = content
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/^WEBVTT.*$/gm, '')
    .trim();

  const blocks = normalized.split(/\n\s*\n/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    // Find line with "-->"
    const timeLineIndex = lines.findIndex(l => l.includes('-->'));
    if (timeLineIndex === -1) continue;

    const timeLine = lines[timeLineIndex];
    const [startRaw, endRaw] = timeLine.split('-->').map(s => s.trim().split(' ')[0]);
    if (!startRaw || !endRaw) continue;

    const textLines = lines
      .slice(timeLineIndex + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (!textLines) continue;

    const startSeconds = parseTimecodeToSeconds(startRaw);
    const endSeconds = parseTimecodeToSeconds(endRaw);

    cues.push({
      id: cues.length + 1,
      startTime: startRaw.replace('.', ','),
      endTime: endRaw.replace('.', ','),
      startSeconds,
      endSeconds: endSeconds > startSeconds ? endSeconds : startSeconds + 3.5,
      text: textLines
    });
  }

  return cues;
}

export function serializeCuesToSrt(cues: SubtitleCue[]): string {
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${cue.startTime || formatSecondsToSrtTime(cue.startSeconds)} --> ${
          cue.endTime || formatSecondsToSrtTime(cue.endSeconds)
        }\n${cue.text}`
    )
    .join('\n\n');
}
