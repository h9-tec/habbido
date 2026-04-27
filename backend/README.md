# Habbido — Backend

The seal-issuing authority behind [Habbido](../README.md). Express + axios + the classification taxonomy.

## Setup

```bash
cp .env.example .env
# fill in AZURE_OPENAI_KEY
npm install
npm start
```

## Endpoints

- `GET /health` — status check (the popup uses this for the green/red dot)
- `POST /api/classify` — classify a post

### Request

```json
{ "text": "post content", "sensitivity": "strict" | "balanced" | "lenient" }
```

### Response

```json
{
  "source": "rule" | "ollama" | "azure",
  "label": "HYPE" | "SAFE" | "UNCERTAIN",
  "confidence": 0.85,
  "reason": "short explanation",
  "primary_pattern": "5: era-stacking with oracular finale"
}
```

## Tuning

The full taxonomy, the few-shot examples, and the decision rules live in `server.js` as the `CLASSIFICATION_TAXONOMY` constant. Tune there.

The regex rule layer is in `../src/rules.js` (shared with the extension).
