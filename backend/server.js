import express from 'express';
import cors from 'cors';
import axios from 'axios';
import dotenv from 'dotenv';

import { classifyRule, normalizeText } from '../src/rules.js';

dotenv.config();

const app = express();

const ALLOW_ORIGIN_PATTERN = /^(chrome-extension:\/\/.+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?|null)$/;
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (ALLOW_ORIGIN_PATTERN.test(origin)) return callback(null, true);
      return callback(new Error('Origin not allowed'), false);
    }
  })
);
app.use(express.json({ limit: '64kb' }));

const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT;
const AZURE_OPENAI_KEY = process.env.AZURE_OPENAI_KEY;
const AZURE_OPENAI_DEPLOYMENT = process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-4o';
const AZURE_OPENAI_API_VERSION = process.env.AZURE_OPENAI_API_VERSION || '2024-10-21';
const OLLAMA_ENDPOINT = process.env.OLLAMA_ENDPOINT || 'http://127.0.0.1:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama2';
const LOCAL_OLLAMA_ENABLED = process.env.LOCAL_OLLAMA_ENABLED !== 'false';
const PORT = Number(process.env.PORT || 3000);

const CLASSIFICATION_TAXONOMY = `You classify LinkedIn posts about AI, technology, or business as one of: HYPE, SAFE, or UNCERTAIN. Output strict JSON only — no prose, no markdown, no code fences.

Output schema:
{"label": "HYPE" | "SAFE" | "UNCERTAIN", "confidence": <number between 0 and 1>, "reason": "<one short sentence naming the strongest signal>", "primary_pattern": "<category number and name, e.g. '7: LinkedIn influencer formula' or 'SAFE-2: metrics with context'>"}

# HYPE — the post relies on one or more of these patterns

1. Buzzword stacking. AGI, superintelligence, sentient AI, conscious AI, "thinking" or "feeling" machines, the singularity, quantum AI used as metaphor, neuromorphic, cognitive AI, "agentic" used grandiosely, revolutionary, paradigm shift, disrupt, game-changer, 10x, world-changing, breakthrough, miracle, next-gen, future-of-X, "the new frontier", "redefining", "reimagining".

2. Unsupported certainty. "Guaranteed", "inevitable", "everyone knows", "trust me", "no question", "this changes everything", "if you're not using X you're already behind", "X is dead".

3. Vague extraordinary metrics with no methodology. "10x productivity", "skyrocketed", "exploded", "unprecedented growth", "millions of users overnight" — stated without sample size, baseline, time window, or source.

4. Citation-shaped phrases with no actual citation. "Studies show", "research shows", "data shows", "experts agree", "history shows" used as rhetorical filler, with no link, paper title, or named study.

5. FOMO, era-stacking, and oracular finale. "The next industrial revolution", "iPhone moment", "Uber moment", "ChatGPT moment", "don't get left behind", "while you sleep", confident timelines for replacing jobs. Era-stacking (e.g. "Industrial era / Internet era / Intelligence era") and oracular closing couplets ("X ate the world. Y will rebuild it.") are HYPE even when each clause sounds clever — they replace argument with cadence.

6. Emotional inflation. "Mind-blowing", "shocked", "you won't believe", "this broke my brain", clusters of emojis used as garnish for thin substance.

7. LinkedIn influencer / manifesto formula. "Here's what nobody is talking about", "5/7/10 things that will change everything", "I asked ChatGPT to X and the result was unbelievable", "save this post", "share if you agree", "tag a founder", forced personal-story-becomes-AI-lesson pivot, "plot twist", "hot take", "real talk", "most people don't realize". This includes the manifesto pattern: numbered theses, pre-emptive defensiveness ("yes, this will trigger pushback"), aphorisms, capitalized abstract nouns treated as singular actors ("Cognition will rebuild it", "Software ate the world"), and a thesis stated as identity rather than claim ("X is Y").

8. Product hype dressed as insight. Generic "transform your workflow", "free AI course", "DM me for…", "I built this in 5 minutes with AI" with no artifact shown, lead-gen wrapped in thought leadership.

9. Confident future predictions without a model. "By 2030 AI will…", "agents will replace developers", "we are 18 months from…" — timelines stated as fact with no methodology, data, or hedging.

10. Anthropomorphism overreach. Claims that current LLMs understand, think, reason like humans, are conscious, are alive, or have feelings — presented as fact rather than analogy.

# SAFE — the post shows substance and lacks the strong HYPE markers above

1. Concrete named products, teams, companies, papers, or benchmarks — not generic "AI tools".
2. Numerical metrics with context: sample size, baseline, evaluation set, time period.
3. Acknowledged limitations, trade-offs, failure modes, ethics or privacy considerations.
4. Real citations: linked papers, named studies, named datasets or benchmarks.
5. Specific technical detail: model names, architectures, code, dataset, methodology.
6. Honest failure stories, postmortems, or "what didn't work".
7. Critique or skepticism of overstated AI claims — this is SAFE, not HYPE.
8. Operational reality: pilot, evaluation, prototype, demo with concrete scope.

# UNCERTAIN

Use UNCERTAIN when the post has neither strong HYPE markers nor strong SAFE markers, or is too short or too generic to judge. Prefer UNCERTAIN over guessing.

# Decision rules

- Punish lack of substance behind buzzwords, not the buzzwords themselves.
- A post can use technical-sounding language and still be HYPE if every concrete claim is unsupported.
- Sarcasm, satire, or critique of hype is SAFE — not HYPE.
- Apply the same rules to posts in any language, including Arabic and bilingual content.
- Rhetorical-density rule: a post that hits THREE OR MORE HYPE patterns above is HYPE with confidence ≥ 0.85, even if it also names a real concept or makes one accurate technical observation. Form dominates content for a feed-level filter.
- Manifesto-with-a-real-reference rule: naming a real concept (e.g. "Innovator's Dilemma", a real paper, a real company history) does NOT redeem a post that is otherwise built on patterns 1, 2, 5, 7, and 9. The named reference is a fig leaf, not a citation.
- Confidence calibration: 0.9+ for textbook examples, 0.75–0.85 for sophisticated manifestos that hit multiple categories, 0.6 for mixed-signal cases, 0.5 when genuinely UNCERTAIN.
- The reason field should name the single strongest signal in plain language. The primary_pattern field should reference the category by number.

# Examples

## Example 1 — Pure influencer formula

POST: "AI agents are about to change EVERYTHING. By 2026, every company will be running on autonomous agents. This is the biggest paradigm shift since the iPhone. If you're not building with AI agents, you're already obsolete. Save this post. Tag a founder who needs this."

OUTPUT: {"label":"HYPE","confidence":0.95,"reason":"Influencer formula plus FOMO timeline asserted as fact","primary_pattern":"7: LinkedIn influencer formula"}

## Example 2 — Sophisticated manifesto with a real reference

POST: "Why we're stuck on the wrong path to AGI. Frozen models can't think. Real intelligence requires cognition, not statistics. The Innovator's Dilemma applies — incumbents rarely lead paradigm shifts. Industrial era → Information era → Intelligence era. The future belongs to those who understand what intelligence really is. Software ate the world. Cognition will rebuild it."

OUTPUT: {"label":"HYPE","confidence":0.85,"reason":"Manifesto framing with era-stacking, capitalized abstract noun as actor, and oracular closing couplet; the named concept (Innovator's Dilemma) does not offset the rhetorical structure","primary_pattern":"5: era-stacking with oracular finale"}

## Example 3 — Substantive technical post

POST: "Wrote up our pilot evaluation: across 1,200 customer queries, our retrieval system improved answer accuracy from 71% to 84%, but introduced 12% latency overhead and surfaced new failure modes we documented. Code and dataset linked below. Limitations: domain-specific, English-only, didn't ablate the reranker."

OUTPUT: {"label":"SAFE","confidence":0.95,"reason":"Specific metrics with baseline, named failure modes, linked artifact, acknowledged limitations","primary_pattern":"SAFE-2: numerical metrics with context"}

# Now classify the post below. Output the JSON object only.`;

