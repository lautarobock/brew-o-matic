var rateLimit = require('../util/rateLimit.js');
var auth = require('../util/authRequest.js');
var register = require('../routes/register.js');

function data(overrides) {
    var base = { name: 'Cervecero', email: 'cervecero@example.com', password: 'unaClave1' };
    for (var k in overrides) base[k] = overrides[k];
    return base;
}

exports.testValidData = function(test) {
    test.equal(register._validate(data({})), null);
    test.equal(register._validate(data({ email: 'juan.perez+bom@mail.example.com.ar' })), null);
    test.done();
};

exports.testRejectsInvalidData = function(test) {
    test.ok(register._validate(data({ name: '' })));
    test.ok(register._validate(data({ name: new Array(62).join('a') })));
    test.ok(register._validate(data({ password: '12345' })));
    test.ok(register._validate(data({ password: new Array(202).join('a') })));
    test.done();
};

exports.testRejectsInvalidEmails = function(test) {
    ['', 'sin-arroba', 'a@b', 'a b@example.com', 'a,b@example.com', 'a@b.com,c@d.com', '<a@b.com>', 'a@b.com\nBcc: c@d.com']
        .forEach(function(email) {
            test.ok(register._validate(data({ email: email })), email);
        });
    test.done();
};

exports.testPageUrl = function(test) {
    var previous = process.env.APP_URL;
    delete process.env.APP_URL;
    test.equal(auth.pageUrl('confirmar-cuenta', 'abc'), 'https://www.brew-o-matic.com.ar/confirmar-cuenta/#abc');
    process.env.APP_URL = 'http://localhost:3000/';
    test.equal(auth.pageUrl('confirmar-cuenta', 'abc'), 'http://localhost:3000/confirmar-cuenta/#abc');
    if (previous === undefined) delete process.env.APP_URL; else process.env.APP_URL = previous;
    test.done();
};

exports.testRateLimit = function(test) {
    var allow = rateLimit(2, 1000);
    test.ok(allow('a', 1));
    test.ok(allow('a', 2));
    test.ok(!allow('a', 3));
    test.ok(allow('b', 3), 'cada clave cuenta por separado');
    test.ok(allow('a', 1001), 'se libera al terminar la ventana');
    test.done();
};
