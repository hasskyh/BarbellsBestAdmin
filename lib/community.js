import { phoneJidFor, recordLidMappings } from './lidMapping.js';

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
    // Participant nodes in a lid-addressed group carry both forms: id is the
    // lid, jid the phone number. This is the only bulk source of that pairing,
    // and lib/lidMapping.js explains why it matters.
    const learned = recordLidMappings((metadata.participants || []).map((p) => [p.id, p.jid]));
    if (learned) console.log(`Learned ${learned} lid -> phone mapping(s) from ${metadata.id}`);

    const facts = {
        communityJid: metadata.linkedParent || null,
        isAnnouncement: Boolean(metadata.isCommunityAnnounce)
    };
    groupFactsCache.set(metadata.id, facts);
    // addressingMode is logged but not acted on: a subgroup addressed by lid
    // whose parent is addressed by pn (or vice versa) is the likeliest reason
    // a community-scoped call rejects a participant jid that the group-scoped
    // one accepts, and there's no lid/pn mapping in Baileys 6.7.x to fix it up.
    console.log(`Group facts for ${metadata.id}: community=${facts.communityJid ?? 'none'}, announcementChat=${facts.isAnnouncement}, addressing=${metadata.addressingMode ?? 'unknown'}`);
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
// The parent-group call is attempted with the phone-number jid rather than the
// lid: with the lid, WhatsApp answers 500 every single time, which is what made
// community bans quietly degrade to single-group ones for weeks. If it fails
// anyway, the sweep is the honest fallback — group-scoped removal is known to
// work, so doing it across the community's groups gets the same result without
// depending on the parent call at all.
export async function removeFromCommunity(sock, groupJid, targetId) {
    const communityJid = await resolveCommunityJid(sock, groupJid);

    if (communityJid) {
        // Falls back to the lid when the phone number was never seen — no
        // worse than what it did before
        const communityTarget = phoneJidFor(targetId) ?? targetId;
        try {
            const [result] = await sock.communityParticipantsUpdate(communityJid, [communityTarget], 'remove');
            if (result?.status === '200') {
                console.log(`Removed ${targetId} from community ${communityJid} as ${communityTarget} (posted in ${groupJid})`);
                return 'community';
            }
            console.error(`Community removal of ${communityTarget} from ${communityJid} returned status ${result?.status ?? 'unknown'} — sweeping its groups instead`);
        } catch (err) {
            console.error(`Community removal of ${communityTarget} from ${communityJid} failed — sweeping its groups instead:`, err);
        }

        const groups = groupsInCommunity(communityJid);
        if (groups.length > 1) {
            let removed = 0;
            for (const memberGroupJid of groups) {
                try {
                    const [result] = await sock.groupParticipantsUpdate(memberGroupJid, [targetId], 'remove');
                    // 404 just means they weren't in that one
                    if (result?.status === '200') removed++;
                    else console.log(`Sweep: ${memberGroupJid} answered ${result?.status ?? 'unknown'} for ${targetId}`);
                } catch (err) {
                    console.error(`Sweep: failed to remove ${targetId} from ${memberGroupJid}:`, err);
                }
            }
            console.log(`Swept ${targetId} out of ${removed}/${groups.length} groups in community ${communityJid}`);
            if (removed) return 'sweep';
        }
    }

    const [result] = await sock.groupParticipantsUpdate(groupJid, [targetId], 'remove');
    if (result?.status !== '200') {
        console.error(`Group removal of ${targetId} from ${groupJid} returned status ${result?.status ?? 'unknown'}`);
    }
    return 'group';
}
