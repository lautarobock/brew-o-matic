var notifications = require('../util/notifications.js');
var model = require('../domain/model.js');
var actions = require('./actions.js');
var passwords = require('../util/password.js');
var googleAuth = require('../util/googleAuth.js');
var crypto = require('crypto');
var mongoose = require('mongoose');
var Arrays = require("../public/js/util/util.js").Arrays;
var logError = require('../util/logError.js');

var MIN_PASSWORD_LENGTH = 6;

function toClientUser(user) {
    if (!user) return user;
    var obj = user.toObject ? user.toObject() : user;
    obj.hasPassword = !!obj.password;
    delete obj.password;
    return obj;
}
exports.toClientUser = toClientUser;

/**
 * Deja al usuario logueado en la sesion del server.
 * Unico lugar donde se escribe la sesion (login Google, password y filtro).
 */
function startSession(req, user) {
    var s = req.session;
    console.log("Set User_Id in session: " + user._id);
    s.user_id = user._id;
    s.user_name = user.name;
    s.user_isAdmin = user.isAdmin;
}

/**
 * Actualiza los datos de "ultimo acceso" del usuario (no guarda).
 */
function touchLogin(user, email) {
    user.lastLogin = new Date();
    user.singInDate = user.singInDate || user.lastLogin;
    user.accessCode = user.accessCode || code();
    user.email = user.email || email;
}

function normalizeEmail(email) {
    return typeof email === 'string' ? email.trim().toLowerCase() : email;
}
exports.normalizeEmail = normalizeEmail;

/**
 * Filtro Mongo que matchea el email sin importar mayusculas/minusculas
 * (hay usuarios historicos guardados con mayusculas).
 */
function emailQuery(email) {
    var escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return { email: new RegExp('^' + escaped + '$', 'i') };
}

/*
 * GET users listing.
 */
function code() {
    return getRandomInt(100000,999999).toString();
}
function getRandomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1) + min);
}
function buildNewUser(google_id, name) {
    var user = new model.User();
    user.google_id = google_id;
    user.name = name;
    user.singInDate = new Date();
    user.lastLogin = new Date();
    user.accessCode = code();
    user.settings = {
        "defaultValues":{
            "BATCH_SIZE":20,
            "EFFICIENCY":70,
            "BREWER":name,
            "BOIL_TIME":90,
            "GrainTemp":25,
            "WatertoGrainRatio":3,
            "mashTemp":66,
            "lossMashTemp":0,
            "SpargeTempDesired":75,
            "SpargeDeadSpace":0,
            "GrainAbsorbtion":0.9,
            "PercentEvap":10,
            "TrubChillerLosses":0,
            "isPublic": false,
            "pitchRate": 0.75
        }
    };
    return user;
}
exports.add = function(req,res) {
    var name = req.body.name;
    var google_id = req.body.google_id;

    var user = buildNewUser(google_id, name);

    model.User.create(user,function(err,newuser) {
        res.send(toClientUser(newuser));
    });

};

exports.updateSettings = function(req,res) {
    console.log("update settings", req.session.user_id);
    model.User.findOne({_id: req.session.user_id}).select('+password').exec(
                       function(err,user) {
        if ( err ) {
            console.log("err",err);
            res.send(500,{error:err});
        } else {
            user.settings = req.body.settings;
            user.name = req.body.name;

            user.save(function(err, resp) {
                console.log("err",err);
                console.log(resp);
                res.send(toClientUser(user));
                actions.log(req.session.user_id, "UPDATE_SETTINGS","User: " + user.name);
            });

        }
    });
};

var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * PUT /user/password  { password, email? }
 * Crea o cambia la contraseña del usuario logueado. Si el usuario todavia
 * no tiene email (por ej. entro desde la app mobile, que no lo envia), lo
 * toma del body: sin email no podria volver a entrar con contraseña.
 */
exports.updatePassword = function(req,res) {
    var password = req.body && req.body.password;
    var email = normalizeEmail(req.body && req.body.email);
    if (!password || typeof password !== 'string') {
        res.status(400).send({ error: 'La contraseña es obligatoria' });
        return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
        res.status(400).send({ error: 'La contraseña debe tener al menos ' + MIN_PASSWORD_LENGTH + ' caracteres' });
        return;
    }
    model.User.findOne({_id: req.session.user_id}).select('+password').exec(function(err, user) {
        if (err || !user) {
            res.status(404).send({ error: 'User not found' });
            return;
        }
        resolveEmail(user, email, function(status, error) {
            if (error) {
                res.status(status).send({ error: error });
                return;
            }
            passwords.hash(password, function(hashErr, hashed) {
                if (hashErr) {
                    res.status(500).send({ error: hashErr });
                    return;
                }
                user.password = hashed;
                user.save(model.SAVE_MODIFIED_ONLY, function(saveErr, resp) {
                    if (saveErr) {
                        res.status(500).send({ error: saveErr });
                        return;
                    }
                    res.send(toClientUser(resp));
                });
            });
        });
    });
};

