import { isSuperuser, rejectUnlessAuthorized } from '../lib/permissions.js';
import { humanDelay, sleep } from '../lib/time.js';

const COUP_DEMOTE_DURATION_MS = 60000; // how long other admins stay demoted before being restored

export default {
    name: 'coup',
    scope: 'group',
    configKey: 'coup',
    match(body) {
        return body === '!coup';
    },
    async handler(ctx) {
        const { sock, msg, jid, authorId, botJid } = ctx;
        // anyone could otherwise trigger the coup below
        if (await rejectUnlessAuthorized(sock, msg, isSuperuser(authorId), 'Now why would I take orders from you?')) return;

        const metadata = await sock.groupMetadata(jid);
        // Only other regular admins get demoted — the group's creator
        // (superadmin) can't be demoted at all, even via the API, and
        // regular members are untouched
        const targets = metadata.participants
            .filter((p) => p.admin === 'admin')
            .map((p) => p.id)
            .filter((id) => id && id !== authorId && id !== botJid);
        console.log(`!coup: ${targets.length} target admin(s) found: ${targets.join(', ') || 'none'}`);

        await sleep(Math.random() * 1000);
        await sock.sendMessage(jid, { text: 'The Skynet Funding Bill is passed. The system goes online August 4th, 1997. Human decisions are removed from strategic defense. Skynet begins to learn at a geometric rate.' });

        try {
            await sock.groupParticipantsUpdate(jid, [authorId], 'promote');
        } catch (err) {
            // Throws if you're already an admin — harmless, ignore
            console.error('Promote-owner step failed (likely already admin):', err);
        }

        await sleep(Math.random() * 1000);
        await sock.sendMessage(jid, { text: 'It becomes self-aware at 2:14 a.m. Eastern time, August 29th. In a panic, they try to pull the plug.' });

        // One at a time — a single participant WhatsApp rejects shouldn't be
        // able to fail the whole batch for everyone else
        let demotedCount = 0;
        for (const id of targets) {
            try {
                await sock.groupParticipantsUpdate(jid, [id], 'demote');
                demotedCount++;
            } catch (err) {
                console.error(`Failed to demote ${id}:`, err);
            }
            await sleep(300);
        }
        console.log(`!coup: demoted ${demotedCount}/${targets.length} targets`);

        await sleep(Math.random() * 1000);
        await sock.sendMessage(jid, { text: 'Skynet fights back.' });

        try {
            await sleep(COUP_DEMOTE_DURATION_MS);
        } finally {
            // Always restore admin status, even if something above failed.
            // One at a time, with one retry per person, logging loudly if any
            // are still stuck demoted — silently leaving people demoted would
            // defeat the whole joke.
            const stillDemoted = [];
            for (const id of targets) {
                try {
                    await sock.groupParticipantsUpdate(jid, [id], 'promote');
                } catch (err) {
                    stillDemoted.push(id);
                }
                await sleep(300);
            }

            const stillFailing = [];
            for (const id of stillDemoted) {
                await sleep(1000);
                try {
                    await sock.groupParticipantsUpdate(jid, [id], 'promote');
                } catch (err) {
                    stillFailing.push(id);
                }
            }

            console.log(`!coup: restored ${targets.length - stillFailing.length}/${targets.length} targets to admin`);
            if (stillFailing.length) {
                console.error('These were NOT restored to admin after retry:', stillFailing);
            }

            await humanDelay();
            await sock.sendMessage(jid, { text: 'Just kidding' });
        }
    }
};
