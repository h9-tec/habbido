export const HYPE_PATTERNS = [
  /\bAGI\b/i,
  /\b(quantum|autonomous|revolutionary|disrupt|game[- ]?changer|next[- ]?gen|world[- ]?changing)\b/i,
  /\b(10x|unprecedented|once in a lifetime|once-in-a-lifetime|no[- ]?code|zero[- ]?code|future of AI)\b/i,
  /\b(guarantee|guaranteed|inevitable|everyone knows|trust me)\b/i,
  /\b(no evidence|without evidence|no data)\b/i,
  /\b(breakthrough|miracle|superintelligence|cognitive agent|sentient AI)\b/i
];

export const SAFE_PATTERNS = [
  /\b(metric|customer|case study|ROI|revenue|uptime|accuracy|benchmarks?)\b/i,
  /\b(paper|experiment|demo|prototype|pilot|evaluation|research)\b/i,
  /\b(limitations?|trade[- ]offs?|challenges|ethical|privacy)\b/i,
  /\b(data shows|studies show|research shows)\b/i
];

export const SENSITIVITY_THRESHOLDS = {
  strict: { hype: 0.7, safe: 0.35 },
  balanced: { hype: 0.8, safe: 0.2 },
  lenient: { hype: 0.9, safe: 0.1 }
};

export function normalizeText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function countMatches(patterns, text) {
  return patterns.reduce((count, pattern) => (pattern.test(text) ? count + 1 : count), 0);
}

export function classifyRule(rawText, sensitivity = 'balanced') {
  const text = normalizeText(rawText);
  const hypeMatches = countMatches(HYPE_PATTERNS, text);
  const safeMatches = countMatches(SAFE_PATTERNS, text);
  const thresholds = SENSITIVITY_THRESHOLDS[sensitivity] || SENSITIVITY_THRESHOLDS.balanced;

  let score = 0.5;
  score += hypeMatches * 0.16;
  score -= safeMatches * 0.18;
  score = Math.max(0, Math.min(1, score));

  const reasons = [];
  if (hypeMatches > 0) reasons.push('Detected hype language.');
  if (safeMatches > 0) reasons.push('Detected evidence or technical signal.');

  if (score >= thresholds.hype) return { score, label: 'HYPE', reasons };
  if (score <= thresholds.safe) return { score, label: 'SAFE', reasons };
  return { score, label: 'UNCERTAIN', reasons };
}
