(function() {

    var login = angular.module('login');

    /**
     * "Crear cuenta" con email y contraseña. El backend manda un mail con un
     * link; la cuenta se crea al confirmarlo en /confirmar-cuenta/.
     */
    login.controller('SignupCtrl', function($scope, User) {

        var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        $scope.minLength = 6;
        $scope.form = { name: '', email: '', password: '', confirm: '' };
        $scope.sending = false;
        $scope.sent = false;
        $scope.resent = false;
        $scope.error = '';

        $scope.passwordsMatch = function() {
            return $scope.form.password === $scope.form.confirm;
        };

        $scope.emailValid = function() {
            return EMAIL_REGEX.test($scope.form.email || '');
        };

        $scope.canSubmit = function() {
            return !$scope.sending &&
                !!$scope.form.name &&
                $scope.emailValid() &&
                $scope.form.password.length >= $scope.minLength &&
                $scope.passwordsMatch();
        };

        // Tambien se usa para reenviar el mail: el pedido es el mismo
        $scope.submit = function() {
            if (!$scope.canSubmit()) return;
            var resend = $scope.sent;
            $scope.sending = true;
            $scope.resent = false;
            $scope.error = '';

            User.register({
                name: $scope.form.name,
                email: $scope.form.email,
                password: $scope.form.password
            }, function() {
                $scope.sending = false;
                $scope.sent = true;
                $scope.resent = resend;
            }, function(response) {
                $scope.sending = false;
                $scope.error = (response && response.data && response.data.error) ||
                    'No pudimos crear tu cuenta. Intentá nuevamente.';
            });
        };

        $scope.edit = function() {
            $scope.sent = false;
            $scope.resent = false;
            $scope.error = '';
        };
    });

})();
