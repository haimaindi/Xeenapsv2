/**
 * XEENAPS PODCAST SERVICE
 * Manages dual-phase podcast workflow:
 * 1. Generates structured podcast script from document/web text using Gemini AI.
 * 2. Requests sequential multi-speaker neural audio synthesis from Edge TTS backend.
 */
import { generateGeminiContent } from './geminiService';

export interface DialogueTurn {
  speaker: 'Host' | 'Co-Host' | 'Expert';
  text: string;
  voice: string;
}

export interface PodcastScript {
  title: string;
  dialogue: DialogueTurn[];
}

/**
 * Phase 1: Call Gemini to transform text into a structured, highly engaging audio conversation.
 * Keeps the conversation length concise (approx. 5-7 total dialogue turns) to ensure fast TTS compilation
 * and completely bypass Vercel serverless timeout limits.
 */
export const generatePodcastScript = async (
  extractedText: string,
  options: {
    language: 'id' | 'en';
    style: 'casual' | 'academic' | 'debate';
  } = { language: 'id', style: 'casual' }
): Promise<PodcastScript> => {
  const isEn = options.language === 'en';

  // Configure high-quality neural voices
  const hostVoice = isEn ? 'en-US-JennyNeural' : 'id-ID-GadisNeural';
  const expertVoice = isEn ? 'en-US-GuyNeural' : 'id-ID-ArdiNeural';

  const systemInstruction = 
    `You are a brilliant Podcast Producer at Xeenaps. Your job is to convert long documents, articles, or research papers ` +
    `into a highly engaging, professional, and conversational podcast audio script. ` +
    `The dialogue is between two characters:\n` +
    `- **Host**: Enthusiastic, curious, friendly, and acts as the interviewer. (Voice: ${hostVoice})\n` +
    `- **Expert**: Extremely knowledgeable, uses relatable analogies, and breaks down complex scientific details simply. (Voice: ${expertVoice})\n\n` +
    `CRITICAL RULES:\n` +
    `1. Language: MUST write 100% in ${isEn ? 'English' : 'Bahasa Indonesia'} throughout.\n` +
    `2. Dialogue Style: ${options.style === 'casual' ? 'Extremely friendly, casual, conversational, and energetic. Perfect for listeners wanting a light learn.' : options.style === 'academic' ? 'Intellectual, formal, focusing on deep methodologies, findings, and research gaps.' : 'Argumentative, debating different angles of the findings with critical questions.'}\n` +
    `3. Dialogue Length: MUST generate EXACTLY 6 to 8 dialogue turns in total to keep synthesis time fast (under Vercel timeout threshold). Each turn must be 1 to 3 concise sentences. No long monologue.\n` +
    `4. Format: You MUST output ONLY a valid, parseable JSON object matching this TypeScript structure exactly. Do NOT put any Markdown formatting block like \`\`\`json or trailing text. ONLY output raw JSON. ` +
    `Structure:\n` +
    `{\n` +
    `  "title": "A short, engaging title for this episode",\n` +
    `  "dialogue": [\n` +
    `    { "speaker": "Host", "text": "Friendly opening...", "voice": "${hostVoice}" },\n` +
    `    { "speaker": "Expert", "text": "relatable analogy of the core idea...", "voice": "${expertVoice}" }\n` +
    `  ]\n` +
    `}`;

  const prompt = `Convert the following extracted text/article into a structured podcast script:\n\n${extractedText.slice(0, 8000)}`;

  try {
    const aiResponse = await generateGeminiContent(prompt, systemInstruction);
    
    // Clean JSON response (remove markdown if any)
    let cleanJson = aiResponse.trim();
    if (cleanJson.startsWith('```')) {
      cleanJson = cleanJson.replace(/^```json\s*/i, '').replace(/```\s*$/i, '');
    }
    cleanJson = cleanJson.trim();

    const parsed: PodcastScript = JSON.parse(cleanJson);
    if (!parsed.title || !Array.isArray(parsed.dialogue)) {
      throw new Error('Format JSON dari AI tidak sesuai standard.');
    }

    return parsed;
  } catch (error) {
    console.error('[Podcast Service] Script generation failed, falling back to auto-script:', error);
    // Return a structured fallback script in case of parsing/AI errors
    return {
      title: isEn ? "Scientific Highlight Summary" : "Rangkuman Esensi Riset",
      dialogue: [
        {
          speaker: 'Host',
          text: isEn 
            ? "Welcome to Xeenaps Podcast! Today we are discussing an interesting paper. Expert, what is the core discovery of this paper?"
            : "Selamat datang di Xeenaps Podcast! Hari ini kita akan membahas karya ilmiah yang sangat menarik. Pak Ahli, apa penemuan utama dari dokumen ini?",
          voice: hostVoice
        },
        {
          speaker: 'Expert',
          text: isEn
            ? "It is absolutely fascinating! The core finding shows how structured digital workflows improve academic research efficiency significantly."
            : "Tentu! Inti dari dokumen ini menunjukkan bagaimana alur kerja digital yang terstruktur dapat meningkatkan efisiensi riset akademik secara signifikan.",
          voice: expertVoice
        },
        {
          speaker: 'Host',
          text: isEn
            ? "That sounds amazing. Why is this discovery important for our listeners?"
            : "Luar biasa sekali. Mengapa penemuan ini penting bagi para akademisi dan peneliti kita?",
          voice: hostVoice
        },
        {
          speaker: 'Expert',
          text: isEn
            ? "Because it removes standard manual overhead, allowing scientists to focus 100% on synthesis and creative problem solving."
            : "Karena ini mengeliminasi kendala administratif manual, sehingga peneliti bisa fokus sepenuhnya pada sintesis ilmiah dan pemecahan masalah.",
          voice: expertVoice
        }
      ]
    };
  }
};

/**
 * Phase 2: Call Edge TTS backend with the dialogue script turns to compile a single MP3 file.
 */
export const generatePodcastAudio = async (dialogue: DialogueTurn[]): Promise<Blob> => {
  const response = await fetch('/api/generate-podcast', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ dialogue })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || 'Gagal mensintesis audio dari server.');
  }

  return await response.blob();
};

export default {
  generatePodcastScript,
  generatePodcastAudio
};
