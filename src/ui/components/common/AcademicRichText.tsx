import React from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

/**
 * AcademicRichText
 * Universal renderer for Academic Rich Text:
 * 1. Full HTML formatting (b, strong, i, em, u, s, del, strike, ul, ol, li, blockquote, h1-h6, code, pre, a, br, p, div, inline styles)
 * 2. Academic Markdown (headings, lists, blockquotes, bold, italic, code, horizontal rules)
 * 3. LaTeX Mathematical Notation via KaTeX ($...$ inline, $$...$$ block, \(...\), \[...\])
 * Compliant with AGENTS.md (pure Tailwind utilities, rem units, zero arbitrary vars).
 */

interface AcademicRichTextProps {
  content: any;
  className?: string;
  variant?: 'dark' | 'light';
  inline?: boolean;
}

const decodeMathHtmlEntities = (raw: string): string => {
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;|\u00A0/gi, ' ');
};

const TEXT_MACRO_REGEX = /^\\(?:text|textbf|textit|textrm|textsf|texttt|mbox|hbox|operatorname)\b/;
const ALIGN_ENV_REGEX = /\\begin\s*\{(?:aligned|align\*?|array|cases|rcases|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|split|gather|gathered|tabular|eqnarray\*?)\}/i;

/**
 * Sanitize LLM-generated LaTeX expressions before passing to KaTeX.
 * Specifically fixes unescaped '&', '%', '#' inside \text{...} (and outside alignment/matrix environments),
 * preventing KaTeX "Expected 'EOF', got '&'" red parse failures.
 */
