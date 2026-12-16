/**
 * Registro con email y contraseña.
 *
 *  1. POST /user/register crea el usuario, abre la sesion y manda un mail con
 *     un link para confirmar el email.
 *  2. El link abre /confirmar-cuenta/, que hace POST /user/confirm.
 *
 * Confirmar es opcional, porque estos mails suelen caer en spam. Mientras no
 * se confirme, el email puede ser de otra persona: ver claimEmail en user.js.
 */
var model = require('../domain/model.js');
var actions = require('./actions.js');
var users = require('./user.js');
var auth = require('../util/authRequest.js');
var mailer = require('../util/mailer.js');

var MAX_NAME_LENGTH = 60;

/** Devuelve un mensaje de error o null. */
function validate(data) {
    if (!data.name || data.name.length > MAX_NAME_LENGTH) {
        return 'Ingresá tu nombre (hasta ' + MAX_NAME_LENGTH + ' caracteres)';
    }
    return auth.validateEmail(data.email) || auth.validatePassword(data.password);
}

// El mail no incluye el nombre: lo escribe quien se registra y se podria usar
// para mandarle cualquier texto a un tercero.
function confirmMail(email, url) {
    var intro = 'Se creó una cuenta en Brew-o-Matic con este email. Ya está activa.';
    var notYou = 'Si no fuiste vos, no abras el link. Para quedarte con la cuenta, ' +
        'usá "¿Olvidaste tu contraseña?" en la pantalla de ingreso.';
    return {
        to: email,
        subject: 'Confirmá tu email de Brew-o-Matic',
        text: intro + '\n\nPara confirmar que el email es tuyo, abrí este link:\n' + url + '\n\n' +
            'Vence en 7 días.\n\n' + notYou,
        html: '<p>' + intro + '</p>' +
            '<p><a href="' + url + '">Confirmar mi email</a></p>' +
            '<p>Si el link no funciona, copiá esta dirección en el navegador:<br>' + url + '</p>' +
            '<p>Vence en 7 días.</p><p>' + notYou + '</p>'
    };
}

async function sendConfirmation(user) {
    var token = auth.newToken();
    await model.EmailConfirmation.create({ user_id: user._id, tokenHash: auth.hashToken(token) });
    await mailer.send(confirmMail(user.email, auth.pageUrl('confirmar-cuenta', token)));
}

/**
 * POST /user/register  { name, email, password }
 * Responde el usuario, igual que el login. Si el email ya tiene cuenta
 * responde 409.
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

    // Tambien evita que se prueben muchos emails para ver cuales tienen cuenta
    if (!auth.allowRequest(req)) return res.status(429).send({ error: auth.TOO_MANY_REQUESTS });

    var hashed = await auth.hashPassword(data.password);
    var existing = await model.User.findOne(users.emailQuery(data.email)).select('+password').exec();
    if (existing) {
        return res.status(409).send({
            error: 'Ya hay una cuenta con ese email. ' +
                (existing.password ? 'Ingresá con tu contraseña.' : 'Entrá con el botón de Google.')
        });
    }

    var user = users.buildNewUser(users.newEmailAccountId(), data.name);
    user.email = data.email;
    user.password = hashed;
    user.emailVerified = false;
    await user.save();

    users.startSession(req, user);
    res.send(users.toClientUser(user));
    actions.log(user._id, 'SING_IN', 'User: ' + user.name + ' Email: ' + user.email);

    // Sin esperar el envio: si falla, la cuenta funciona igual
    sendConfirmation(user).catch(function(err) {
        console.log('Error enviando mail de confirmacion:', err.message);
    });
}

/**
 * POST /user/confirm  { token }
 * Marca el email como confirmado. Es POST y no GET para que los antivirus de
 * correo, que abren los links, no confirmen solos. No inicia sesion: quien
 * abre el link puede no ser quien creo la cuenta.
 */
async function confirm(req, res) {
    var token = auth.text(req.body && req.body.token);
    var confirmation = token && await model.EmailConfirmation.findOneAndDelete({
        tokenHash: auth.hashToken(token),
        createdAt: { $gt: new Date(Date.now() - model.EMAIL_CONFIRMATION_TTL_SECONDS * 1000) }
    }).exec();
    var user = confirmation && await model.User.findOneAndUpdate(
        { _id: confirmation.user_id }, { emailVerified: true }).exec();
    if (!user) {
        return res.status(400).send({ error: 'El link venció o ya se usó. Tu cuenta funciona igual: ingresá con tu email y contraseña.' });
    }
    res.send({ ok: true });
}

exports.register = auth.handleErrors(register);
exports.confirm = auth.handleErrors(confirm);

// Expuesto para tests
exports._validate = validate;
