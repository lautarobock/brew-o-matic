/**
 * Envio de mails por SMTP.
 *
 *   SMTP_USER  casilla que envia (por ej. brewomatic@gmail.com)
 *   SMTP_PASS  con Gmail, una "contraseña de aplicación" (no la de la casilla)
 *   SMTP_HOST  opcional, por defecto smtp.gmail.com
 *   SMTP_PORT  opcional, por defecto 465
 *   MAIL_FROM  opcional, por defecto "Brew-o-Matic" <SMTP_USER>
 */
var nodemailer = require('nodemailer');

var TIMEOUT_MS = 10000;
var transport;

exports.isConfigured = function() {
    return !!(process.env.SMTP_USER && process.env.SMTP_PASS);
};

function getTransport() {
    if (!transport) {
        var port = Number(process.env.SMTP_PORT) || 465;
        transport = nodemailer.createTransport({
            host: process.env.SMTP_HOST || 'smtp.gmail.com',
            port: port,
            secure: port === 465,
            // Fuera de desarrollo nunca mandamos la clave sin cifrar
            requireTLS: port !== 465 && process.env.ENV !== 'dev',
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
            connectionTimeout: TIMEOUT_MS,
            greetingTimeout: TIMEOUT_MS,
            socketTimeout: TIMEOUT_MS
        });
    }
    return transport;
}

/**
 * send({ to, subject, text, html }) -> Promise
 */
exports.send = function(mail) {
    return getTransport().sendMail({
        from: process.env.MAIL_FROM || { name: 'Brew-o-Matic', address: process.env.SMTP_USER },
        // Como objeto, para que una coma en el email no agregue destinatarios
        to: { name: '', address: mail.to },
        subject: mail.subject,
        text: mail.text,
        html: mail.html
    });
};
