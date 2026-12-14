const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const REPLACEMENTS: Record<string, string> = { '👍': '(+)', '❤️': '(Herz)', '❤': '(Herz)', '🍻': '(Prost)', '🎉': '(!)', '😂': '(lacht)', '😮': '(oh)', '🤔': '(hm)' };

export function toPdfText(text: string): string {
  let result = text;
  for (const [emoji, word] of Object.entries(REPLACEMENTS)) result = result.split(emoji).join(word);
  return [...result.replace(/\t/g, ' ').replace(/ /g, ' ')]
    .map((char) => {
      const code = char.codePointAt(0)!;
      if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(char) || char === '\n') return char;
      if (code === 0xfe0f || code === 0x200d) return '';
      return code > 0xffff ? '' : '?';
    })
    .join('');
}

export function wrapText(text: string, maxWidth: number, measure: (value: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      let rest = word;
      while (measure(rest) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && measure(rest.slice(0, cut)) > maxWidth) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}
