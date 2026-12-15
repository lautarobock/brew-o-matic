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

exports.testAcceptsAndroidAppClientId = function(test) {
    var appId = '364007043780-4d9iarpudskie4hlnppuk6s3rj65okae.apps.googleusercontent.com';
    test.equal(googleAuth._validateClaims(claims({ aud: appId })), null);
    test.done();
};

exports.testExtraClientIdsFromEnv = function(test) {
    var previous = process.env.GOOGLE_EXTRA_CLIENT_IDS;
    process.env.GOOGLE_EXTRA_CLIENT_IDS = 'uno.apps.googleusercontent.com, dos.apps.googleusercontent.com';
    test.equal(googleAuth._validateClaims(claims({ aud: 'dos.apps.googleusercontent.com' })), null);
    test.ok(googleAuth._validateClaims(claims({ aud: '364007043780-4d9iarpudskie4hlnppuk6s3rj65okae.apps.googleusercontent.com' })));
    if (previous === undefined) delete process.env.GOOGLE_EXTRA_CLIENT_IDS; else process.env.GOOGLE_EXTRA_CLIENT_IDS = previous;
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
