// Parked here deliberately — NOT in commands/, since that folder is
// auto-loaded by filename (see index.js's loadModules), so sitting there
// would make !summarise live again. This is the whole !summarise test
// feature's command half, kept working and ready, but disconnected from
// the running bot for now.
//
// To reactivate:
//   1. Move this file back to commands/summarise.js
//   2. In index.js, restore:
//        import { recordTranscriptMessage } from './lib/transcript.js';
//        import { startTopicSummarizerLoop } from './lib/topicSummarizer.js';
//      and, in the messages.upsert loop right after the fromMe check:
//        if (config.summarise) recordTranscriptMessage(msg);
//      and, near the reminder-scheduling loop at the bottom:
//        startTopicSummarizerLoop();
//   3. In lib/config.js's DEFAULT_CONFIG, restore: summarise: true,
//
// Everything else (lib/transcript.js, lib/topics.js, lib/ollama.js,
// lib/topicSummarizer.js) was left untouched — none of it does anything
// unless index.js calls into it, so it's harmless sitting there either way.

import { getTodaysSessions } from './topics.js';
import { displayName } from './names.js';
import { formatSpokenDuration } from './time.js';
import { reply } from './wa.js';

// Sessions are only ever stored with 2+ participants (see
// lib/topicSummarizer.js — solo sessions are dropped before storage), so
// this only has to choose between exactly-2 and 3-or-more.
function renderBullet(session) {
    const { topic, participantIds, startedAt, endedAt } = session;

    if (participantIds.length === 2) {
        const [nameA, nameB] = participantIds.map(displayName);
        return `- ${nameA} and ${nameB} discussed ${topic} for ${formatSpokenDuration(endedAt - startedAt)}`;
    }

    return `- The topic of ${topic} was discussed among multiple members`;
}

export default {
    name: 'summarise',
    scope: 'group',
    configKey: 'summarise',
    match(body) {
        return body.trim().toLowerCase() === '!summarise';
    },
    async handler(ctx) {
        const { sock, msg, jid } = ctx;

        const sessions = getTodaysSessions(jid);
        if (!sessions.length) {
            await reply(sock, msg, 'No topics discussed yet today.');
            return;
        }

        await reply(sock, msg, sessions.map(renderBullet).join('\n'));
    }
};
