/**
 * Crea (o actualiza) el usuario de prueba que usan los revisores de Google Play.
 *
 *   TEST_USER_PASSWORD=... MONGOLAB_URI=... npm run seed:test-user
 *
 * Variables:
 *   TEST_USER_PASSWORD  obligatoria. No va en el codigo: el repo es publico.
 *   TEST_USER_EMAIL     opcional, por defecto test@brew-o-matic.com.ar
 *
 * Se puede correr las veces que haga falta: si el usuario ya existe solo le
 * actualiza la contraseña. Nunca toca una cuenta que no haya creado este script.
 */
var crypto = require('crypto');
var mongoose = require('mongoose');
var model = require('../../domain/model.js');
var passwords = require('../../util/password.js');
var users = require('../../routes/user.js');

var DEFAULT_EMAIL = 'test@brew-o-matic.com.ar';
var NAME = 'Usuario de prueba';
var MIN_PASSWORD_LENGTH = 8;
// Marca en google_id a los usuarios creados por este script. El resto es al
// azar porque el front usa google_id para recuperar la sesion.
var ID_PREFIX = 'test_';

function hashPassword(password) {
    return new Promise(function(resolve, reject) {
        passwords.hash(password, function(err, hashed) {
            if (err) reject(err); else resolve(hashed);
        });
    });
}

async function seed() {
    var email = (process.env.TEST_USER_EMAIL || DEFAULT_EMAIL).trim().toLowerCase();
    var password = process.env.TEST_USER_PASSWORD || '';

    if (!process.env.MONGOLAB_URI) throw new Error('Falta MONGOLAB_URI');
    if (password.length < MIN_PASSWORD_LENGTH) {
        throw new Error('TEST_USER_PASSWORD es obligatoria y debe tener al menos ' + MIN_PASSWORD_LENGTH + ' caracteres');
    }

    await mongoose.connect(process.env.MONGOLAB_URI);

    var user = await model.User.findOne(users.emailQuery(email)).exec();
    if (user && String(user.google_id).indexOf(ID_PREFIX) !== 0) {
        throw new Error('Ya hay una cuenta con el email ' + email + ' que no creó este script. No se modificó nada.');
    }

    var created = !user;
    if (created) {
        user = users.buildNewUser(ID_PREFIX + crypto.randomBytes(16).toString('hex'), NAME);
        user.email = email;
    }
    user.isAdmin = false;
    user.password = await hashPassword(password);
    await user.save();
    console.log('Usuario de prueba ' + (created ? 'creado' : 'actualizado') + ': ' + email);
}

seed().catch(function(err) {
    console.error('Error:', err.message);
    process.exitCode = 1;
}).finally(function() {
    return mongoose.disconnect();
});
