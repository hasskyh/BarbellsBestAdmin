// Read lazily (not cached at module load) — see the note in giphy.js about
// env vars and ESM module-evaluation order. Runs entirely locally on purpose
// (see lib/topicSummarizer.js) — never point this at a hosted endpoint.
function ollamaUrl() {
    return process.env.OLLAMA_URL || 'http://localhost:11434';
}

// Small + fast — good enough for a 2-6 word topic label from a handful of
// short chat messages. Swap if quality suffers on your hardware.
const OLLAMA_MODEL = 'llama3.2:3b';

const TOPIC_PROMPT_PREFIX = `Below is a snippet of a group chat conversation. Reply with ONLY a short topic phrase (2-6 words, lowercase, no punctuation, no quotes, no preamble like "the topic is") describing what was discussed. Do not include anyone's name in the phrase.

Conversation:
`;

// Small local models follow instructions less reliably than hosted ones —
// strip preamble/quotes/extra lines a bigger model wouldn't have added.
function cleanTopicPhrase(raw) {
    if (!raw) return undefined;

    let phrase = raw
        .split('\n')[0]
        .replace(/^["'\s]+|["'.\s]+$/g, '')
        .replace(/^(the\s+)?topic(\s+phrase)?(\s+is|\s+was)?:?\s*/i, '')
        .trim()
        .toLowerCase(); // always sits mid-sentence in the rendered bullet

    if (phrase.length > 60) phrase = phrase.slice(0, 60).trim();
    return phrase || undefined;
}

// `messages` is [{ authorName, body }] for a single closed session. Returns
// a short topic phrase, or undefined if Ollama's unreachable or produced
// nothing usable — the caller leaves that session unpruned for a retry.
export async function nameTopic(messages) {
    const startedAt = Date.now();
    const transcript = messages.map((m) => `${m.authorName}: ${m.body}`).join('\n');
    const prompt = `${TOPIC_PROMPT_PREFIX}${transcript}\n\nTopic phrase:`;

    const res = await fetch(`${ollamaUrl()}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: OLLAMA_MODEL, prompt, stream: false })
    });
    const data = await res.json();
    const topic = cleanTopicPhrase(data?.response);
    const tookMs = Date.now() - startedAt;

    console.log(topic ? `Ollama named a topic: "${topic}" (${tookMs}ms)` : `Ollama produced nothing usable (${tookMs}ms)`);
    return topic;
}
