import fs from 'fs';
import { spawn } from 'child_process';
import os from 'os';
import path from 'path';

const mergeSimpleWavBuffers = (buffers: Buffer[]): Buffer => {
  if (buffers.length <= 1) return buffers[0] || Buffer.alloc(0);

  const pcms: Buffer[] = [];
  let numChannels = 1;
  let sampleRate = 22050;
  let bitsPerSample = 16;

  buffers.forEach((buf, idx) => {
    if (
      buf.length >= 44 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WAVE'
    ) {
      if (idx === 0) {
        numChannels = buf.readUInt16LE(22);
        sampleRate = buf.readUInt32LE(24);
        bitsPerSample = buf.readUInt16LE(34);
      }
      const dataIdx = buf.indexOf(Buffer.from('data', 'ascii'), 12);
      if (dataIdx !== -1 && dataIdx + 8 <= buf.length) {
        const size = buf.readUInt32LE(dataIdx + 4);
        pcms.push(buf.subarray(dataIdx + 8, Math.min(buf.length, dataIdx + 8 + size)));
      }
    }
  });

  const combined = Buffer.concat(pcms);
  const blockAlign = numChannels * Math.max(1, Math.floor(bitsPerSample / 8));
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + combined.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * blockAlign, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(combined.length, 40);

  return Buffer.concat([header, combined]);
};

const synthesizeViaPiperCli = async (
  piperBin: string,
  modelPath: string,
  text: string
): Promise<Buffer> => {
  const outFile = path.join(os.tmpdir(), `xeenaps_piper_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.wav`);
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(piperBin, ['--model', modelPath, '--output_file', outFile], {
        shell: false,
      });
      let stderr = '';
      child.stderr.on('data', (chunk) => {
        stderr += String(chunk);
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(stderr || `Piper exited with code ${code}`));
      });
      child.stdin.write(text);
      child.stdin.end();
    });
    return await fs.promises.readFile(outFile);
  } finally {
    await fs.promises.unlink(outFile).catch(() => {});
  }
};

const isPiperConfigured = (): boolean => {
  const piperHttpUrl = (process.env.PIPER_URL || '').trim();
  const piperBin = (process.env.PIPER_BIN || '').trim();
  const piperModelPath = (process.env.PIPER_MODEL_PATH || '').trim();
  return Boolean(
    (piperHttpUrl && /^https?:\/\//i.test(piperHttpUrl)) ||
    (piperBin && piperModelPath && fs.existsSync(piperModelPath))
  );
};

export default async function piperTtsHandler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method === 'GET') {
    const available = isPiperConfigured();
    return res.status(200).json({
      status: available ? 'available' : 'unavailable',
      provider: 'piper',
      available,
    });
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method not allowed.' });
  }

  try {
    const turns = Array.isArray(req.body?.turns) ? req.body.turns : [];
    const textTurns = turns
      .map((t: any) => String(t?.text || '').trim())
      .filter(Boolean);

    if (textTurns.length === 0) {
      return res.status(400).json({ status: 'error', message: 'Text is required for Piper TTS.' });
    }

    const piperHttpUrl = (process.env.PIPER_URL || '').trim();
    const piperBin = (process.env.PIPER_BIN || '').trim();
    const piperModelPath = (process.env.PIPER_MODEL_PATH || '').trim();

    if (piperHttpUrl && /^https?:\/\//i.test(piperHttpUrl)) {
      const clips: Buffer[] = [];
      for (const txt of textTurns) {
        const resp = await fetch(piperHttpUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: txt }),
          signal: AbortSignal.timeout(25000),
        });
        if (!resp.ok) {
          throw new Error(`Piper HTTP service returned ${resp.status}`);
        }
        clips.push(Buffer.from(await resp.arrayBuffer()));
      }
      const merged = mergeSimpleWavBuffers(clips);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', merged.length);
      return res.status(200).send(merged);
    }

    if (piperBin && piperModelPath && fs.existsSync(piperModelPath)) {
      const clips: Buffer[] = [];
      for (const txt of textTurns) {
        clips.push(await synthesizeViaPiperCli(piperBin, piperModelPath, txt));
      }
      const merged = mergeSimpleWavBuffers(clips);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', merged.length);
      return res.status(200).send(merged);
    }

    return res.status(503).json({
      status: 'unavailable',
      provider: 'piper',
      message: 'Local Piper TTS binary or HTTP server is not configured.',
    });
  } catch (error: any) {
    return res.status(503).json({
      status: 'unavailable',
      provider: 'piper',
      message: error?.message || 'Piper TTS unavailable.',
    });
  }
}
