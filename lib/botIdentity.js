import { jidNormalizedUser } from 'baileys';

// The bot answers to two different jids. sock.user.id is its phone-number
// form (<number>@s.whatsapp.net), while sock.user.lid is the anonymous
// <lid>@lid form WhatsApp uses inside lid-addressed groups — which is what
// every group in this community is, so the lid is the one that actually turns
// up as a reply target, a mention, or a message author there. Baileys hands
// both over at login (creds.me.id / creds.me.lid), device suffix included,
// hence the normalize.
//
// A guard comparing only against the phone-number form silently lets the
// lid-addressed one through, which is how the bot ended up duellable despite
// the "I don't duel" check.
const botJids = new Set();

export function setBotIdentity(user) {
    botJids.clear();
    for (const raw of [user?.id, user?.lid]) {
        if (raw) botJids.add(jidNormalizedUser(raw));
    }
    console.log(`Bot identity: ${[...botJids].join(', ') || 'unknown'}`);
}

export function isBot(jid) {
    return Boolean(jid) && botJids.has(jid);
}