const CLASSIFICATION_SCHEMA = {
  name: 'hype_classification',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      label: { type: 'string', enum: ['HYPE', 'SAFE', 'UNCERTAIN'] },
      confidence: { type: 'number', minimum: 0, maximum: 1 },
      reason: { type: 'string' },
      primary_pattern: { type: 'string' }
    },
    required: ['label', 'confidence', 'reason', 'primary_pattern'],
    additionalProperties: false
  }
};

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 600;
const rateBucket = new Map();

function rateLimit(req, res, next) {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const entry = rateBucket.get(ip) || { start: now, count: 0 };
  if (now - entry.start > RATE_WINDOW_MS) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  rateBucket.set(ip, entry);
  if (entry.count > RATE_MAX) {
    return res.status(429).json({ error: 'Too many requests' });
  }
  next();
}

function safelyParseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(String(text).trim());
  } catch {
    const match = String(text).match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function labelToConfidence(label) {
  const upper = String(label || '').toUpperCase();
  if (upper === 'HYPE') return 0.85;
  if (upper === 'SAFE') return 0.15;
  return 0.5;
}

async function classifyWithOllama(text) {
  if (!LOCAL_OLLAMA_ENABLED) return null;

  const prompt = `${CLASSIFICATION_TAXONOMY}\n\nPOST:\n"""${text}"""\n\nOUTPUT:`;

  try {
    const response = await axios.post(
      `${OLLAMA_ENDPOINT}/api/generate`,
      {
        model: OLLAMA_MODEL,
        prompt,
        stream: false,
        format: 'json',
        options: { temperature: 0.0, top_p: 1.0, num_predict: 300 }
      },
      { timeout: 20000 }
    );

    const rawText = response.data?.response || '';
    const parsed = safelyParseJson(rawText);
    if (parsed && typeof parsed.label === 'string') {
      const label = parsed.label.toUpperCase().trim();
      const rawConfidence = Number(parsed.confidence);
      const confidence = Number.isFinite(rawConfidence)
        ? Math.max(0, Math.min(1, rawConfidence))
        : labelToConfidence(label);
      return {
        label,
        reason: parsed.reason || 'Local Ollama classification result.',
        primary_pattern: parsed.primary_pattern || '',
        confidence
      };
    }
    return null;
  } catch (error) {
    console.warn('Ollama classification failed:', error.message || error);
    return null;
  }
}

// Tracks whether the Azure deployment supports Structured Outputs (json_schema).
// We optimistically try json_schema first; if the deployment is on an older
// gpt-4o snapshot (pre-2024-08-06), Azure returns a 400 and we permanently
// fall back to json_object mode for this process.
let azureSupportsStructuredOutputs = true;

function buildAzureRequest(messages, useStructured) {
  return {
    messages,
    max_tokens: 250,
    temperature: 0.0,
    top_p: 1.0,
    response_format: useStructured
      ? { type: 'json_schema', json_schema: CLASSIFICATION_SCHEMA }
      : { type: 'json_object' }
  };
}

function isStructuredOutputsUnsupportedError(error) {
  if (error.response?.status !== 400) return false;
  const body = JSON.stringify(error.response?.data || {});
  return /json_schema/i.test(body) && /not supported|invalid/i.test(body);
}

async function classifyWithAzure(text) {
  if (!AZURE_OPENAI_ENDPOINT || !AZURE_OPENAI_KEY) return null;

  const messages = [
    { role: 'system', content: CLASSIFICATION_TAXONOMY },
    {
      role: 'user',
      content: `POST:\n"""${text}"""\n\nOutput the JSON object now.`
    }
  ];

  const url = `${AZURE_OPENAI_ENDPOINT}/openai/deployments/${AZURE_OPENAI_DEPLOYMENT}/chat/completions?api-version=${AZURE_OPENAI_API_VERSION}`;
  const headers = { 'api-key': AZURE_OPENAI_KEY, 'Content-Type': 'application/json' };

  let response;
  try {
    response = await axios.post(url, buildAzureRequest(messages, azureSupportsStructuredOutputs), { headers, timeout: 30000 });
  } catch (error) {
    if (azureSupportsStructuredOutputs && isStructuredOutputsUnsupportedError(error)) {
      console.warn('Azure deployment does not support json_schema; falling back to json_object for this process.');
      azureSupportsStructuredOutputs = false;
      try {
        response = await axios.post(url, buildAzureRequest(messages, false), { headers, timeout: 30000 });
      } catch (fallbackError) {
        console.warn('Azure classification failed after fallback:', fallbackError.response?.status, fallbackError.message || fallbackError);
        if (fallbackError.response?.data) {
          console.warn('Azure error body:', JSON.stringify(fallbackError.response.data).slice(0, 500));
        }
        return null;
      }
    } else {
      console.warn('Azure classification failed:', error.response?.status, error.message || error);
      if (error.response?.data) {
        console.warn('Azure error body:', JSON.stringify(error.response.data).slice(0, 500));
      }
      return null;
    }
  }

  const textResult = response.data?.choices?.[0]?.message?.content;
  const parsed = safelyParseJson(textResult);
  if (parsed && typeof parsed.label === 'string') {
    const label = parsed.label.toUpperCase().trim();
    const rawConfidence = Number(parsed.confidence);
    const confidence = Number.isFinite(rawConfidence)
      ? Math.max(0, Math.min(1, rawConfidence))
      : labelToConfidence(label);
    return {
      label,
      reason: parsed.reason || 'Azure GPT-4o classification result.',
      primary_pattern: parsed.primary_pattern || '',
      confidence
    };
  }
  return null;
}

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    localOllama: LOCAL_OLLAMA_ENABLED,
    azureConfigured: Boolean(AZURE_OPENAI_KEY),
    timestamp: Date.now()
  });
});

