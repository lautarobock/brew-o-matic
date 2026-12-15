/**
 * Registro con email y contraseña.
 *
 *  1. POST /user/register guarda un PendingUser y manda un mail con un link.
 *  2. El link abre /confirmar-cuenta/, que hace POST /user/confirm.
 *  3. Recien ahi se crea el User, ya validado y con la sesion iniciada.
 *
 * Asi no quedan usuarios sin validar en la base: los pendientes se borran
 * solos a las 24 horas (indice TTL en domain/model.js).
 */
var crypto = require('crypto');
var model = require('../domain/model.js');
var actions = require('./actions.js');
var users = require('./user.js');
var passwords = require('../util/password.js');
var mailer = require('../util/mailer.js');
var rateLimit = require('../util/rateLimit.js');

var EMAIL_REGEX = /^[^\s@,;:<>()"\\]+@[^\s@,;:<>()"\\]+\.[^\s@,;:<>()"\\]+$/;
var MAX_NAME_LENGTH = 60;
var MAX_EMAIL_LENGTH = 254;
var MAX_PASSWORD_LENGTH = 200;
var RESEND_WAIT_MS = 60 * 1000;
var MAX_MAILS_PER_EMAIL = 5; // cada 24 horas, lo que dura un PendingUser
var DEFAULT_APP_URL = 'https://www.brew-o-matic.com.ar';

var allowIp = rateLimit(20, 60 * 60 * 1000);

function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * El token va despues del # para que no quede en los logs del server. La URL
 * sale de la configuracion y no del header Host, que lo maneja el cliente.
 */
function confirmUrl(token) {
    return (process.env.APP_URL || DEFAULT_APP_URL).replace(/\/+$/, '') + '/confirmar-cuenta/#' + token;
}

function clientIp(req) {
    // Heroku agrega la IP real al final; lo anterior lo puede inventar el cliente
    var forwarded = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    return forwarded || req.connection.remoteAddress;
}

/** Devuelve un mensaje de error o null. */
function validate(data) {
    if (!data.name || data.name.length > MAX_NAME_LENGTH) {
        return 'Ingresá tu nombre (hasta ' + MAX_NAME_LENGTH + ' caracteres)';
    }
    if (!data.email || data.email.length > MAX_EMAIL_LENGTH || !EMAIL_REGEX.test(data.email)) {
        return 'Ingresá un email válido';
    }
    if (data.password.length < users.MIN_PASSWORD_LENGTH || data.password.length > MAX_PASSWORD_LENGTH) {
        return 'La contraseña debe tener entre ' + users.MIN_PASSWORD_LENGTH + ' y ' + MAX_PASSWORD_LENGTH + ' caracteres';
    }
    return null;
}

function text(value) {
    return typeof value === 'string' ? value : '';
}

function hashPassword(password) {
    return new Promise(function(resolve, reject) {
        passwords.hash(password, function(err, hashed) {
            if (err) reject(err); else resolve(hashed);
        });
    });
}

// Los mails no incluyen el nombre: lo escribe quien se registra y se podria
// usar para mandarle cualquier texto a un tercero.
function confirmMail(email, url) {
    return {
        to: email,
        subject: 'Activá tu cuenta de Brew-o-Matic',
        text: 'Recibimos un pedido para crear una cuenta en Brew-o-Matic con este email.\n\n' +
            'Para activarla, abrí este link:\n' + url + '\n\n' +
            'El link vence en 24 horas. Si no fuiste vos, ignorá este mail y la cuenta no se crea.',
        html: '<p>Recibimos un pedido para crear una cuenta en Brew-o-Matic con este email.</p>' +
            '<p><a href="' + url + '">Activar mi cuenta</a></p>' +
            '<p>Si el link no funciona, copiá esta dirección en el navegador:<br>' + url + '</p>' +
            '<p>El link vence en 24 horas. Si no fuiste vos, ignorá este mail y la cuenta no se crea.</p>'
    };
}

function existingAccountMail(email, hasPassword) {
    var how = hasPassword ? 'Entrá con tu email y tu contraseña, o con Google si la creaste así.' :
        'Entrá con el botón de Google.';
    return {
        to: email,
        subject: 'Ya tenés una cuenta en Brew-o-Matic',
        text: 'Alguien intentó crear una cuenta en Brew-o-Matic con este email, pero ya tenés una.\n\n' +
            how + '\n\nSi no fuiste vos, no hace falta que hagas nada.',
        html: '<p>Alguien intentó crear una cuenta en Brew-o-Matic con este email, pero ya tenés una.</p>' +
            '<p>' + how + '</p><p>Si no fuiste vos, no hace falta que hagas nada.</p>'
    };
}

/**
 * POST /user/register  { name, email, password }
 * Para reenviar el mail se vuelve a llamar con los mismos datos. Responde lo
 * mismo exista o no la cuenta, para no revelar quien esta registrado.
 */
async function register(req, res) {
    if (!mailer.isConfigured()) {
        return res.status(503).send({ error: 'El registro con email no está disponible por el momento' });
    }
    var body = req.body || {};
    var data = {
        name: text(body.name).trim(),
        email: users.normalizeEmail(text(body.email)),
        password: text(body.password)
    };
    var invalid = validate(data);
    if (invalid) return res.status(400).send({ error: invalid });

    if (!allowIp(clientIp(req))) {
        return res.status(429).send({ error: 'Hiciste demasiados intentos. Probá de nuevo en una hora.' });
    }
    var previous = await model.PendingUser.find({ email: data.email }).sort({ createdAt: -1 }).exec();
    if (previous.length && Date.now() - previous[0].createdAt < RESEND_WAIT_MS) {
        return res.status(429).send({ error: 'Ya te mandamos un mail. Esperá un minuto para pedir otro.' });
    }
    if (previous.length >= MAX_MAILS_PER_EMAIL) {
        return res.status(429).send({ error: 'Ya te mandamos varios mails. Revisá la carpeta de spam o probá mañana.' });
    }

    var token = crypto.randomBytes(32).toString('hex');
    var hashed = await hashPassword(data.password);
    var existing = await model.User.findOne(users.emailQuery(data.email)).select('+password').exec();
    // Cada pedido tiene su propio link y contraseña: si otra persona se
    // registra con tu email, no pisa el tuyo. Si la cuenta ya existe se guarda
    // solo para contar los mails enviados, sin token ni contraseña.
    var pending = await model.PendingUser.create(existing ? { email: data.email } : {
        email: data.email,
        name: data.name,
        password: hashed,
        tokenHash: hashToken(token)
    });

    try {
        await mailer.send(existing ? existingAccountMail(data.email, !!existing.password) :
            confirmMail(data.email, confirmUrl(token)));
    } catch (err) {
        console.log('Error enviando mail de registro:', err.message);
        await model.PendingUser.deleteOne({ _id: pending._id }).exec();
        return res.status(502).send({ error: 'No pudimos enviar el mail. Intentá nuevamente en unos minutos.' });
    }
    res.send({ ok: true });
}

/**
 * POST /user/confirm  { token }
 * Crea el usuario y abre la sesion. Es POST y no GET para que los antivirus
 * de correo, que abren los links, no activen cuentas solos.
 */
async function confirm(req, res) {
    var token = text(req.body && req.body.token);
    var pending = token && await model.PendingUser.findOneAndDelete({
        tokenHash: hashToken(token),
        createdAt: { $gt: new Date(Date.now() - model.PENDING_USER_TTL_SECONDS * 1000) }
    }).select('+password').exec();
    if (!pending) {
        return res.status(400).send({ error: 'El link venció o ya se usó. Si ya activaste tu cuenta, ingresá con tu email y contraseña.' });
    }
    if (await model.User.findOne(users.emailQuery(pending.email)).exec()) {
        return res.status(409).send({ error: 'Ya hay una cuenta con este email. Ingresá con tu contraseña o con Google.' });
    }

    // El front usa google_id para recuperar la sesion: sin Google va uno al azar
    var user = users.buildNewUser('email_' + crypto.randomBytes(16).toString('hex'), pending.name);
    user.email = pending.email;
    user.password = pending.password;
    user.emailVerified = true;
    await user.save();
    await model.PendingUser.deleteMany({ email: pending.email }).exec();

    users.startSession(req, user);
    res.send(users.toClientUser(user));
    actions.log(user._id, 'SING_IN', 'User: ' + user.name + ' Email: ' + user.email);
}

/** Express 3 no atrapa los errores de funciones async. */
function handleErrors(handler) {
    return function(req, res) {
        handler(req, res).catch(function(err) {
            console.log('Error en el registro con email:', err);
            if (!res.headersSent) res.status(500).send({ error: 'Hubo un problema. Intentá nuevamente.' });
        });
    };
}

exports.register = handleErrors(register);
exports.confirm = handleErrors(confirm);

// Expuesto para tests
exports._validate = validate;
exports._confirmUrl = confirmUrl;
