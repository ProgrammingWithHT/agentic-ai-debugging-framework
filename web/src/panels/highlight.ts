/** Just enough Python colouring to make code easy to scan. */
export interface Token {
  kind: 'comment' | 'string' | 'number' | 'keyword' | 'name' | 'plain';
  text: string;
}

const PYTHON =
  /(#[^\n]*)|((?:\b[rbfuRBFU]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|\b(\d[\d_]*(?:\.\d+)?)\b|\b(False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield)\b|(?<=\b(?:def|class)\s+)(\w+)/g;
const KINDS = ['comment', 'string', 'number', 'keyword', 'name'] as const;

export function tokens(text: string, path: string): Token[] {
  if (!path.endsWith('.py')) return [{ kind: 'plain', text }];
  const out: Token[] = [];
  let last = 0;
  for (const match of text.matchAll(PYTHON)) {
    if (match.index > last) out.push({ kind: 'plain', text: text.slice(last, match.index) });
    out.push({ kind: KINDS[match.slice(1).findIndex((group) => group !== undefined)]!, text: match[0] });
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push({ kind: 'plain', text: text.slice(last) });
  return out;
}
