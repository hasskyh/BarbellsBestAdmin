import { fetchLatestWaWebVersion } from 'baileys';

// The fix for WhiskeySockets/Baileys#2733: that issue's 405 "client_too_old"
// disconnects came from an app hardcoding a WA Web version that went stale
// once Meta shipped a new one. fetchLatestWaWebVersion() scrapes the live
// client_revision straight off web.whatsapp.com/sw.js, and already falls
// back to Baileys' own bundled version internally if that scrape fails —
// so there's no hardcoded version anywhere in this app to go stale.
export async function resolveWaVersion() {
    const result = await fetchLatestWaWebVersion({});
    if (result.isLatest) {
        console.log(`Resolved live WhatsApp Web version: ${result.version.join('.')}`);
    } else {
        console.error(`Could not fetch the live WhatsApp Web version, falling back to Baileys' bundled version ${result.version.join('.')}:`, result.error);
    }
    return result.version;
}
