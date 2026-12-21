function pad(n) {
    return String(n).padStart(6, "0");
}
export function fileName(batch) {
    return `log/${batch.device}/${pad(batch.from)}-${pad(batch.to)}.jsonl`;
}
// The batch a path names, or undefined for any other path.
export function parseName(path) {
    const found = /^log\/([^/]+)\/(\d{6})-(\d{6})\.jsonl$/.exec(path);
    if (found === null)
        return undefined;
    const from = Number(found[2]);
    const to = Number(found[3]);
    if (from < 1 || from > to)
        return undefined;
    return { device: found[1] ?? "", from, to };
}
// Does this log hold every seq of the batch?
function hasAll(have, batch) {
    for (let seq = batch.from; seq <= batch.to; seq += 1) {
        if (!have.has(`${batch.device}/${seq}`))
            return false;
    }
    return true;
}
// Paths in the repo that hold a seq this log does not have (any device, own device too).
export function toPull(paths, log) {
    const have = new Set(log.map((e) => `${e.device}/${e.seq}`));
    return paths.filter((path) => {
        const batch = parseName(path);
        return batch !== undefined && !hasAll(have, batch);
    });
}
// This device's events with seq above the highest `to` of its own files in the repo, in seq order.
export function toPush(paths, log, device) {
    const pushed = paths.reduce((top, path) => {
        const batch = parseName(path);
        return batch !== undefined && batch.device === device ? Math.max(top, batch.to) : top;
    }, 0);
    return log.filter((e) => e.device === device && e.seq > pushed).sort((a, b) => a.seq - b.seq);
}
