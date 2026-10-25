import { getSock } from './connection.js';
import { recordLidMappings } from './lidMapping.js';
import { isBot } from './botIdentity.js';
import { sleep } from './time.js';

// Community-wide moderation. A WhatsApp community is a parent group that
// each of its subgroups links back to (`linkedParent` on the subgroup's
// metadata), and removing someone from that parent is what ejects them from
// the community as a whole rather than just the one chat. Baileys exposes it
// as communityParticipantsUpdate — the same w:g2 iq as
// groupParticipantsUpdate, addressed to the parent instead.

// Everything here needs a group's metadata, which is a round trip to
// WhatsApp we don't want on every message, so the two facts we care about
// are fetched together and cached for the life of the process: a group's
// community membership and its announcement-chat status effectively never
// change. Failed lookups aren't cached, so a transient error just means we
// ask again next time.
const groupFactsCache = new Map();

// The full metadata, kept for a different reason: Baileys re-queries the
// server for a group's participant list before every single group message it
// sends, which is a stream of <iq type='get'> the server sees on top of the
// messages themselves. Handing it this cache through the socket's
// cachedGroupMetadata hook (see index.js) removes that entirely. A miss is
// safe — Baileys just fetches for itself — so the only real risk is a stale
// participant list, which refreshGroupMetadata below exists to prevent.
const metadataCache = new Map();

async function groupFacts(sock, groupJid) {
    const cached = groupFactsCache.get(groupJid);
    if (cached) return cached;

    let metadata;
    try {
        metadata = await sock.groupMetadata(groupJid);
    } catch (err) {
        console.error(`Failed to fetch group metadata for ${groupJid}:`, err);
        return { communityJid: null, isAnnouncement: false };
    }

    return recordGroupFacts(metadata);
}

// isCommunityAnnounce is Baileys' name for WhatsApp's "default sub group"
// flag, which is what marks a community's announcement chat specifically —
// not just any admins-only group.
function recordGroupFacts(metadata) {
    if (Array.isArray(metadata.participants)) metadataCache.set(metadata.id, metadata);

    // Participant nodes in a lid-addressed group carry both forms: id is the
    // lid, jid the phone number. This is the only bulk source of that pairing,
    // and lib/lidMapping.js explains why it matters.
    // participant.phoneNumber in Baileys 7.x, participant.jid in 6.7.x
    recordLidMappings((metadata.participants || []).map((p) => [p.id, p.phoneNumber ?? p.jid]));

    const facts = {
        communityJid: metadata.linkedParent || null,
        isAnnouncement: Boolean(metadata.isCommunityAnnounce)
    };
    groupFactsCache.set(metadata.id, facts);
    return facts;
}

// index.js already sweeps every group the bot is in once connected, and that
// response carries this same metadata — so seed the cache from it instead of
// paying a lookup on each group's first message.
export function primeGroupFacts(metadataById) {
    for (const metadata of Object.values(metadataById ?? {})) {
        if (metadata?.id) recordGroupFacts(metadata);
    }
}

// Every group the bot is in that belongs to this community, from whatever the
// facts cache has learned so far (primed for all of them at connect, see
// index.js). The announcement chat included — being ejected from a community
// means being out of that too.
function groupsInCommunity(communityJid) {
    const groups = [];
    for (const [groupJid, facts] of groupFactsCache) {
        if (facts.communityJid === communityJid) groups.push(groupJid);
    }
    return groups;
}

// Passed to makeWASocket as cachedGroupMetadata
export async function cachedGroupMetadata(groupJid) {
    return metadataCache.get(groupJid);
}

// Whether authorId holds WhatsApp admin (or superadmin) rights in this
// specific group. Backs the superuser-tier exemption for chat admins — see
// lib/permissions.js. Falls back to a live fetch on a cache miss rather than
// assuming "no": a wrong "not admin" here silently blocks every superuser
// command for a real admin.
export async function isGroupAdmin(sock, groupJid, authorId) {
    let metadata = metadataCache.get(groupJid);
    if (!metadata) {
        try {
            metadata = await sock.groupMetadata(groupJid);
            recordGroupFacts(metadata);
        } catch (err) {
            console.error(`Failed to fetch group metadata for ${groupJid} (admin check):`, err);
            return false;
        }
    }
    const participant = metadata.participants?.find((p) => p.id === authorId);
    return participant?.admin === 'admin' || participant?.admin === 'superadmin';
}

// Whether the bot holds admin rights in a group, judged from the cached
// participant list. Unknown (never fetched) counts as yes: better one wasted
// attempt than silently skipping a group the bot could have cleared.
function botIsAdminIn(groupJid) {
    const metadata = metadataCache.get(groupJid);
    if (!metadata?.participants) return true;
    const me = metadata.participants.find((p) => isBot(p.id));
    if (!me) return true;
    return me.admin === 'admin' || me.admin === 'superadmin';
}

