(function() {

    var login = angular.module('login');

    /**
     * "¿Olvidaste tu contraseña?": pide el email y el backend manda un link
     * para elegir una nueva en /recuperar-contrasena/.
     */
    login.controller('ForgotCtrl', function($scope, User) {

        var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        // Si ya lo escribio en el registro o en el login no se lo pedimos de nuevo
        $scope.form = { email: $scope.auth.email || $scope.email || '' };
        $scope.auth.email = '';
        $scope.sending = false;
        $scope.sent = false;
        $scope.resent = false;
        $scope.notFound = false;
        $scope.error = '';

        $scope.canSubmit = function() {
            return !$scope.sending && EMAIL_REGEX.test($scope.form.email || '');
        };

        // Tambien se usa para reenviar el mail: el pedido es el mismo
        $scope.submit = function() {
            if (!$scope.canSubmit()) return;
            var resend = $scope.sent;
            $scope.sending = true;
            $scope.resent = false;
            $scope.notFound = false;
            $scope.error = '';

            User.forgotPassword({ email: $scope.form.email }, function() {
                $scope.sending = false;
                $scope.sent = true;
                $scope.resent = resend;
            }, function(response) {
                $scope.sending = false;
                $scope.notFound = !!response && response.status === 404;
                $scope.error = (response && response.data && response.data.error) ||
                    'No pudimos enviar el mail. Intentá nuevamente.';
            });
        };

        $scope.signup = function() {
            $scope.auth.email = $scope.form.email;
            $scope.auth.view = 'signup';
        };
    });

})();
