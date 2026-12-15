/**
 * Limite simple en memoria: hasta `max` usos por clave cada `windowMs`.
 * Alcanza para un solo proceso; se reinicia junto con el server.
 */
module.exports = function rateLimit(max, windowMs) {
    var hits = {};

    function clean(now) {
        Object.keys(hits).forEach(function(key) {
            if (now - hits[key].since >= windowMs) delete hits[key];
        });
    }

    /** Registra un uso. Devuelve false si la clave ya llego al limite. */
    return function allow(key, now) {
        now = now || Date.now();
        clean(now);
        var hit = hits[key] = hits[key] || { since: now, count: 0 };
        if (hit.count >= max) return false;
        hit.count++;
        return true;
    };
};
