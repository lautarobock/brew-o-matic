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
var auth = require('../util/authRequest.js');
var mailer = require('../util/mailer.js');

var MAX_NAME_LENGTH = 60;
var RESEND_WAIT_MS = 60 * 1000;
var MAX_MAILS_PER_EMAIL = 5; // cada 24 horas, lo que dura un PendingUser

/** Devuelve un mensaje de error o null. */
function validate(data) {
    if (!data.name || data.name.length > MAX_NAME_LENGTH) {
        return 'Ingresá tu nombre (hasta ' + MAX_NAME_LENGTH + ' caracteres)';
    }
    return auth.validateEmail(data.email) || auth.validatePassword(data.password);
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
    how += ' Si no te acordás la contraseña o querés crear una, usá "¿Olvidaste tu contraseña?" en la pantalla de ingreso.';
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
        name: auth.text(body.name).trim(),
        email: users.normalizeEmail(auth.text(body.email)),
        password: auth.text(body.password)
    };
    var invalid = validate(data);
    if (invalid) return res.status(400).send({ error: invalid });

    if (!auth.allowRequest(req)) return res.status(429).send({ error: auth.TOO_MANY_REQUESTS });
    var previous = await model.PendingUser.find({ email: data.email }).sort({ createdAt: -1 }).exec();
    if (previous.length && Date.now() - previous[0].createdAt < RESEND_WAIT_MS) {
        return res.status(429).send({ error: auth.WAIT_A_MINUTE });
    }
    if (previous.length >= MAX_MAILS_PER_EMAIL) {
        return res.status(429).send({ error: 'Ya te mandamos varios mails. Revisá la carpeta de spam o probá mañana.' });
    }

    var token = auth.newToken();
    var hashed = await auth.hashPassword(data.password);
    var existing = await model.User.findOne(users.emailQuery(data.email)).select('+password').exec();
    // Cada pedido tiene su propio link y contraseña: si otra persona se
    // registra con tu email, no pisa el tuyo. Si la cuenta ya existe se guarda
    // solo para contar los mails enviados, sin token ni contraseña.
    var pending = await model.PendingUser.create(existing ? { email: data.email } : {
        email: data.email,
        name: data.name,
        password: hashed,
        tokenHash: auth.hashToken(token)
    });

    try {
        await mailer.send(existing ? existingAccountMail(data.email, !!existing.password) :
            confirmMail(data.email, auth.pageUrl('confirmar-cuenta', token)));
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
    var token = auth.text(req.body && req.body.token);
    var pending = token && await model.PendingUser.findOneAndDelete({
        tokenHash: auth.hashToken(token),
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

exports.register = auth.handleErrors(register);
exports.confirm = auth.handleErrors(confirm);

// Expuesto para tests
exports._validate = validate;
