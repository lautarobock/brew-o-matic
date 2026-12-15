/**
 * Lo que comparten el registro con email y la recuperacion de contraseña.
 */
var crypto = require('crypto');
var passwords = require('./password.js');
var rateLimit = require('./rateLimit.js');

var DEFAULT_APP_URL = 'https://www.brew-o-matic.com.ar';
var EMAIL_REGEX = /^[^\s@,;:<>()"\\]+@[^\s@,;:<>()"\\]+\.[^\s@,;:<>()"\\]+$/;
var MAX_EMAIL_LENGTH = 254;
var MIN_PASSWORD_LENGTH = 6;
var MAX_PASSWORD_LENGTH = 200;

// Limite compartido entre registro y recuperacion
var allowIp = rateLimit(20, 60 * 60 * 1000);

exports.text = function(value) {
    return typeof value === 'string' ? value : '';
};

exports.newToken = function() {
    return crypto.randomBytes(32).toString('hex');
};

exports.hashToken = function(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
};

/**
 * El token va despues del # para que no quede en los logs del server. La URL
 * sale de la configuracion y no del header Host, que lo maneja el cliente.
 */
exports.pageUrl = function(page, token) {
    return (process.env.APP_URL || DEFAULT_APP_URL).replace(/\/+$/, '') + '/' + page + '/#' + token;
};

/** Registra un pedido de esta IP. Devuelve false si ya hizo demasiados. */
exports.allowRequest = function(req) {
    // Heroku agrega la IP real al final; lo anterior lo puede inventar el cliente
    var forwarded = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    return allowIp(forwarded || req.connection.remoteAddress);
};

/** Las validaciones devuelven un mensaje de error o null. */
exports.validateEmail = function(email) {
    return email && email.length <= MAX_EMAIL_LENGTH && EMAIL_REGEX.test(email) ? null : 'Ingresá un email válido';
};

exports.validatePassword = function(password) {
    return password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH ? null :
        'La contraseña debe tener entre ' + MIN_PASSWORD_LENGTH + ' y ' + MAX_PASSWORD_LENGTH + ' caracteres';
};

exports.hashPassword = function(password) {
    return new Promise(function(resolve, reject) {
        passwords.hash(password, function(err, hashed) {
            if (err) reject(err); else resolve(hashed);
        });
    });
};

/** Express 3 no atrapa los errores de funciones async. */
exports.handleErrors = function(handler) {
    return function(req, res) {
        handler(req, res).catch(function(err) {
            console.log('Error en ' + req.path + ':', err);
            if (!res.headersSent) res.status(500).send({ error: 'Hubo un problema. Intentá nuevamente.' });
        });
    };
};

exports.TOO_MANY_REQUESTS = 'Hiciste demasiados intentos. Probá de nuevo en una hora.';
exports.WAIT_A_MINUTE = 'Ya te mandamos un mail. Esperá un minuto para pedir otro.';
