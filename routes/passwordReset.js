/**
 * Recuperar la contraseña.
 *
 *  1. POST /user/forgot_password manda un mail con un link que vence en 1 hora.
 *  2. El link abre /recuperar-contrasena/, que hace POST /user/reset_password.
 *
 * Tambien sirve para que cree una contraseña quien siempre entro con Google.
 */
var model = require('../domain/model.js');
var actions = require('./actions.js');
var users = require('./user.js');
var auth = require('../util/authRequest.js');
var mailer = require('../util/mailer.js');
var rateLimit = require('../util/rateLimit.js');

// Mails enviados por cuenta
var allowPerMinute = rateLimit(1, 60 * 1000);
var allowPerDay = rateLimit(5, 24 * 60 * 60 * 1000);

function resetMail(email, url) {
    return {
        to: email,
        subject: 'Recuperá tu contraseña de Brew-o-Matic',
        text: 'Recibimos un pedido para cambiar la contraseña de tu cuenta de Brew-o-Matic.\n\n' +
            'Para elegir una nueva, abrí este link:\n' + url + '\n\n' +
            'El link vence en 1 hora. Si no fuiste vos, ignorá este mail: tu contraseña no cambia.',
        html: '<p>Recibimos un pedido para cambiar la contraseña de tu cuenta de Brew-o-Matic.</p>' +
            '<p><a href="' + url + '">Elegir una contraseña nueva</a></p>' +
            '<p>Si el link no funciona, copiá esta dirección en el navegador:<br>' + url + '</p>' +
            '<p>El link vence en 1 hora. Si no fuiste vos, ignorá este mail: tu contraseña no cambia.</p>'
    };
}

/**
 * POST /user/forgot_password  { email }
 * Avisa en el momento si no hay cuenta o si el mail no se pudo enviar.
 */
async function forgot(req, res) {
    if (!mailer.isConfigured()) {
        return res.status(503).send({ error: 'Recuperar la contraseña no está disponible por el momento' });
    }
    var email = users.normalizeEmail(auth.text(req.body && req.body.email));
    var invalid = auth.validateEmail(email);
    if (invalid) return res.status(400).send({ error: invalid });
    // Tambien evita que se prueben muchos emails para ver cuales tienen cuenta
    if (!auth.allowRequest(req)) return res.status(429).send({ error: auth.TOO_MANY_REQUESTS });

    var user = await model.User.findOne(users.emailQuery(email)).exec();
    if (!user) return res.status(404).send({ error: 'No hay ninguna cuenta con ese email.' });

    if (!allowPerMinute(email)) return res.status(429).send({ error: auth.WAIT_A_MINUTE });
    if (!allowPerDay(email)) {
        return res.status(429).send({ error: 'Ya pediste varios mails. Revisá la carpeta de spam o probá mañana.' });
    }

    var token = auth.newToken();
    var request = await model.PasswordReset.create({ user_id: user._id, tokenHash: auth.hashToken(token) });
    try {
        // A la direccion guardada en la cuenta, no a la que escribieron
        await mailer.send(resetMail(user.email, auth.pageUrl('recuperar-contrasena', token)));
    } catch (err) {
        console.log('Error enviando mail de recuperacion:', err.message);
        await model.PasswordReset.deleteOne({ _id: request._id }).exec();
        return res.status(502).send({ error: 'No pudimos enviar el mail. Intentá nuevamente en unos minutos.' });
    }
    res.send({ ok: true });
}

/**
 * POST /user/reset_password  { token, password }
 * Cambia la contraseña, anula los demas links y deja la sesion iniciada.
 */
async function reset(req, res) {
    var token = auth.text(req.body && req.body.token);
    var password = auth.text(req.body && req.body.password);
    // Antes de usar el token, para que un error de tipeo no gaste el link
    var invalid = auth.validatePassword(password);
    if (invalid) return res.status(400).send({ error: invalid });

    var request = token && await model.PasswordReset.findOneAndDelete({
        tokenHash: auth.hashToken(token),
        createdAt: { $gt: new Date(Date.now() - model.PASSWORD_RESET_TTL_SECONDS * 1000) }
    }).exec();
    var user = request && await model.User.findOne({ _id: request.user_id }).select('+password').exec();
    if (!user) {
        return res.status(400).send({ error: 'El link venció o ya se usó. Pedí uno nuevo desde "¿Olvidaste tu contraseña?".' });
    }

    users.claimEmail(user); // abrio el mail: el email es suyo
    user.password = await auth.hashPassword(password);
    await user.save(model.SAVE_MODIFIED_ONLY);
    await model.PasswordReset.deleteMany({ user_id: user._id }).exec();

    users.startSession(req, user);
    res.send(users.toClientUser(user));
    actions.log(user._id, 'RESET_PASSWORD', 'User: ' + user.name + ' Email: ' + user.email);
}

exports.forgot = auth.handleErrors(forgot);
exports.reset = auth.handleErrors(reset);