// Someone joined or left, so the cached participant list is wrong. Refetched
// rather than merely dropped: dropping it would send Baileys back to the
// server before every message until something repopulated it, which is the
// traffic this cache exists to avoid. One query per membership change instead.
export async function refreshGroupMetadata(groupJid) {
    const sock = getSock();
    if (!sock) {
        metadataCache.delete(groupJid);
        return;
    }
    try {
        recordGroupFacts(await sock.groupMetadata(groupJid));
    } catch (err) {
        // Better a miss than a stale list
        metadataCache.delete(groupJid);
        console.error(`Failed to refresh group metadata for ${groupJid}:`, err);
    }
}

export async function resolveCommunityJid(sock, groupJid) {
    return (await groupFacts(sock, groupJid)).communityJid;
}

// True only for a community's announcement chat. Filters sit that one out
// (see index.js) — it's the admin broadcast channel, so moderating it would
// just mean policing the people running the community.
export async function isAnnouncementGroup(sock, groupJid) {
    return (await groupFacts(sock, groupJid)).isAnnouncement;
}

// A community admin holds admin rights across the community rather than in
// one chat, and WhatsApp grants it the same way it grants group admin — by
// promoting the person in the parent group. Returns whether that landed, so
// callers can say which scope they actually managed to change; a false here
// isn't fatal, it just means the caller's own group-level promote/demote is
// all that took effect (no community, or the bot isn't a community admin).
async function communityRoleUpdate(sock, groupJid, targetId, action) {
    const communityJid = await resolveCommunityJid(sock, groupJid);
    if (!communityJid) return false;

    try {
        const [result] = await sock.communityParticipantsUpdate(communityJid, [targetId], action);
        if (result?.status === '200') {
            console.log(`Applied ${action} to ${targetId} across community ${communityJid} (asked for in ${groupJid})`);
            return true;
        }
        console.error(`Community ${action} of ${targetId} in ${communityJid} returned status ${result?.status ?? 'unknown'} — ${groupJid} only`);
    } catch (err) {
        console.error(`Community ${action} of ${targetId} in ${communityJid} failed — ${groupJid} only:`, err);
    }
    return false;
}

export function promoteToCommunityAdmin(sock, groupJid, targetId) {
    return communityRoleUpdate(sock, groupJid, targetId, 'promote');
}

export function demoteFromCommunityAdmin(sock, groupJid, targetId) {
    return communityRoleUpdate(sock, groupJid, targetId, 'demote');
}

// One removal, tried three ways, widest first. Returns 'community' (ejected
// from the community itself), 'sweep' (out of every one of its groups the bot
// can reach, which is the same thing from the inside), or 'group'.
//
// The parent-group call has never once succeeded here — WhatsApp answers 500,
// which is its catch-all for "no" and covers a rights problem just as much as a
// malformed request. The sweep is what actually delivers the outcome:
// group-scoped removal demonstrably works, so doing it across the community's
// groups gets someone out of all of them without depending on the parent call.
export async function removeFromCommunity(sock, groupJid, targetId) {
    const communityJid = await resolveCommunityJid(sock, groupJid);

    if (communityJid) {
        // By lid, not by phone number: a phone-number jid in a lid-addressed
        // group is what got the session terminated twice on 2026-08-20, and
        // these parents are lid-addressed too. A failure here is expected (see
        // above) and the sweep covers for it, so it isn't logged.
        try {
            const [result] = await sock.communityParticipantsUpdate(communityJid, [targetId], 'remove');
            if (result?.status === '200') {
                console.log(`Removed ${targetId} from community ${communityJid} (posted in ${groupJid})`);
                return 'community';
            }
        } catch (err) {
            // fall through to the sweep
        }

        const groups = groupsInCommunity(communityJid);
        if (groups.length > 1) {
            // Groups the bot isn't an admin of answer 401 (reported as a 500),
            // and hammering all of them back to back draws 429s — so those are
            // skipped up front and the rest are paced. 404 just means the
            // person wasn't in that one. One summary line for the whole sweep.
            let removed = 0;
            const skipped = [];
            const failed = [];
            for (const memberGroupJid of groups) {
                if (!botIsAdminIn(memberGroupJid)) {
                    skipped.push(memberGroupJid);
                    continue;
                }
                try {
                    const [result] = await sock.groupParticipantsUpdate(memberGroupJid, [targetId], 'remove');
                    if (result?.status === '200') removed++;
                    else if (result?.status !== '404') failed.push(`${memberGroupJid} (${result?.status ?? 'unknown'})`);
                } catch (err) {
                    failed.push(`${memberGroupJid} (${err?.output?.statusCode ?? err?.message ?? 'error'})`);
                }
                await sleep(500);
            }
            const notes = [
                skipped.length && `bot not admin in ${skipped.length}`,
                failed.length && `failed: ${failed.join(', ')}`
            ].filter(Boolean);
            console.log(`Swept ${targetId} out of ${removed}/${groups.length} groups in community ${communityJid}${notes.length ? ` — ${notes.join('; ')}` : ''}`);
            if (removed) return 'sweep';
        }
    }

    const [result] = await sock.groupParticipantsUpdate(groupJid, [targetId], 'remove');
    if (result?.status !== '200') {
        console.error(`Group removal of ${targetId} from ${groupJid} returned status ${result?.status ?? 'unknown'}`);
    }
    return 'group';
}
