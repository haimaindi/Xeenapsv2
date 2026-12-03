/**
 * Builds a minimal valid 2-page ASCII PDF in memory so the Interactive PDF Viewer
 * guided tour renders real selectable text pages offline without network requests.
 */
const escapePdfString = (input: string): string =>
  input.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

const buildPageStream = (title: string, subtitle: string, lines: string[]): string => {
  const ops: string[] = [
    'BT',
    '/F1 18 Tf',
    '54 740 Td',
    `(${escapePdfString(title)}) Tj`,
    '0 -24 Td',
    '/F1 11 Tf',
    `(${escapePdfString(subtitle)}) Tj`,
    '0 -28 Td',
    '/F1 11 Tf',
  ];

  lines.forEach((line, index) => {
    if (index > 0) {
      ops.push('0 -18 Td');
    }
    ops.push(`(${escapePdfString(line)}) Tj`);
  });

  ops.push('ET');
  return ops.join('\n');
};

export const createDemoPdfArrayBuffer = (): ArrayBuffer => {
  const page1Stream = buildPageStream(
    'Attention Is All You Need (Tour Preview)',
    'Vaswani et al. | Neural Sequence Modeling & Multi-Head Self-Attention',
    [
      '1. Introduction',
      'Recurrent neural networks process tokens sequentially along input and output positions,',
      'which limits parallelization across longer training sequences and memory budgets.',
      '',
      '2. Multi-Head Self-Attention',
      'Multi-head self-attention lets the model jointly attend to information from multiple',
      'representation subspaces at different token positions in constant path length.',
      '',
      '3. Positional Encoding & Residual Stabilization',
      'Sinusoidal positional encodings inject sequence order without recurrent state loops,',
      'while residual layer normalization stabilizes deep encoder and decoder stacks.',
    ]
  );

  const page2Stream = buildPageStream(
    'Section 4: Experimental Findings & Discussion',
    'Empirical Evaluation on WMT Translation & Active Retrieval Practice',
    [
      '4. Scaling & Compute Efficiency',
      'Self-attention achieves lower asymptotic training cost when sequence length is shorter',
      'than representation dimensionality, enabling faster convergence across GPU clusters.',
      '',
      '5. Evidence Verification & Pedagogical Implications',
      'Structured dual coding, concept mapping, and spaced retrieval testing reinforce',
      'long-term comprehension of architectural tradeoffs in deep learning systems.',
    ]
  );

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `6 0 obj\n<< /Length ${page1Stream.length} >>\nstream\n${page1Stream}\nendstream\nendobj\n`,
    `7 0 obj\n<< /Length ${page2Stream.length} >>\nstream\n${page2Stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes.buffer;
};