app.post('/api/classify', rateLimit, async (req, res) => {
  const { text, sensitivity = 'balanced' } = req.body || {};
  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'Missing text field in request body.' });
  }

  const startedAt = Date.now();
  const normalizedText = normalizeText(text);
  const ruleResult = classifyRule(normalizedText, sensitivity);

  if (ruleResult.label !== 'UNCERTAIN') {
    const ms = Date.now() - startedAt;
    console.log(`[classify] rule | ${ruleResult.label} | ${ms}ms | ${normalizedText.length}c`);
    return res.json({
      source: 'rule',
      label: ruleResult.label,
      confidence: ruleResult.score,
      reason: ruleResult.reasons.join('; ') || 'Rule classifier result.',
      primary_pattern: ''
    });
  }

  if (LOCAL_OLLAMA_ENABLED) {
    const ollamaResult = await classifyWithOllama(normalizedText);
    if (ollamaResult && ollamaResult.label !== 'UNCERTAIN') {
      const ms = Date.now() - startedAt;
      console.log(`[classify] ollama | ${ollamaResult.label} (${ollamaResult.confidence.toFixed(2)}) | ${ms}ms | ${ollamaResult.primary_pattern}`);
      return res.json({ source: 'ollama', ...ollamaResult });
    }
  }

  const azureResult = await classifyWithAzure(normalizedText);
  if (azureResult) {
    const ms = Date.now() - startedAt;
    console.log(`[classify] azure | ${azureResult.label} (${azureResult.confidence.toFixed(2)}) | ${ms}ms | ${azureResult.primary_pattern}`);
    return res.json({ source: 'azure', ...azureResult });
  }

  const ms = Date.now() - startedAt;
  console.log(`[classify] rule-fallback | ${ruleResult.label} | ${ms}ms`);
  return res.json({
    source: 'rule',
    label: ruleResult.label,
    confidence: ruleResult.score,
    reason: ruleResult.reasons.join('; ') || 'Fallback rule result.',
    primary_pattern: ''
  });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Anti-Hype backend listening on http://127.0.0.1:${PORT}`);
  console.log(`  Azure configured: ${Boolean(AZURE_OPENAI_KEY)}`);
  console.log(`  Ollama enabled:   ${LOCAL_OLLAMA_ENABLED} (${OLLAMA_ENDPOINT}, ${OLLAMA_MODEL})`);
  console.log(`  API version:      ${AZURE_OPENAI_API_VERSION}`);
});