export const sanitizeLatexForKatex = (rawMath: string): string => {
  const decoded = decodeMathHtmlEntities(rawMath || '').trim();
  if (!decoded) return '';

  const hasAlignEnv = ALIGN_ENV_REGEX.test(decoded);
  let out = '';
  let i = 0;
  const textDepthStack: number[] = [];
  let braceDepth = 0;

  while (i < decoded.length) {
    const ch = decoded[i];

    // Preserve already-escaped characters (\&, \%, \#, \\, \{, \}, etc.)
    if (ch === '\\') {
      const slice = decoded.slice(i);
      const macroMatch = slice.match(TEXT_MACRO_REGEX);
      if (macroMatch) {
        const macro = macroMatch[0];
        out += macro;
        i += macro.length;
        // Consume optional whitespace before '{'
        while (i < decoded.length && /\s/.test(decoded[i])) {
          out += decoded[i];
          i += 1;
        }
        if (i < decoded.length && decoded[i] === '{') {
          braceDepth += 1;
          textDepthStack.push(braceDepth);
          out += '{';
          i += 1;
        }
        continue;
      }

      if (i + 1 < decoded.length) {
        out += decoded[i] + decoded[i + 1];
        i += 2;
        continue;
      }
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '{') {
      braceDepth += 1;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '}') {
      if (textDepthStack.length > 0 && textDepthStack[textDepthStack.length - 1] === braceDepth) {
        textDepthStack.pop();
      }
      braceDepth = Math.max(0, braceDepth - 1);
      out += ch;
      i += 1;
      continue;
    }

    const insideTextMacro = textDepthStack.length > 0;
    if ((ch === '&' && (insideTextMacro || !hasAlignEnv)) || ((ch === '%' || ch === '#') && insideTextMacro)) {
      out += `\\${ch}`;
      i += 1;
      continue;
    }

    // Escape underscore in text macros if needed cleanly
    if (ch === '_' && insideTextMacro) {
      out += '\\_';
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
};

// Render math expression using KaTeX with robust sanitization & calm fallback
const renderKatexMath = (mathString: string, isBlock: boolean = false): React.ReactNode => {
  const cleaned = sanitizeLatexForKatex(mathString);
  if (!cleaned) return null;

  try {
    const html = katex.renderToString(cleaned, {
      displayMode: isBlock,
      throwOnError: true,
      strict: false,
      trust: true,
      output: 'htmlAndMathml'
    });

    if (isBlock) {
      return (
        <div
          className="my-2.5 p-3 rounded-2xl bg-sky-50/90 border border-sky-200 text-center text-primary text-xs sm:text-sm overflow-x-auto font-serif font-bold shadow-sm"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }

    return (
      <span
        className="inline-block align-middle mx-0.5 px-1.5 py-0.5 rounded-md bg-sky-50 text-primary font-serif font-bold border border-sky-200 text-xs"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  } catch (err) {
    console.warn('[KaTeX Render Warning]:', err);
    if (isBlock) {
      return (
        <div className="my-2 p-2.5 rounded-2xl bg-sky-50/90 border border-sky-200 text-center font-serif text-primary font-bold text-xs overflow-x-auto shadow-sm">
          {cleaned}
        </div>
      );
    }
    return (
      <span className="inline-block align-middle mx-0.5 px-1.5 py-0.5 rounded-md bg-sky-50 text-primary font-serif font-bold border border-sky-200 text-xs italic">
        {cleaned}
      </span>
    );
  }
};

const isSafeExternalHref = (rawUrl: string): boolean => {
  const trimmed = (rawUrl || '').trim();
  return /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed);
};

// Trim trailing sentence punctuation (or unmatched closing brackets) from bare URLs
const splitTrailingUrlPunctuation = (rawUrl: string): { cleanUrl: string; trailing: string } => {
  let cleanUrl = rawUrl;
  let trailing = '';

  while (cleanUrl.length > 0) {
    const lastChar = cleanUrl[cleanUrl.length - 1];
    if (/[.,;:!?]/.test(lastChar)) {
      trailing = lastChar + trailing;
      cleanUrl = cleanUrl.slice(0, -1);
      continue;
    }
    if (lastChar === ')') {
      const opens = (cleanUrl.match(/\(/g) || []).length;
      const closes = (cleanUrl.match(/\)/g) || []).length;
      if (closes > opens) {
        trailing = lastChar + trailing;
        cleanUrl = cleanUrl.slice(0, -1);
        continue;
      }
    }
    if (lastChar === ']') {
      const opens = (cleanUrl.match(/\[/g) || []).length;
      const closes = (cleanUrl.match(/\]/g) || []).length;
      if (closes > opens) {
        trailing = lastChar + trailing;
        cleanUrl = cleanUrl.slice(0, -1);
        continue;
      }
    }
    break;
  }

  return { cleanUrl, trailing };
};

// Parse inline text string for LaTeX math, links ([label](url) & raw URLs), and inline markdown
const parseInlineMathAndMarkdown = (
  text: string,
  keyPrefix: string = 'inline',
  variant: 'dark' | 'light' = 'dark',
  depth: number = 0
): React.ReactNode[] => {
  if (!text) return [];
  if (depth > 4) return [text];
  const isLight = variant === 'light';
  const linkClass = isLight
    ? 'text-sky-700 hover:text-sky-900 underline underline-offset-2 font-medium break-words'
    : 'text-sky-400 hover:text-sky-300 underline underline-offset-2 font-medium break-words';

  const tokenRegex = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"'`]+|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$(?:\\\$|[^\$\n])+\$|\\\([\s\S]+?\\\)|\*\*(?:(?!\*\*).)+\*\*|__(?:(?!__).)+__|~~(?:(?!~~).)+~~|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.substring(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}_${match.index}`;

    if (token.startsWith('[') && token.includes('](') && token.endsWith(')')) {
      const mdLinkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (mdLinkMatch && isSafeExternalHref(mdLinkMatch[2])) {
        nodes.push(
          <a
            key={key}
            href={mdLinkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            {mdLinkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else if (/^https?:\/\//i.test(token)) {
      const { cleanUrl, trailing } = splitTrailingUrlPunctuation(token);
      if (cleanUrl && isSafeExternalHref(cleanUrl)) {
        nodes.push(
          <React.Fragment key={key}>
            <a
              href={cleanUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              {cleanUrl}
            </a>
            {trailing}
          </React.Fragment>
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('$$') && token.endsWith('$$') && token.length > 4) {
      nodes.push(<React.Fragment key={key}>{renderKatexMath(token.slice(2, -2), true)}</React.Fragment>);
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      nodes.push(<React.Fragment key={key}>{renderKatexMath(token.slice(2, -2), true)}</React.Fragment>);
    } else if (token.startsWith('$') && token.endsWith('$') && token.length > 2) {
      nodes.push(<React.Fragment key={key}>{renderKatexMath(token.slice(1, -1), false)}</React.Fragment>);
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      nodes.push(<React.Fragment key={key}>{renderKatexMath(token.slice(2, -2), false)}</React.Fragment>);
    } else if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
      nodes.push(
        <strong key={key} className={`font-bold ${isLight ? 'text-primary' : 'text-white'}`}>
          {parseInlineMathAndMarkdown(token.slice(2, -2), `${key}_b`, variant, depth + 1)}
        </strong>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(
        <span key={key} className="line-through text-neutral-400">
          {parseInlineMathAndMarkdown(token.slice(2, -2), `${key}_s`, variant, depth + 1)}
        </span>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={key} className={`px-1.5 py-0.5 rounded-lg font-mono text-xs border ${isLight ? 'bg-slate-100 text-primary border-slate-200' : 'bg-neutral-800 text-blue-300 border-neutral-700'}`}>
          {token.slice(1, -1)}
        </code>
      );
    } else if ((token.startsWith('*') && token.endsWith('*')) || (token.startsWith('_') && token.endsWith('_'))) {
      nodes.push(
        <em key={key} className={`italic ${isLight ? 'text-slate-700' : 'text-neutral-300'}`}>
          {parseInlineMathAndMarkdown(token.slice(1, -1), `${key}_i`, variant, depth + 1)}
        </em>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.substring(lastIndex));
  }

  return nodes;
};

// Convert a DOM Node recursively into React elements while rendering math & markdown in text nodes
const renderDomNode = (node: Node, key: string, variant: 'dark' | 'light' = 'dark'): React.ReactNode => {
  const isLight = variant === 'light';

  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || '';
    return <React.Fragment key={key}>{parseInlineMathAndMarkdown(text, key, variant)}</React.Fragment>;
  }

  if (node.nodeType === Node.ELEMENT_NODE) {
    const el = node as HTMLElement;
    const tagName = el.tagName.toLowerCase();
    const childNodes = Array.from(el.childNodes).map((child, idx) =>
      renderDomNode(child, `${key}_c${idx}`, variant)
    );

    const isBold = el.style.fontWeight === 'bold' || parseInt(el.style.fontWeight, 10) >= 600;
    const isItalic = el.style.fontStyle === 'italic';
    const isUnderline = el.style.textDecoration.includes('underline');
    const isLineThrough = el.style.textDecoration.includes('line-through');

    let contentNode: React.ReactNode = childNodes;

    if (isLineThrough) {
      contentNode = <span key={`${key}_lt`} className="line-through text-slate-400">{contentNode}</span>;
    }
    if (isUnderline) {
      contentNode = <span key={`${key}_un`} className="underline text-inherit">{contentNode}</span>;
    }
    if (isItalic) {
      contentNode = <em key={`${key}_it`} className="italic text-inherit">{contentNode}</em>;
    }
    if (isBold) {
      contentNode = <strong key={`${key}_bd`} className={`font-bold ${isLight ? 'text-primary' : 'text-white'}`}>{contentNode}</strong>;
    }

    switch (tagName) {
      case 'b':
      case 'strong':
        return <strong key={key} className={`font-bold ${isLight ? 'text-primary' : 'text-white'}`}>{childNodes}</strong>;

      case 'i':
      case 'em':
        return <em key={key} className="italic text-inherit">{childNodes}</em>;

      case 'mark': {
        const markClass = el.getAttribute('class') || 'bg-amber-100 text-amber-950 px-1 rounded font-semibold';
        return <mark key={key} className={markClass}>{childNodes}</mark>;
      }

      case 'u':
        return <span key={key} className="underline text-inherit">{childNodes}</span>;

      case 's':
      case 'strike':
      case 'del':
        return <span key={key} className="line-through text-slate-400">{childNodes}</span>;

      case 'h1':
        return <h2 key={key} className={`text-sm font-bold border-b pt-2.5 pb-1 my-1 ${isLight ? 'text-primary border-slate-200' : 'text-white border-neutral-700'}`}>{childNodes}</h2>;

      case 'h2':
        return <h3 key={key} className={`text-xs font-bold border-b pt-2 pb-0.5 my-1 ${isLight ? 'text-primary border-slate-100' : 'text-neutral-100 border-neutral-800'}`}>{childNodes}</h3>;

      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6':
        return <h4 key={key} className={`text-xs font-bold pt-1.5 pb-0.5 my-1 ${isLight ? 'text-primary' : 'text-neutral-100'}`}>{childNodes}</h4>;

      case 'ul':
        return <ul key={key} className="list-disc pl-5 space-y-1 my-1.5 text-inherit">{childNodes}</ul>;

      case 'ol':
        return <ol key={key} className="list-decimal pl-5 space-y-1 my-1.5 text-inherit">{childNodes}</ol>;

      case 'li':
        return <li key={key} className="leading-relaxed pl-0.5">{childNodes}</li>;

      case 'blockquote':
        return (
          <blockquote
            key={key}
            className={`border-l-2 pl-3 py-1.5 my-2 italic rounded-r-xl ${
              isLight
                ? 'border-primary text-slate-700 bg-sky-50/70'
                : 'border-blue-400 text-neutral-200 bg-neutral-800/80'
            }`}
          >
            {childNodes}
          </blockquote>
        );

      case 'code':
        return (
          <code
            key={key}
            className={`px-1.5 py-0.5 rounded-lg font-mono text-xs border ${
              isLight
                ? 'bg-slate-100 text-primary border-slate-200'
                : 'bg-neutral-800 text-blue-300 border-neutral-700'
            }`}
          >
            {childNodes}
          </code>
        );

      case 'pre':
        return (
          <pre key={key} className="p-3 rounded-2xl bg-slate-900 border border-slate-800 font-mono text-xs text-amber-300 overflow-x-auto my-2">
            {childNodes}
          </pre>
        );

      case 'a': {
        const rawHref = (el.getAttribute('href') || '').trim();
        const safeHref = isSafeExternalHref(rawHref) ? rawHref : undefined;
        if (!safeHref) {
          return <span key={key}>{childNodes}</span>;
        }
        return (
          <a
            key={key}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 font-medium break-words ${isLight ? 'text-sky-700 hover:text-sky-900' : 'text-sky-400 hover:text-sky-300'}`}
          >
            {childNodes}
          </a>
        );
      }

      case 'hr':
        return <hr key={key} className={`my-2.5 ${isLight ? 'border-slate-200' : 'border-neutral-700'}`} />;

      case 'br':
        return <br key={key} />;

      case 'p':
      case 'div':
        if (!el.textContent?.trim() && el.childNodes.length === 0) {
          return <div key={key} className="h-1.5" />;
        }
        return <div key={key} className="my-1 leading-relaxed text-inherit">{contentNode}</div>;

      case 'span':
      default:
        return <span key={key}>{contentNode}</span>;
    }
  }

  return null;
};

// Render pure Markdown text lines if content does not contain HTML elements
const renderMarkdownLines = (rawContent: any, variant: 'dark' | 'light' = 'dark'): React.ReactNode => {
  const isLight = variant === 'light';
  const content = typeof rawContent === 'string'
    ? rawContent
    : Array.isArray(rawContent)
      ? rawContent.join('\n')
      : rawContent ? String(rawContent) : '';

  if (!content) return null;

  // Split into block LaTeX ($$...$$ or \[...\])
  const blockMathRegex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\])/g;
  const segments: { type: 'text' | 'math'; value: string }[] = [];
  let lastIdx = 0;
  let blockMatch: RegExpExecArray | null;

  while ((blockMatch = blockMathRegex.exec(content)) !== null) {
    if (blockMatch.index > lastIdx) {
      segments.push({ type: 'text', value: content.substring(lastIdx, blockMatch.index) });
    }
    const mathStr = blockMatch[0];
    const inner = mathStr.slice(2, -2);
    segments.push({ type: 'math', value: inner });
    lastIdx = blockMathRegex.lastIndex;
  }
  if (lastIdx < content.length) {
    segments.push({ type: 'text', value: content.substring(lastIdx) });
  }

  return (
    <>
      {segments.map((seg, sIdx) => {
        if (seg.type === 'math') {
          return <React.Fragment key={`block_math_${sIdx}`}>{renderKatexMath(seg.value, true)}</React.Fragment>;
        }

        const lines = seg.value.split('\n');
        return (
          <React.Fragment key={`text_seg_${sIdx}`}>
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) {
                return <div key={`empty_${lIdx}`} className="h-1.5" />;
              }

              // Horizontal Rule
              if (trimmed === '---' || trimmed === '***' || trimmed === '___') {
                return <hr key={`hr_${lIdx}`} className={isLight ? 'border-slate-200 my-2.5' : 'border-neutral-700 my-2.5'} />;
              }

              // Headings
              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={`h3_${lIdx}`} className={`font-bold text-xs pt-2 pb-0.5 ${isLight ? 'text-primary' : 'text-amber-300'}`}>
                    {parseInlineMathAndMarkdown(trimmed.slice(4), `h3_${lIdx}`, variant)}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h3 key={`h2_${lIdx}`} className={`font-bold text-sm pt-2.5 pb-1 border-b ${isLight ? 'border-slate-200 text-primary' : 'border-neutral-700 text-amber-400'}`}>
                    {parseInlineMathAndMarkdown(trimmed.slice(3), `h2_${lIdx}`, variant)}
                  </h3>
                );
              }
              if (trimmed.startsWith('# ')) {
                return (
                  <h2 key={`h1_${lIdx}`} className={`font-bold text-sm pt-3 pb-1 border-b ${isLight ? 'border-slate-200 text-primary' : 'border-neutral-700 text-amber-400'}`}>
                    {parseInlineMathAndMarkdown(trimmed.slice(2), `h1_${lIdx}`, variant)}
                  </h2>
                );
              }

              // Blockquote
              if (trimmed.startsWith('> ') || trimmed.startsWith('&gt; ')) {
                const quoteText = trimmed.startsWith('> ') ? trimmed.slice(2) : trimmed.slice(5);
                return (
                  <div key={`quote_${lIdx}`} className={`border-l-2 pl-3 py-1 my-1 italic rounded-r-xl ${isLight ? 'border-primary text-slate-700 bg-sky-50/70' : 'border-blue-400 text-neutral-200 bg-neutral-800/80'}`}>
                    {parseInlineMathAndMarkdown(quoteText, `quote_${lIdx}`, variant)}
                  </div>
                );
              }

              // Bullet list
              if (trimmed.startsWith('* ') || trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
                const bulletText = trimmed.slice(2);
                return (
                  <div key={`bullet_${lIdx}`} className="flex items-start gap-2 pl-2">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${isLight ? 'bg-primary' : 'bg-blue-400'}`} />
                    <span className="flex-1">{parseInlineMathAndMarkdown(bulletText, `b_${lIdx}`, variant)}</span>
                  </div>
                );
              }

              // Numbered list
              const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
              if (numMatch) {
                return (
                  <div key={`num_${lIdx}`} className="flex items-start gap-2 pl-2">
                    <span className={`font-semibold shrink-0 font-mono text-xs mt-0.5 ${isLight ? 'text-primary' : 'text-blue-400'}`}>
                      {numMatch[1]}.
                    </span>
                    <span className="flex-1">{parseInlineMathAndMarkdown(numMatch[2], `n_${lIdx}`, variant)}</span>
                  </div>
                );
              }

              // Standard Paragraph
              return (
                <p key={`p_${lIdx}`} className="text-inherit">
                  {parseInlineMathAndMarkdown(line, `p_${lIdx}`, variant)}
                </p>
              );
            })}
          </React.Fragment>
        );
      })}
    </>
  );
};

export const AcademicRichText: React.FC<AcademicRichTextProps> = ({
  content,
  className = '',
  variant = 'dark',
  inline = false,
}) => {
  if (content === null || content === undefined) return null;

  let stringContent = '';
  if (typeof content === 'string') {
    stringContent = content;
  } else if (Array.isArray(content)) {
    stringContent = content.join('\n');
  } else if (typeof content === 'object') {
    try {
      stringContent = JSON.stringify(content, null, 2);
    } catch {
      stringContent = String(content);
    }
  } else {
    stringContent = String(content);
  }

  if (!stringContent.trim()) return null;

  // Detect if content has HTML tags
  const hasHtml = /<[a-z][\s\S]*>/i.test(stringContent);

  if (hasHtml && typeof window !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(stringContent, 'text/html');
      const bodyChildren = Array.from(doc.body.childNodes);

      if (inline) {
        return (
          <span className={className}>
            {bodyChildren.map((node, index) => renderDomNode(node, `dom_inline_${index}`, variant))}
          </span>
        );
      }

      const sizeClass = /\btext-(?:xs|sm|base|lg|xl|2xl)\b/.test(className) ? '' : 'text-xs';

      return (
        <div className={`space-y-1.5 leading-relaxed ${sizeClass} ${variant === 'light' ? 'text-slate-800' : 'text-neutral-200'} ${className}`}>
          {bodyChildren.map((node, index) => renderDomNode(node, `dom_node_${index}`, variant))}
        </div>
      );
    } catch (err) {
      console.warn('[AcademicRichText HTML Parsing Fallback]:', err);
    }
  }

  if (inline) {
    return <span className={className}>{parseInlineMathAndMarkdown(stringContent, 'inline_root', variant)}</span>;
  }

  const sizeClass = /\btext-(?:xs|sm|base|lg|xl|2xl)\b/.test(className) ? '' : 'text-xs';

  return (
    <div className={`space-y-1.5 leading-relaxed ${sizeClass} ${variant === 'light' ? 'text-slate-800' : 'text-neutral-200'} ${className}`}>
      {renderMarkdownLines(stringContent, variant)}
    </div>
  );
};

export default AcademicRichText;
