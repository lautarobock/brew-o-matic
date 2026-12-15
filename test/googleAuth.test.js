var googleAuth = require('../util/googleAuth.js');

var CLIENT_ID = '819410194566.apps.googleusercontent.com';

function claims(overrides) {
    var base = {
        aud: CLIENT_ID,
        iss: 'https://accounts.google.com',
        exp: String(Math.floor(Date.now() / 1000) + 3600),
        sub: '1234567890',
        email: 'cervecero@example.com',
        email_verified: 'true'
    };
    for (var k in overrides) base[k] = overrides[k];
    return base;
}

exports.testValidToken = function(test) {
    test.equal(googleAuth._validateClaims(claims({})), null);
    test.equal(googleAuth._validateClaims(claims({ iss: 'accounts.google.com' })), null);
    test.done();
};

exports.testRejectsOtherClientId = function(test) {
    test.ok(googleAuth._validateClaims(claims({ aud: 'otra-app.apps.googleusercontent.com' })));
    test.done();
};

exports.testRejectsOtherIssuer = function(test) {
    test.ok(googleAuth._validateClaims(claims({ iss: 'https://evil.example.com' })));
    test.done();
};

exports.testRejectsExpiredToken = function(test) {
    test.ok(googleAuth._validateClaims(claims({ exp: String(Math.floor(Date.now() / 1000) - 10) })));
    test.done();
};

exports.testRejectsTokenWithoutSubject = function(test) {
    test.ok(googleAuth._validateClaims(claims({ sub: undefined })));
    test.done();
};

exports.testRejectsMissingToken = function(test) {
    googleAuth.verifyIdToken(undefined, function(err, profile) {
        test.ok(err);
        test.equal(profile, undefined);
        test.done();
    });
};