/**
 * Completa el email del usuario si no lo tiene. Nunca pisa uno existente.
 * cb(status, error) con error null si esta todo bien.
 */
function resolveEmail(user, email, cb) {
    if (user.email) return cb(200, null);
    if (!email || !EMAIL_REGEX.test(email)) {
        return cb(400, 'Necesitamos un email válido para que puedas volver a entrar');
    }
    model.User.findOne(emailQuery(email)).exec(function(err, other) {
        if (err) return cb(500, err);
        if (other && String(other._id) !== String(user._id)) {
            return cb(409, 'Ese email ya está registrado en otra cuenta');
        }
        user.email = email;
        cb(200, null);
    });
}

exports.get = function(req, res) {
    model.User.findOne({_id: req.params.id}, 'name',
                       function(err,user) {
        if ( err ) {
            res.send(500,{error:err});
        } else {
            res.send(user);
        }
    });
};

/**
 * Login legado por google_id (lo sigue usando la app mobile via iframe).
 * Para la web usar POST /user/login_google, que valida el token con Google.
 */
exports.getByGoogleId = function(req, res){
    model.User.findOne({'google_id':req.params.google_id}).select('+password').exec(function(err,user) {
        if (err) {
            res.status(500).send({ error: err });
            return;
        }
        if (user) {
            startSession(req, user);
            touchLogin(user, req.query.email);
            user.save(model.SAVE_MODIFIED_ONLY).catch(logError('Error guardando login'));
            res.send(toClientUser(user));
            actions.log(req.session.user_id, "LOG_IN","User: " + req.query.name + " Email: " + req.query.email);
        } else {
            var newUser = buildNewUser(req.params.google_id,req.query.name);
            newUser.email = req.query.email;
            model.User.create(newUser,function(err,newuser) {
                if (err) {
                    res.status(500).send({ error: err });
                    return;
                }
                // Antes no se abria sesion para usuarios nuevos y el
                // siguiente request (crear password) fallaba con 500.
                startSession(req, newuser);
                res.send(toClientUser(newuser));
                actions.log(newuser._id, "SING_IN","User: " + req.query.name + " Email: " + req.query.email);
            });
        }
    });
};

// google_id de las cuentas registradas con email. El resto es al azar porque
// el front lo usa para recuperar la sesion.
var EMAIL_ACCOUNT_PREFIX = 'email_';

function newEmailAccountId() {
    return EMAIL_ACCOUNT_PREFIX + crypto.randomBytes(16).toString('hex');
}
exports.newEmailAccountId = newEmailAccountId;

/**
 * Llamar cuando alguien demuestra que el email de la cuenta es suyo (no guarda).
 * Si la cuenta se registro con email y no estaba confirmada, la pudo haber
 * creado otra persona: se anulan la contraseña y el id que esa persona conoce.
 */
function claimEmail(user) {
    if (user.emailVerified || String(user.google_id).indexOf(EMAIL_ACCOUNT_PREFIX) !== 0) return;
    user.emailVerified = true;
    user.password = undefined;
    user.google_id = newEmailAccountId();
}
exports.claimEmail = claimEmail;

/**
 * Busca al usuario de una cuenta de Google. Si no hay, pero alguien se
 * registro con ese mismo email, asocia las dos para no duplicarla. El email
 * que llega aca ya lo valido Google.
 */
function findGoogleUser(googleId, email, cb) {
    model.User.findOne({ $or: [{ google_id: googleId }, { linkedGoogleId: googleId }] })
        .select('+password').exec(function(err, user) {
            if (err || user || !email) return cb(err, user);
            var query = emailQuery(email);
            query.google_id = new RegExp('^' + EMAIL_ACCOUNT_PREFIX);
            query.linkedGoogleId = { $exists: false };
            model.User.findOne(query).select('+password').exec(function(err, user) {
                if (err || !user) return cb(err, user);
                claimEmail(user);
                user.linkedGoogleId = googleId;
                user.save(model.SAVE_MODIFIED_ONLY, function(saveErr) { cb(saveErr, user); });
            });
        });
}

// Expuesto para tests
exports._findGoogleUser = findGoogleUser;

/**
 * POST /user/login_google  { credential: <ID token de Google Identity Services> }
 * Valida el token con Google, busca o crea el usuario y abre sesion.
 */
