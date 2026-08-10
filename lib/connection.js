// A live pointer to the current socket. Reminder timers can fire long after
// they were scheduled, possibly after a reconnect has replaced the socket
// instance entirely — reading through this at fire-time (rather than
// closing over whatever `sock` was current when scheduled) means they always
// use whichever connection is actually live.
let currentSock = null;

export function setSock(sock) {
    currentSock = sock;
}

export function getSock() {
    return currentSock;
}
