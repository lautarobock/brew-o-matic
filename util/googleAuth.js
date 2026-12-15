/**
 * Verificacion de ID tokens emitidos por Google Identity Services (GIS).
 *
 * El front recibe un JWT ("credential") firmado por Google y lo manda al
 * backend. Aca lo validamos contra el endpoint tokeninfo de Google, que
 * chequea firma y expiracion, y ademas controlamos que el token haya sido
 * emitido para NUESTRO client id. Asi el backend ya no confia ciegamente
 * en un google_id que manda el navegador. Se aceptan tokens de la web y
 * de la app Android (cada una tiene su propio client id).
 *
 * No agrega dependencias: usa el modulo https de Node (compatible Node 12).
 */
var https = require('https');

// Client id del boton de login de la web (se expone al front).
var DEFAULT_CLIENT_ID = '819410194566.apps.googleusercontent.com';
// Otros client ids cuyos tokens tambien aceptamos: el "web client id" que usa
// la app Android (Credential Manager) como serverClientId.
var DEFAULT_EXTRA_CLIENT_IDS = ['364007043780-4d9iarpudskie4hlnppuk6s3rj65okae.apps.googleusercontent.com'];
var VALID_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
var TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo?id_token=';
var TIMEOUT_MS = 5000;

function clientId() {
    return process.env.GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID;
}

function parseList(value) {
    return String(value).split(',').map(function(id) { return id.trim(); }).filter(Boolean);
}

/**
 * Audiences validas para un ID token: el client id de la web mas los extra
 * (GOOGLE_EXTRA_CLIENT_IDS, separados por coma; por defecto el de la app).
 */
function allowedClientIds() {
    var extra = process.env.GOOGLE_EXTRA_CLIENT_IDS !== undefined ?
        parseList(process.env.GOOGLE_EXTRA_CLIENT_IDS) : DEFAULT_EXTRA_CLIENT_IDS;
    return [clientId()].concat(extra);
}

function fetchTokenInfo(idToken, cb) {
    var req = https.get(TOKENINFO_URL + encodeURIComponent(idToken), function(res) {
        var body = '';
        res.setEncoding('utf8');
        res.on('data', function(chunk) { body += chunk; });
        res.on('end', function() {
            if (res.statusCode !== 200) {
                return cb(new Error('Token de Google invalido'));
            }
            try {
                cb(null, JSON.parse(body));
            } catch (e) {
                cb(new Error('Respuesta invalida de Google'));
            }
        });
    });
    req.setTimeout(TIMEOUT_MS, function() {
        req.abort();
    });
    req.on('error', function(err) {
        cb(err);
    });
}

/**
 * Valida los claims del token. Devuelve un mensaje de error o null.
 */
function validateClaims(info) {
    if (allowedClientIds().indexOf(info.aud) === -1) return 'El token no fue emitido para esta aplicacion';
    if (VALID_ISSUERS.indexOf(info.iss) === -1) return 'Emisor del token invalido';
    if (!info.exp || Number(info.exp) * 1000 < Date.now()) return 'El token de Google expiro';
    if (!info.sub) return 'El token no identifica a ningun usuario';
    return null;
}

/**
 * verifyIdToken(idToken, cb) -> cb(err, profile)
 * profile: { googleId, email, emailVerified, name, picture }
 */
exports.verifyIdToken = function(idToken, cb) {
    if (!idToken || typeof idToken !== 'string') {
        return cb(new Error('Falta el token de Google'));
    }
    fetchTokenInfo(idToken, function(err, info) {
        if (err) return cb(err);
        var claimsError = validateClaims(info);
        if (claimsError) return cb(new Error(claimsError));
        cb(null, {
            googleId: info.sub,
            email: info.email,
            emailVerified: info.email_verified === true || info.email_verified === 'true',
            name: info.name,
            picture: info.picture
        });
    });
};

exports.clientId = clientId;
exports.allowedClientIds = allowedClientIds;

// Expuesto para tests
exports._validateClaims = validateClaims;