exports.loginGoogle = function(req, res) {
    var credential = req.body && req.body.credential;
    googleAuth.verifyIdToken(credential, function(verifyErr, profile) {
        if (verifyErr) {
            console.log("Google login rechazado:", verifyErr.message);
            res.status(401).send({ error: 'No pudimos validar tu cuenta de Google. Intentá nuevamente.' });
            return;
        }
        var email = profile.emailVerified ? normalizeEmail(profile.email) : undefined;

        findGoogleUser(profile.googleId, email, function(err, user) {
            if (err) {
                res.status(500).send({ error: err });
                return;
            }
            if (user) {
                startSession(req, user);
                touchLogin(user, email);
                user.save(model.SAVE_MODIFIED_ONLY, function(saveErr) {
                    if (saveErr) console.log("Error guardando login", saveErr);
                });
                res.send(toClientUser(user));
                actions.log(user._id, "LOG_IN", "User: " + user.name + " Email: " + user.email);
                return;
            }

            var newUser = buildNewUser(profile.googleId, profile.name);
            newUser.email = email;
            model.User.create(newUser, function(createErr, created) {
                if (createErr) {
                    res.status(500).send({ error: createErr });
                    return;
                }
                startSession(req, created);
                res.send(toClientUser(created));
                actions.log(created._id, "SING_IN", "User: " + created.name + " Email: " + created.email);
            });
        });
    });
};

exports.loginPassword = function(req, res) {
    var email = normalizeEmail(req.body && req.body.email);
    var password = req.body && req.body.password;
    var invalid = { error: 'Email o contraseña incorrectos' };

    if (!email || !password) {
        res.status(401).send(invalid);
        return;
    }

    model.User.findOne(emailQuery(email)).select('+password').exec(function(err, user) {
        if (err || !user) {
            res.status(401).send(invalid);
            return;
        }
        passwords.verify(password, user.password, function(verifyErr, ok, legacy) {
            if (verifyErr || !ok) {
                res.status(401).send(invalid);
                return;
            }

            startSession(req, user);
            touchLogin(user, email);

            function finish(hashed) {
                if (hashed) user.password = hashed;
                user.save(model.SAVE_MODIFIED_ONLY, function(saveErr) {
                    if (saveErr) {
                        res.status(500).send({ error: saveErr });
                        return;
                    }
                    res.send(toClientUser(user));
                    actions.log(user._id, "LOG_IN", "User: " + user.name + " Email: " + user.email);
                });
            }

            if (legacy) {
                // Password guardada en texto plano: la migramos a hash.
                passwords.hash(password, function(hashErr, hashed) {
                    if (hashErr) {
                        res.status(500).send({ error: hashErr });
                        return;
                    }
                    finish(hashed);
                });
            } else {
                finish();
            }
        });
    });
};

exports.getByAccessCode = function(req, res, next) {
    model.User.findOne({'accessCode':req.params.accessCode}, 'name accessCode google_id')
        .exec(function(err, user) { 
            if ( err ) {
                res.status(404).send()
            } else {
                res.send(user);
            }
        });
}

exports.addToFavorites = function(req,res) {
    model.User
            .findOne({_id: new mongoose.Types.ObjectId(req.session.user_id)})
            .select('+password')
            .exec(function(err,user) {
            user.favorites.push(req.body._id);

            //update recipe too (async)
            model.Recipe.findOne({_id:req.body._id},function(err,recipe) {
                if (!recipe) return; // la borraron
                recipe.starredBy.push({
                    _id:user._id,
                    name: user.name
                });
                recipe.starredByCount = recipe.starredBy.length;
                recipe.save().catch(logError('Error guardando favoritos de la receta'));
                actions.log(req.session.user_id, "ADD_FAVORITES","El usuario '"+user.name+"' agrego la receta '"+recipe.NAME+"' de '"+recipe.BREWER+"'. recipe_id: "+req.body._id);
                notifications.notifyAddFavorite(recipe.owner,recipe,req.session.user_id,req.session.user_name);
            });

            user.save(function(err,user) {
                res.send(toClientUser(user));
            });

    });
};

exports.removeFromFavorites = function(req,res) {
    model.User
            .findOne({_id: new mongoose.Types.ObjectId(req.session.user_id)})
            .select('+password')
            .exec(function(err,user) {

        var index = user.favorites.indexOf(req.body._id);
        if ( index > -1 ) {
            user.favorites.splice(index,1);
        }
        user.save(function(err,user) {
            res.send(toClientUser(user));
        });

        //update recipe too (async)
        model.Recipe.findOne({_id:req.body._id},function(err,recipe) {
            if (!recipe) return; // la borraron
            Arrays.remove(recipe.starredBy,user._id,function(userid,object){
                if ( object._id.toString() == userid.toString()) {
                    return 0;
                } else {
                    return -1;
                }
            });
            recipe.starredByCount = recipe.starredBy.length;
            recipe.save().catch(logError('Error guardando favoritos de la receta'));
            actions.log(req.session.user_id, "REMOVE_FAVORITES","El usuario '"+user.name+"' removio la receta '"+recipe.NAME+"' de '"+recipe.BREWER+"'. recipe_id: "+req.body._id);
        });

    });
};

exports.startSession = startSession;
exports.buildNewUser = buildNewUser;
exports.emailQuery = emailQuery;
